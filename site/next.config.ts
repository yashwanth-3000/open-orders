import type { NextConfig } from "next";

// The pages are a static export: `next build` writes plain HTML, CSS and JS to out/, and scripts/publish.mjs
// copies them to ../web, which IRIS serves at /openorders and the IPM package installs. Nothing runs on a
// Node server: every figure is read in the browser from the IRIS REST APIs.
const IRIS = process.env.IRIS_URL || "http://localhost:52774";
const dev = process.env.NODE_ENV !== "production";

const config: NextConfig = {
  output: dev ? undefined : "export",
  basePath: "/openorders",
  trailingSlash: true,
  reactStrictMode: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  // Keep Next.js from adding its own instruction files to the source folder.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // During `next dev` only, the API calls go through to the IRIS container, as they do in the built pages.
  ...(dev
    ? {
        async rewrites() {
          return [
            { source: "/api/:path*", destination: `${IRIS}/api/:path*`, basePath: false },
            { source: "/csp/:path*", destination: `${IRIS}/csp/:path*`, basePath: false },
          ];
        },
      }
    : {}),
};

export default config;
