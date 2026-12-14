import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import worker from './worker.mjs';

// Keep the Worker as the single implementation of authentication, CORS, revision
// checks and model forwarding. Only the D1 binding and HTTP transport differ.
function sqliteBinding(db) {
  return {
    prepare(sql) {
      const statement = db.prepare(sql);
      return {
        bind(...values) {
          const args = values.map(value=>value instanceof ArrayBuffer ? new Uint8Array(value) : value);
          return {
            first:()=>statement.get(...args),
            run:()=>({meta:{changes:statement.run(...args).changes}}),
          };
        },
      };
    },
  };
}

export function createSyncServer({
  database = process.env.SYNC_DB || 'meowteach-sync.sqlite',
  allowedOrigins = process.env.ALLOWED_ORIGINS || '',
  enroll = process.env.ENROLL,
} = {}) {
  const db = new DatabaseSync(database);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;');
  db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  const env = {DB:sqliteBinding(db), ALLOWED_ORIGINS:allowedOrigins, ENROLL:enroll};

  const server = createServer(async (req,res)=>{
    res.setHeader('Cache-Control','no-store');
    try {
      if (!req.url.startsWith('/')) return res.writeHead(400).end();
      const url = new URL('http://localhost'+req.url);
      if (url.pathname === '/healthz') {
        if (req.method !== 'GET') return res.writeHead(405).end();
        db.prepare('SELECT 1 FROM decks LIMIT 1').get();
        return res.writeHead(200,{'Content-Type':'application/json'}).end('{"ok":true}');
      }
      if (!['GET','POST','OPTIONS'].includes(req.method)) return res.writeHead(405).end();
      const init = {method:req.method,headers:req.headers};
      if (req.method === 'POST') {
        // Bound chunked requests as well as requests with a Content-Length.
        const max = url.pathname.startsWith('/ai/') ? 16000000 : 1900000;
        const chunks = [];
        let size = 0;
        if (Number(req.headers['content-length']) <= max || !req.headers['content-length']) {
          for await (const chunk of req.iterator({destroyOnReturn:false})) {
            size += chunk.length;
            if (size > max) {
              req.resume();
              break;
            }
            chunks.push(chunk);
          }
        }
        // Let the shared handler issue the 413 with the appropriate CORS headers.
        if (size > max) init.headers = {...req.headers,'content-length':String(size)};
        else init.body = Buffer.concat(chunks);
      }
      const response = await worker.fetch(new Request(url,init),env);
      const body = Buffer.from(await response.arrayBuffer());
      res.writeHead(response.status,Object.fromEntries(response.headers)).end(body);
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  server.on('close',()=>db.close());
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077);
  createSyncServer().listen(Number(process.env.PORT || 8787),'127.0.0.1');
}
