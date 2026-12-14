import { publish } from './sync.mjs';
import location from '../cloud/location.json' with {type:'json'};
import { chatEndpoints, classifyLimit, modelRoute } from './limits.mjs';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { createHash, createCipheriv, createDecipheriv, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { createReadStream, statSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';

const derive = promisify(scrypt);
const hash = text => createHash('sha256').update(text).digest('hex');
const providers = ['gemini',...Object.keys(chatEndpoints)];
const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.mjs':'text/javascript',
  '.css':'text/css', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.woff':'font/woff',
  '.ttf':'font/ttf', '.webmanifest':'application/manifest+json', '.png':'image/png' };
class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function check(condition, status = 400, message = '请求参数不正确') {
  if (!condition) throw new RequestError(status, message);
}

function wrap(key, owner, provider, value) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(owner + ':' + provider));
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), body]);
}
function unwrap(key, owner, provider, bytes) {
  const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0,12));
  cipher.setAAD(Buffer.from(owner + ':' + provider));
  cipher.setAuthTag(bytes.subarray(12,28));
  return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString();
}

// The enrollment secret can only go to the endpoint trusted by the Mac process.
// The renderer's endpoint is used solely to detect mismatched deployments.
async function publishDesktop(name,data,secret,rotate) {
  const configured = process.env.MEOW_PUBLIC_SYNC_ENDPOINT?.trim().replace(/\/+$/,'');
  const url = new URL(configured || location.endpoint);
  if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === 'localhost'))) return 400;
  const endpoint = url.href.replace(/\/+$/,'');
  if ((data.endpoint ?? location.endpoint) !== endpoint) return 400;
  if (endpoint === location.endpoint) return publish(name,data,secret,rotate);
  if (!secret || !/^[0-9a-f]{64}$/.test(data.proof) || typeof data.blob !== 'string') return 400;
  const response = await fetch(endpoint+(rotate ? '/rotate' : '/enroll'),{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(9000),
    headers:{
      'X-Owner':hash('meowteach:v1:'+name.trim().toLowerCase()), 'X-Enroll':secret,
      Authorization:'Bearer '+data.proof, 'Content-Type':'application/octet-stream',
      'X-Revision':String(data.revision ?? 0), ...(rotate ? {'X-New-Proof':data.nextProof} : {}),
    },
    body:Buffer.from(data.blob,'base64'),
  });
  return response.status;
}

