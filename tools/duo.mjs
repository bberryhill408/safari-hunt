// Local two-device server with the same room handler and migration as the hosted game.
// Run on Node 24. No third-party dependencies are required.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, statSync, createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rooms } from '../server/rooms.js';
const root = fileURLToPath(new URL('../docs/', import.meta.url));
export function memoryStore() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../drizzle/0000_rooms.sql', import.meta.url), 'utf8'));
  return {
    prepare(sql) {
      const stmt = db.prepare(sql);
      return {
        bind(...args) {
          return { run: () => stmt.run(...args), first: () => stmt.get(...args) };
        },
      };
    },
  };
}
const types = {
  '.mp4': 'video/mp4',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webmanifest': 'application/manifest+json',
};
export function duoServer() {
  const db = memoryStore();
  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (path === '/api/rooms') {
        const url = 'http://' + req.headers.host + path;
        const response = await rooms(
          new Request(url, {
            method: req.method,
            headers: req.headers,
            ...(req.method === 'POST' ? { body: req, duplex: 'half' } : {}),
          }),
          db,
        );
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(await response.text());
        return;
      }
      const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
      if (!file.startsWith(root) || file.endsWith(sep)) throw Error();
      const stat = statSync(file);
      if (!stat.isFile()) throw Error();
      const match = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      const start = match ? +match[1] : 0,
        end = match?.[2] ? Math.min(+match[2], stat.size - 1) : stat.size - 1;
      if (start > end) {
        res.writeHead(416);
        res.end();
        return;
      }
      res.writeHead(match ? 206 : 200, {
        'Content-Type': types[extname(file)] || 'application/octet-stream',
        'Content-Length': end - start + 1,
        'Accept-Ranges': 'bytes',
        ...(match ? { 'Content-Range': `bytes ${start}-${end}/${stat.size}` } : {}),
      });
      if (req.method === 'HEAD') res.end();
      else createReadStream(file, { start, end }).pipe(res);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  duoServer().listen(Number(process.env.PORT || 8090), process.env.HOST || '127.0.0.1');
