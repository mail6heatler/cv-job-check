// Runs the site on your own computer with the same security headers as the live one: npm run dev
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import job from "../api/job.mjs";
import links from "../api/links.mjs";

const port = Number(process.env.PORT) || 3000, api = { "/api/job": job, "/api/links": links };
const types = { ".woff2": "font/woff2", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".pdf": "application/pdf" };
const headers = JSON.parse(await readFile("vercel.json", "utf8")).headers[0].headers;

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  headers.forEach(h => res.setHeader(h.key, h.value));
  if (api[url.pathname]) {
    let body = ""; for await (const part of req) body += part;
    req.query = Object.fromEntries(url.searchParams);
    try { req.body = body ? JSON.parse(body) : undefined; } catch { res.statusCode = 400; return res.end(); }
    res.status = code => { res.statusCode = code; return res; };
    res.json = data => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(data)); };
    return api[url.pathname](req, res);
  }
  const path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
  for (const f of ["/", "/job", "/jobs"].includes(path) ? ["index.html"] : [path]) {
    try { const data = await readFile(join("dist", f)); res.setHeader("content-type", types[extname(f)] || "application/octet-stream"); return res.end(data); } catch { /* try the next name */ }
  }
  res.statusCode = 404; res.end("Not found");
}).listen(port, () => console.log(`http://localhost:${port}`));
