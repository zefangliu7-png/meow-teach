import { forwardModel } from './models.mjs';
// The worker stores one opaque, compressed-and-encrypted snapshot per account.
const allowed = new Set(['http://localhost:5173','https://zefangliu7-png.github.io']);
function allowsOrigin(origin, extra = '') {
  if (allowed.has(origin)) return true;
  if (!origin || !origin.startsWith('https://') || !extra.split(',').some(value=>value.trim() === origin)) return false;
  try {
    return !origin.includes('*') && new URL(origin).origin === origin;
  } catch { return false; }
}
const hex = /^[0-9a-f]{64}$/;
async function digest(input) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export default {
  async fetch(request,env) {
    const h = request.headers;
    const origin = h.get('Origin');
    const path = new URL(request.url).pathname;
    const model = path.startsWith('/ai/');
    const admin = (path === '/enroll' || path === '/rotate') && env.ENROLL && h.get('X-Enroll') === env.ENROLL;
    const headers = new Headers({
      'Cache-Control':'no-store','Content-Type':'application/octet-stream',
      'X-Content-Type-Options':'nosniff','Vary':'Origin',
    });
    function reply(status,body=null,rev) {
      if (rev) headers.set('X-Revision',String(rev));
      return new Response(body,{status,headers});
    }
    if (!admin) {
      if ((!model && !['/decks','/register','/rotate'].includes(path)) || !allowsOrigin(origin,env.ALLOWED_ORIGINS)) return reply(403);
      headers.set('Access-Control-Allow-Origin',origin);
      headers.set('Access-Control-Allow-Methods',path === '/decks' ? 'POST, GET, OPTIONS' : 'POST, OPTIONS');
      headers.set('Access-Control-Allow-Headers','Authorization, X-Owner, X-Revision, Content-Type'+(path === '/rotate' ? ', X-New-Proof' : ''));
      headers.set('Access-Control-Expose-Headers','X-Revision');
      headers.set('Access-Control-Max-Age','3600');
      if (request.method === 'OPTIONS') return reply(204);
    }
    const owner = h.get('X-Owner');
    const proof = h.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    if (!hex.test(owner) || !proof) return reply(401);
    const verifier = await digest(proof);
    if (model) {
      headers.set('Content-Type','application/json');
      if (request.method !== 'POST') return reply(405);
      const row = await env.DB.prepare('SELECT revision FROM decks WHERE owner=? AND verifier=?').bind(owner,verifier).first();
      if (!row) return reply(401);
      return forwardModel(request,path,reply);
    }
    const rev = Number(h.get('X-Revision') || 0);
    if (!Number.isSafeInteger(rev) || rev < 0) return reply(400);
    if (request.method === 'GET' && path === '/decks') {
      const row = await env.DB.prepare(
        'SELECT revision, CASE WHEN revision=? THEN NULL ELSE sealed END AS data FROM decks WHERE owner=? AND verifier=?'
      ).bind(rev,owner,verifier).first();
      if (!row) return reply(401);
      if (row.data == null) return reply(204,null,row.revision);
      const bytes = new Uint8Array(row.data);
      if (bytes.byteLength < 28) return reply(502);
      return reply(200,bytes,row.revision);
    }
    if (request.method !== 'POST') return reply(405);
    if (!admin && path !== '/register' && rev < 1) return reply(400);
    const rawLength = h.get('Content-Length');
    const length = rawLength === null ? null : Number(rawLength);
    if (length !== null && (!Number.isInteger(length) || length > 1900000 || (path === '/register' && length < 28))) return reply(413);
    const data = await request.arrayBuffer();
    if (data.byteLength < 28 || data.byteLength > 1900000) return reply(413);
    if (path === '/register' && length !== null && length !== data.byteLength) return reply(400);
    if (path === '/enroll' || path === '/register') {
      const result = await env.DB.prepare('INSERT OR IGNORE INTO decks VALUES(?,?,1,?)')
        .bind(owner,verifier,data).run();
      if (result.meta.changes) return reply(204,null,1);
      if (path === '/register') return reply(409);
      const existing = await env.DB.prepare('SELECT revision FROM decks WHERE owner=? AND verifier=?').bind(owner,verifier).first();
      return existing ? reply(204,null,existing.revision) : reply(409);
    }
    const next = h.get('X-New-Proof');
    if (path === '/rotate' && !hex.test(next)) return reply(400);
    const updated = await env.DB.prepare(
      'UPDATE decks SET revision=revision+1, sealed=?, verifier=? WHERE owner=? AND verifier=? AND revision=?'
    ).bind(data,path === '/rotate' ? await digest(next) : verifier,owner,verifier,rev).run();
    return updated.meta.changes ? reply(204,null,rev+1) : reply(409);
  },
};
