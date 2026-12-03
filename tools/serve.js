// Statischer Mini-Webserver für test/pages, nur auf localhost. Wird von start-test-firefox.js im Hintergrund gestartet.
// (Content-Scripts laufen im Testprofil nicht auf file://-Seiten, deshalb http://localhost.)
//   node tools/serve.js [port]    -> port und port+1 (zweite Origin für Frame-Tests)
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");

const port = +(process.argv[2] || 8765);
const root = path.resolve(__dirname, "..", "test", "pages");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };

function handler(req, res) {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, "http://localhost").pathname).replace(/^\/+/, ""); } catch { rel = ""; }
  const file = path.resolve(root, rel);
  if (rel && file.startsWith(root + path.sep) && fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
    res.setHeader("Content-Type", types[path.extname(file)] || "application/octet-stream");
    res.end(fs.readFileSync(file));
  } else { res.statusCode = 404; res.end(); }
}

for (const p of [port, port + 1]) http.createServer(handler).listen(p, "localhost");
