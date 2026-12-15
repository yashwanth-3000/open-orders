// Copies the static build (out/) into ../web, the folder IRIS serves at /openorders and the IPM package
// installs. The pages are built here because IPM cannot run npm: what ships is the built HTML, CSS and JS.
// Everything already in ../web is replaced, so nothing stale is left behind.
import { cpSync, existsSync, readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const out = fileURLToPath(new URL("../out/", import.meta.url));
const web = fileURLToPath(new URL("../../web/", import.meta.url));
if (!existsSync(out + "index.html")) {
  console.error("No build in site/out: run next build first.");
  process.exit(1);
}
for (const name of readdirSync(web)) rmSync(web + name, { recursive: true, force: true });
cpSync(out, web, { recursive: true });
console.log("published", readdirSync(web).length, "entries to web/");
