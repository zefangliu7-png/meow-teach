// @vitest-environment node
import { expect, it, vi, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import worker from '../cloud/worker.mjs';

afterEach(()=>vi.unstubAllGlobals());
const origin = 'https://zefangliu7-png.github.io';
const owner = 'b'.repeat(64);
const proof = 'a'.repeat(64);
const next = 'c'.repeat(64);
const digest = value=>createHash('sha256').update(value).digest('hex');

function syncRequest(path,env,headers={},size=28,method='POST') {
  return worker.fetch(new Request('https://example.test'+path,{
    method,headers:{Origin:origin,'X-Owner':owner,Authorization:'Bearer '+proof,'Content-Length':String(size),...headers},
    body:method==='POST' ? new Uint8Array(size) : undefined,
  }),env);
}

it('registers once and never looks up or replaces a duplicate account',async()=>{
  const bind = vi.fn();
  const run = vi.fn().mockResolvedValueOnce({meta:{changes:1}}).mockResolvedValue({meta:{changes:0}});
  bind.mockReturnValue({run});
  const env = {DB:{prepare:vi.fn(()=>({bind}))}};
  const preflight = await syncRequest('/register',env,{},0,'OPTIONS');
  expect(preflight.status).toBe(204);
  expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  const created = await syncRequest('/register',env);
  expect(created.status).toBe(204);
  expect(created.headers.get('X-Revision')).toBe('1');
  expect(created.headers.get('Access-Control-Expose-Headers')).toContain('X-Revision');
  expect(bind).toHaveBeenCalledWith(owner,digest(proof),expect.any(ArrayBuffer));
  for (const token of [proof,next]) {
    const duplicate = await syncRequest('/register',env,{Authorization:'Bearer '+token});
    expect(duplicate.status).toBe(409);
    expect(duplicate.headers.has('X-Revision')).toBe(false);
    expect(await duplicate.text()).toBe('');
  }
  expect(env.DB.prepare.mock.calls).toEqual(Array(3).fill(['INSERT OR IGNORE INTO decks VALUES(?,?,1,?)']));
});

it('rejects disallowed origins, malformed credentials and invalid registration sizes before writing',async()=>{
  for (const path of ['/register','/rotate']) {
    const denied = await syncRequest(path,{},{Origin:'https://example.test'});
    expect(denied.status).toBe(403);
    expect(denied.headers.has('Access-Control-Allow-Origin')).toBe(false);
  }
  expect((await syncRequest('/enroll',{})).status).toBe(403);
  expect((await syncRequest('/register',{}, {'X-Owner':'bad'})).status).toBe(401);
  expect((await syncRequest('/register',{}, {Authorization:'Bearer bad'})).status).toBe(401);
  expect((await syncRequest('/register',{}, {},28,'GET')).status).toBe(405);
  for (const size of [27,1900001]) {
    expect((await syncRequest('/register',{}, {'Content-Length':String(size)})).status).toBe(413);
    expect((await syncRequest('/register',{}, {'Content-Length':'28'},size)).status).toBe(413);
  }
});

it('allows browser rotation only with matching owner, old proof and revision',async()=>{
  const bind = vi.fn((data,replacement,id,old,revision)=>({
    run:async()=>({meta:{changes:Number(id===owner && old===digest(proof) && revision===5)}}),
  }));
  const env = {DB:{prepare:vi.fn(()=>({bind}))},ENROLL:'admin-secret'};
  const preflight = await syncRequest('/rotate',env,{},0,'OPTIONS');
  expect(preflight.status).toBe(204);
  expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('X-New-Proof');
  const headers = {'X-Revision':'5','X-New-Proof':next};
  expect((await syncRequest('/rotate',env,{...headers,'X-New-Proof':'bad'})).status).toBe(400);
  expect((await syncRequest('/rotate',env,{...headers,Authorization:'Bearer '+next})).status).toBe(409);
  expect((await syncRequest('/rotate',env,{...headers,'X-Revision':'4'})).status).toBe(409);
  const rotated = await syncRequest('/rotate',env,headers);
  expect(rotated.status).toBe(204);
  expect(rotated.headers.get('Access-Control-Allow-Origin')).toBe(origin);
  expect(rotated.headers.get('X-Revision')).toBe('6');
  expect(env.DB.prepare).toHaveBeenCalledWith('UPDATE decks SET revision=revision+1, sealed=?, verifier=? WHERE owner=? AND verifier=? AND revision=?');
  expect(bind).toHaveBeenLastCalledWith(expect.any(ArrayBuffer),digest(next),owner,digest(proof),5);
  const admin = await syncRequest('/rotate',env,{...headers,Origin:'null','X-Enroll':env.ENROLL});
  expect(admin.status).toBe(204);
  expect(admin.headers.has('Access-Control-Allow-Origin')).toBe(false);
});

const call = (path,authorized=true) => worker.fetch(new Request('https://example.test/ai/'+path,{
  method:'POST',headers:{Origin:'https://zefangliu7-png.github.io',Authorization:'Bearer '+'a'.repeat(64),'X-Owner':'b'.repeat(64)},
  body:JSON.stringify({secret:'fixture-token',body:{model:'test',messages:[],contents:[]}}),
}),{DB:{prepare:()=>({bind:()=>({first:async()=>authorized?{revision:1}:null})})}});
it.each([
  ['gemini/models','generativelanguage.googleapis.com','models'],
  ['gemini/test:generateContent','generativelanguage.googleapis.com','candidates'],
  ['deepseek/chat','api.deepseek.com','choices'],
  ['openai/chat','api.openai.com','choices'],
])('routes %s to the selected provider only',async(path,host,field)=>{
  const send=vi.fn(async()=>Response.json({[field]:[],private:'fixture-token'}));
  vi.stubGlobal('fetch',send);
  const response=await call(path);
  expect(await response.json()).toEqual({[field]:[]});
  const [url,options]=send.mock.calls[0];
  expect(new URL(url).hostname).toBe(host);
  expect(options.redirect).toBe('manual');
  expect(options.headers[path.startsWith('gemini')?'x-goog-api-key':'Authorization']).toContain('fixture-token');
});
it('requires an active account and restricts operations',async()=>{
  const send=vi.fn();
  vi.stubGlobal('fetch',send);
  expect((await call('openai/chat',false)).status).toBe(401);
  expect((await call('deepseek/models')).status).toBe(400);
  expect(send).not.toHaveBeenCalled();
});
it('does not echo provider errors or retry billing failures',async()=>{
  const send=vi.fn(async()=>Response.json({error:{code:'insufficient_quota',message:'fixture-token'}},{status:429}));
  vi.stubGlobal('fetch',send);
  const response=await call('openai/chat');
  expect(response.status).toBe(429);
  const data=await response.json();
  expect(data.error.kind).toBe('billing');
  expect(data.error.message).not.toContain('fixture-token');
  expect(send).toHaveBeenCalledTimes(1);
});

it.each([301,302,307,308])('stops at a provider redirect (%i) without relaying the target',async status=>{
  const send=vi.fn(async()=>new Response(null,{status,headers:{Location:'https://example.test/next'}}));
  vi.stubGlobal('fetch',send);
  const response=await call('gemini/test:generateContent');
  expect(response.status).toBe(502);
  expect(response.headers.has('Location')).toBe(false);
  expect(await response.text()).not.toContain('example.test');
  expect(send).toHaveBeenCalledTimes(1);
});
