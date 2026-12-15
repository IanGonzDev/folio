// Servidor local mínimo para probar el binder: node serve.mjs → http://127.0.0.1:4180
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)));
const port = Number(process.env.PORT) || 4180;
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg'
};
const allowed = new Set(['', 'index.html', 'folio.html', 'room.html', 'app.css', 'app.js', 'sw.js', 'manifest.webmanifest', 'icons', 'prices']);

createServer(async (req, res) => {
  try {
    const rel = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
    const file = resolve(join(root, rel || 'index.html'));
    if (!(file === root || file.startsWith(root + sep)) || !allowed.has(rel.split(/[/\\]/)[0])) throw 0;
    if (!(await stat(file)).isFile()) throw 0;
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('No encontrado');
  }
}).listen(port, '127.0.0.1', () => console.log(`Binder en http://127.0.0.1:${port}`));
