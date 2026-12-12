// @vitest-environment node
import { expect, it, vi, afterEach } from 'vitest';
import worker from '../cloud/worker.mjs';

afterEach(()=>vi.unstubAllGlobals());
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