export function createApp({ database, master, dist, enroll, publisher = publishDesktop, upstream = fetch }) {
  const db = new DatabaseSync(database);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT, normalized TEXT UNIQUE, salt BLOB, verifier BLOB);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, owner TEXT REFERENCES users(id), expires INTEGER);
    CREATE TABLE IF NOT EXISTS syncOwners(owner TEXT PRIMARY KEY REFERENCES users(id));
    CREATE TABLE IF NOT EXISTS vault(owner TEXT REFERENCES users(id), provider TEXT, secret BLOB, PRIMARY KEY(owner,provider));
  `);
  const counters = new Map();
  const cooldowns = new Map();
  function limit(bucket, max) {
    const now = Date.now();
    const record = counters.get(bucket);
    if (!record || record.until <= now) counters.set(bucket, {n:1, until:now+60000});
    else if (++record.n > max) {
      const error = new RequestError(429, '本机请求过于频繁（429），请稍后再试。');
      error.retryAfter = Math.ceil((record.until-now)/1000);
      throw error;
    }
  }
  function status(user) {
    const configured = db.prepare('SELECT provider FROM vault WHERE owner=?').all(user.id).map(x=>x.provider);
    const synced = !!db.prepare('SELECT 1 FROM syncOwners WHERE owner=?').get(user.id);
    return { username:user.name, id:user.id, configured, synced };
  }
  let deriving = false;
  const server = createServer(async (req,res) => {
    const send = (code, body) => {
      res.writeHead(code, {'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(body));
    };
    try {
      const port = server.address().port;
      check(req.headers.host === 'localhost:'+port, 403);
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Referrer-Policy','no-referrer');
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' https:; worker-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
      const path = req.url.split('?')[0];
      if (!path.startsWith('/api/')) {
        check(req.method === 'GET' || req.method === 'HEAD',405);
        const file = resolve(dist, path === '/' ? 'index.html' : '.'+path);
        const type = mime[extname(file)];
        check(file.startsWith(resolve(dist)+sep) && type && statSync(file,{throwIfNoEntry:false})?.isFile(),404);
        res.setHeader('Content-Type',type);
        createReadStream(file).on('error',()=>res.destroy()).pipe(res);
        return;
      }
      check(req.method === 'POST' && req.headers.origin === 'http://localhost:'+port &&
        req.headers['content-type'] === 'application/json' && req.headers['x-meow'] === '1',403);
      const buffers = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        check(size <= (path.startsWith('/api/ai/') ? 24*1024*1024 : ['/api/enroll','/api/password'].includes(path) ? 2600000 : 16384),413,'请求过大，请减少图片数量');
        buffers.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(buffers).toString());
      check(body && typeof body === 'object');
      const sid = hash(req.headers.cookie?.match(/(?:^|;\s*)meow_session=([0-9a-f]{64})(?:;|$)/)?.[1] ?? '');
      db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
      const user = db.prepare('SELECT users.id,users.name FROM sessions JOIN users ON users.id=sessions.owner WHERE token=?').get(sid);
      if (path === '/api/session') return send(200,user ? status(user) : null);
      if (path === '/api/login' || path === '/api/register') {
        limit('auth',15);
        const name = typeof body.username === 'string' ? body.username.trim() : '';
        const normalized = name.toLowerCase();
        check(/^[\p{L}\p{N}_.@ -]{2,24}$/u.test(name),400,'账号需为 2 至 24 个字符，可使用中英文、数字或常用符号');
        check(typeof body.password === 'string' && body.password.length >= 12 && body.password.length <= 128,400,'桌面账号密码需为 12 至 128 位，请使用新密码');
        const existing = db.prepare('SELECT * FROM users WHERE normalized=?').get(normalized);
        const salt = existing?.salt ?? randomBytes(16);
        check(!deriving,429,'正在验证，请稍后重试');
        deriving = true;
        let verifier;
        try {
          verifier = await derive(body.password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});
        } finally { deriving = false; }
        let account = existing;
        if (path === '/api/register') {
          check(!existing,409,'该桌面账号已存在，请登录');
          account = {id:randomBytes(16).toString('hex'),name};
          db.prepare('INSERT INTO users VALUES (?,?,?,?,?)').run(account.id,name,normalized,salt,verifier);
        } else check(existing && timingSafeEqual(existing.verifier,verifier),401,'账号或密码有误。旧版用户请先创建桌面账号');
        const token = randomBytes(32).toString('hex');
        const ttl = body.remember ? 2592000 : 43200;
        db.prepare('DELETE FROM sessions WHERE token=?').run(sid);
        db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(token),account.id,Date.now()+ttl*1000);
        res.setHeader('Set-Cookie','meow_session='+token+'; Path=/api; HttpOnly; SameSite=Strict'+(body.remember ? '; Max-Age='+ttl : ''));
        return send(200,status(account));
      }
      check(user && req.headers['x-account'] === user.id,401,'登录状态已变化，请重新登录');
      if (['/api/verify','/api/password','/api/enroll'].includes(path)) {
        limit('auth',15);
        check(typeof body.password === 'string' && body.password.length <= 128);
        const change = path === '/api/password';
        if (change) {
          check(typeof body.next === 'string' && body.next.length >= 12 && body.next.length <= 128
            && body.next !== body.password,400,'新密码需为 12 至 128 位，且不能与原密码相同');
        }
        check(!deriving,429,'正在验证，请稍后重试');
        deriving = true;
        try {
          const row = db.prepare('SELECT salt,verifier FROM users WHERE id=?').get(user.id);
          const options = {N:32768,r:8,p:3,maxmem:64*1024*1024};
          const verifier = await derive(body.password,row.salt,64,options);
          check(timingSafeEqual(row.verifier,verifier),403,'当前密码不正确');
          if (path === '/api/enroll' || (change && status(user).synced)) {
            check(enroll && body.sync,409,'请先连接云端并确认题库同步状态');
            const code = await publisher(user.name,body.sync,enroll,change).catch(()=>502);
            check(code === 204,code,code === 409 ? '云端题库已更新，请刷新后重试' : '云同步失败，请检查网络。原密码仍然有效');
            db.prepare('INSERT OR IGNORE INTO syncOwners VALUES (?)').run(user.id);
          }
          if (change) {
            const salt = randomBytes(16);
            const next = await derive(body.next,salt,64,options);
            db.exec('BEGIN');
            try {
              db.prepare('UPDATE users SET salt=?,verifier=? WHERE id=?').run(salt,next,user.id);
              db.prepare('DELETE FROM sessions WHERE owner=? AND token<>?').run(user.id,sid);
              db.exec('COMMIT');
            } catch (error) { db.exec('ROLLBACK'); throw error; }
          }
          return send(200,status(user));
        } finally { deriving = false; }
      }
      if (path === '/api/logout') {
        db.prepare('DELETE FROM sessions WHERE token=?').run(sid);
        res.setHeader('Set-Cookie','meow_session=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0');
        return send(200,null);
      }
      if (path === '/api/keys') {
        const entries = Object.entries(body);
        for (const [provider,value] of entries) {
          check(providers.includes(provider) && (value === null || (typeof value === 'string' && /^[!-~]{8,2048}$/.test(value))),400,'请检查密钥格式，不能包含空格或换行');
        }
        db.exec('BEGIN');
        try {
          for (const [provider,value] of entries) {
            if (value === null) db.prepare('DELETE FROM vault WHERE owner=? AND provider=?').run(user.id,provider);
            else db.prepare('INSERT OR REPLACE INTO vault VALUES (?,?,?)').run(user.id,provider,wrap(master,user.id,provider,value));
          }
          db.exec('COMMIT');
          for (const [provider] of entries) cooldowns.delete(user.id+':'+provider);
        } catch (error) { db.exec('ROLLBACK'); throw error; }
        return send(200,status(user));
      }
      const route = path.startsWith('/api/ai/') && modelRoute(path.slice(8));
      check(route,404);
      const {provider,op} = route;
      const gemini = provider === 'gemini';
      const bucket = user.id+':'+provider;
      const cooldown = cooldowns.get(bucket);
      if (cooldown) {
        const retryAfter = Math.ceil((cooldown.until-Date.now())/1000);
        if (retryAfter > 0) {
          res.setHeader('Retry-After',String(retryAfter));
          return send(429,{error:{kind:'rate',message:cooldown.message,retryAfter}});
        }
        cooldowns.delete(bucket);
      }
      limit(user.id,60);
      const row = db.prepare('SELECT secret FROM vault WHERE owner=? AND provider=?').get(user.id,provider);
      check(row,409,'请在设置中为当前账号保存密钥');
      const secret = unwrap(master,user.id,provider,row.secret);
      const url = gemini ? 'https://generativelanguage.googleapis.com/v1beta/models'+(op === 'models' ? '' : '/'+op)
        : chatEndpoints[provider];
      const headers = gemini ? {'x-goog-api-key':secret} : {Authorization:'Bearer '+secret};
      const payload = gemini ? {contents:body.contents,generationConfig:body.generationConfig}
        : {model:body.model,messages:body.messages,temperature:body.temperature};
      const result = await upstream(url, {
        method:op === 'models' ? 'GET' : 'POST', headers:{...headers,'Content-Type':'application/json'},
        body:op === 'models' ? undefined : JSON.stringify(payload), redirect:'error', signal:AbortSignal.timeout(120000),
      }).catch(()=>null);
      check(result,502,'无法连接模型服务，请检查网络');
      if (result.status === 429) {
        const error = await classifyLimit(result,provider);
        if (error.retryAfter) {
          res.setHeader('Retry-After',String(error.retryAfter));
          cooldowns.set(bucket,{message:error.message,until:Date.now()+error.retryAfter*1000});
        }
        return send(429,{error});
      }
      check(result.ok,result.status,[401,403].includes(result.status) ? '供应商拒绝访问，请检查密钥和模型权限' : '模型服务请求失败，请检查模型、额度或稍后重试');
      const data = await result.json();
      const output = op === 'models' ? {models:data.models} : gemini ? {candidates:data.candidates} : {choices:data.choices};
      check(!JSON.stringify(output).includes(JSON.stringify(secret).slice(1,-1)),502);
      send(200,output);
    } catch (e) {
      if (e instanceof RequestError && e.retryAfter) {
        res.setHeader('Retry-After',String(e.retryAfter));
        return send(429,{error:{kind:'local',message:e.message,retryAfter:e.retryAfter}});
      }
      if (e instanceof RequestError) send(e.status,{error:{message:e.message}});
      else send(500,{error:{message:'本机服务暂时不可用'}});
    }
  });
  server.on('close',()=>db.close());
  return server;
}
