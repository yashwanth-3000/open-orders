/// Serves the web page at /openorders: the files of the built site in web/, with the addresses the
/// page itself uses. /openorders/review/ answers with review/index.html, an address with no file answers with
/// 404.html, every text file goes out as UTF-8, and the hashed files under _next/static are cached for
/// a year while everything else is checked again on each visit.
/// <p>The page holds no data: every figure it shows comes from the password-protected APIs, called with
/// the login typed into it. So this class runs for anyone, with only the right to read its own code.
Class OpenOrders.API.Site Extends %CSP.REST
{

Parameter UseSession As BOOLEAN = 0;

Parameter CHARSET = "utf-8";

XData UrlMap [ XMLNamespace = "http://www.intersystems.com/urlmap" ]
{
<Routes>
  <Route Url="/(.*)" Method="GET" Call="Serve"/>
  <Route Url="/(.*)" Method="HEAD" Call="Serve"/>
</Routes>
}

/// The folder holding the built site. Set by <class>OpenOrders.Setup.WebApps</class>.
ClassMethod Root() As %String
{
    return $get(^OpenOrders.Setup("web"))
}

ClassMethod Serve(path As %String) As %Status
{
    set root = ..Root()
    if root = "" return ..Send("", 503)
    set file = ..Resolve(root, path)
    if file = "" {
        set file = root_"404.html"
        return ..Send($select(##class(%File).Exists(file): file, 1: ""), 404)
    }
    return ..Send(file, 200)
}

/// The file an address stands for, or "" when there is none. Only plain names are accepted: no "..",
/// no hidden files, no backslashes, so an address can never reach outside <var>root</var>.
ClassMethod Resolve(root As %String, path As %String) As %String
{
    set path = $zstrip(path, "<>", "/")
    if path = "" return root_"index.html"
    if (path [ "..") || (path [ "\") || (path [ ":") || (path [ "//") return ""
    for i = 1:1:$length(path, "/") {
        set part = $piece(path, "/", i)
        // _next is Next's own folder; any other name starting with a dot or an underscore stays private.
        if ($extract(part) = ".") || (part '? 1.(1AN,1"-",1"_",1".",1"!",1"~",1"(",1")")) return ""
    }
    set file = root_path
    // A page address: /review/ is review/index.html (the site is built with a slash after each page).
    if ##class(%File).DirectoryExists(file) {
        set file = ##class(%File).NormalizeDirectory(file)_"index.html"
        return $select(##class(%File).Exists(file): file, 1: "")
    }
    if ##class(%File).Exists(file) return file
    // An older address without the slash: /review is review.html when the site has one.
    if $piece($piece(path, "/", *), ".", 2, *) = "" {
        set file = root_path_".html"
        if ##class(%File).Exists(file) return file
    }
    return ""
}

/// Sends <var>file</var> as it is on disk, with its type, its caching rule and an ETag, or a 304 when the
/// browser already has this version.
ClassMethod Send(file As %String, status As %Integer) As %Status
{
    set %response.Status = $case(status, 200: "200 OK", 404: "404 Not Found", : "503 Service Unavailable")
    // The files are already UTF-8 on disk: name the charset, but send the bytes unchanged.
    set %response.NoCharSetConvert = 1
    do %response.SetHeader("X-Content-Type-Options", "nosniff")
    do %response.SetHeader("Referrer-Policy", "same-origin")
    if file = "" {
        set %response.ContentType = "text/plain", %response.CharSet = "utf-8"
        write:%request.Method'="HEAD" $select(status = 503: "The site is not installed yet.", 1: "Not found.")
        return $$$OK
    }
    set ext = $zconvert($piece(file, ".", *), "L")
    set type = $case(ext, "html": "text/html", "js": "text/javascript", "css": "text/css", "txt": "text/plain",
        "json": "application/json", "svg": "image/svg+xml", "woff2": "font/woff2", "png": "image/png",
        "ico": "image/x-icon", "webmanifest": "application/manifest+json", : "application/octet-stream")
    set %response.ContentType = type
    set %response.CharSet = $select(($extract(type, 1, 5) = "text/") || (ext = "json") || (ext = "svg"): "utf-8", 1: "")

    // Files under _next/static carry a hash of their content in their name, so they never change: the
    // browser may keep them for a year. A page keeps its name across builds, so it is checked each time.
    if file [ "/_next/static/" {
        do %response.SetHeader("Cache-Control", "public, max-age=31536000, immutable")
    } else {
        do %response.SetHeader("Cache-Control", "no-cache")
    }
    set size = ##class(%File).GetFileSize(file)
    set etag = """"_$zhex(size)_"-"_$translate(##class(%File).GetFileDateModified(file), ",", "-")_""""
    do %response.SetHeader("ETag", etag)
    if (status = 200) && (%request.GetCgiEnv("HTTP_IF_NONE_MATCH") = etag) {
        set %response.Status = "304 Not Modified"
        return $$$OK
    }
    set %response.ContentLength = size
    if %request.Method = "HEAD" return $$$OK
    set stream = ##class(%Stream.FileBinary).%New()
    $$$ThrowOnError(stream.LinkToFile(file))
    return stream.OutputToDevice()
}

}
