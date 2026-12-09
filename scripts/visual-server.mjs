/**
 * Local single-origin dev server for visual verification:
 * serves frontend/dist statically and dispatches API routes to the real
 * bundled worker (dist/worker.js) with the Twelve Data demo key.
 * Same-origin = the app's default worker URL, zero configuration.
 */
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, join } from "node:path";

const mod = await import(await import("node:url").then((u) => u.pathToFileURL(resolve(process.cwd(), "dist/worker.js")).href));
const worker = mod.default;

const env = {
  TWELVEDATA_API_KEY: process.env.TWELVEDATA_API_KEY || "demo",
  GRSAI_API_KEY: process.env.GRSAI_API_KEY,
  GRSAI_MODEL: process.env.GRSAI_MODEL,
  GRSAI_BASE_URL: process.env.GRSAI_BASE_URL,
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
  TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
  ADMIN_KEY: process.env.ADMIN_KEY,
  ALLOWED_ORIGIN: "*",
};

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const API_PATHS = new Set(["/health", "/assets", "/candles", "/analyze", "/history", "/notify-test"]);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const path = url.pathname;

  // API → real worker
  if (API_PATHS.has(path.replace(/\/+$/, "")) || path.replace(/\/+$/, "") === "/health") {
    const headers = { ...req.headers };
    delete headers.host;
    const init = {
      method: req.method,
      headers,
      body: ["GET", "HEAD"].includes(req.method) ? undefined : await new Promise((ok) => {
        const chunks = [];
        req.on("data", (c) => chunks.push(c));
        req.on("end", () => ok(Buffer.concat(chunks)));
      }),
    };
    try {
      const wr = await worker.fetch(new Request(`https://worker.test${path}${url.search}`, init), env, { waitUntil() {}, passThroughOnException() {} });
      const buf = Buffer.from(await wr.arrayBuffer());
      res.writeHead(wr.status, Object.fromEntries(wr.headers));
      res.end(buf);
    } catch (e) {
      res.writeHead(500).end(String(e));
    }
    return;
  }

  // static frontend
  let file = join(process.cwd(), "frontend/dist", path === "/" ? "index.html" : path);
  try {
    const st = await stat(file);
    if (st.isDirectory()) file = join(file, "index.html");
  } catch {
    file = join(process.cwd(), "frontend/dist/index.html"); // SPA fallback
  }
  try {
    const data = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404).end("not found");
  }
});

const PORT = 8787;
server.listen(PORT, () => console.log(`visual-check server: http://localhost:${PORT} (worker: demo key)`));
