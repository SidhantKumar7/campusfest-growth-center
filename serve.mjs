// Local run without Vercel:  GEMINI_API_KEY=xxx node serve.mjs   then open http://localhost:8080
// Without a key the app still works; the analyst falls back to offline mode (or paste a key in Settings).
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); const chat = require('./api/chat.js');
const root = path.dirname(new URL(import.meta.url).pathname); const port = process.env.PORT || 8080;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.md': 'text/markdown' };
http.createServer((req, res) => {
  if (req.url.startsWith('/api/chat')) {
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      req.body = b ? JSON.parse(b) : {};
      const r = { status(c) { res.statusCode = c; return r; }, json(o) { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); } };
      chat(req, r);
    }); return;
  }
  const f = path.join(root, decodeURIComponent(req.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end('not found'); }
  res.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(res);
}).listen(port, () => console.log('Growth Center on http://localhost:' + port));
