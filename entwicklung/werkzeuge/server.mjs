// Kleiner lokaler Webserver nur für den Test (nur 127.0.0.1, nicht von außen erreichbar).
// Allein starten: node werkzeuge/server.mjs [ordner] [port]  → dann im Browser http://127.0.0.1:PORT öffnen.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPEN = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.wasm': 'application/wasm', '.traineddata': 'application/octet-stream', '.md': 'text/plain; charset=utf-8' };

export function starteServer(ordner, port = 0) {
  const root = path.resolve(ordner);
  const server = http.createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const datei = path.resolve(root, '.' + p);
      if (!datei.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
      const inhalt = await readFile(datei);
      res.writeHead(200, { 'Content-Type': TYPEN[path.extname(datei)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(inhalt);
    } catch { res.writeHead(404).end('nicht gefunden'); }
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok({ server, url: `http://127.0.0.1:${server.address().port}/` })));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ordner = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '../quellcode/web-app');
  const { url } = await starteServer(ordner, Number(process.argv[3] || 8080));
  console.log(`App läuft unter ${url}  (beenden mit Strg+C)`);
}
