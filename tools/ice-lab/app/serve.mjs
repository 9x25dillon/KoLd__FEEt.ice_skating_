// tools/ice-lab/app/serve.mjs — a static server that will not cache.
//
// The no-store headers are the entire reason this file exists rather than
// `python3 -m http.server`.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, dirname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "build");
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".csv": "text/csv",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
};
const port = Number(process.env.PORT ?? 8123);
const entry = process.env.ICE_ENTRY === "/game/" || process.env.ICE_ENTRY === "/showcase/"
  ? process.env.ICE_ENTRY
  : "/app/";

createServer(async (req, res) => {
  const rel = normalize(decodeURIComponent((req.url ?? "/").split("?")[0]));

  // REDIRECT rather than serve the page at "/". Each entry lives in its own
  // directory (`/showcase/`, `/game/`, `/app/`) so `./main.js` and `../sim/*`
  // resolve honestly without 404s.
  if (rel === "/" || rel === "/app" || rel === "/game" || rel === "/showcase") {
    res.writeHead(302, { location: rel === "/" ? entry : `${rel}/` }).end();
    return;
  }
  const path = join(root, rel.endsWith("/") ? join(rel, "index.html") : rel);
  if (!path.startsWith(root)) { res.writeHead(403).end("no"); return; }
  try {
    const body = await readFile(path);
    res.writeHead(200, {
      "content-type": TYPES[extname(path)] ?? "application/octet-stream",
      "cache-control": "no-store, no-cache, must-revalidate",
    });
    res.end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
}).listen(port, "127.0.0.1", () => console.log(`Ready to skate → http://localhost:${port}${entry}\nPress Ctrl+C to stop.`));
