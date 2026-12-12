// @vitest-environment node
import { it, expect } from 'vitest';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createApp } from '../server/proxy.mjs';

it('supports encrypted account keys, restart, independent logins, all providers and removal', async () => {
  const dir = mkdtempSync(join(tmpdir(),'meow-test-'));
  const database = join(dir,'test.sqlite');
  const master = randomBytes(32);
  const calls = [];
  let limited = false;
  const upstream = async (url, init) => {
    calls.push([url,init.headers]);
    if (limited && url.includes('api.openai.com')) return Response.json(
      {error:{code:'rate_limit_exceeded',message:'private upstream details'}},
      {status:429, headers:{'retry-after':'17'}});
    return Response.json({models:[],choices:[],candidates:[]});
  };
  let server;
  async function start() {
    server = createApp({database,master,dist:dir,upstream});
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
  }
  async function stop() {
    server.close();
    await once(server,'close');
  }
  function browser() {
    let cookie = '', id = '';
    return async (route,body={},code=200) => {
      const origin = 'http://localhost:'+server.address().port;
      const res = await fetch(origin+'/api/'+route,{
        method:'POST',headers:{origin,cookie,'Content-Type':'application/json','X-Meow':'1','X-Account':id},
        body:JSON.stringify(body),
      });
      expect(res.status).toBe(code);
      if (res.headers.has('set-cookie')) {
        const raw = res.headers.get('set-cookie');
        expect(raw).toContain('HttpOnly');
        cookie = raw.split(';')[0];
      }
      const data = await res.json();
      if (data?.id) id = data.id;
      return data;
    };
  }
  try {
    await start();
    const first = browser(), other = browser(), second = browser();
    const login = {username:'Example',password:'example-of-a-long-password'};
    await first('register',login);
    const fake = {openai:'fixture-openai',deepseek:'fixture-deepseek',gemini:'fixture-gemini'};
    const saved = await first('keys',fake);
    expect(saved.configured.sort()).toEqual(Object.keys(fake).sort());
    expect(JSON.stringify(saved)).not.toContain('fixture-');
    await stop();
    expect(readFileSync(database).includes('fixture-')).toBe(false);
    await start();
    await other('register',{...login,username:'Other'});
    expect((await other('session')).configured).toEqual([]);
    expect((await second('login',login)).configured.sort()).toEqual(Object.keys(fake).sort());
    await second('ai/openai/chat');
    await second('ai/deepseek/chat');
    await second('ai/gemini/models');
    await second('ai/gemini/gemini-flash-latest:generateContent');
    expect(calls.map(([url])=>new URL(url).hostname)).toEqual(['api.openai.com','api.deepseek.com',
      'generativelanguage.googleapis.com','generativelanguage.googleapis.com']);
    expect(calls[0][1].Authorization).toBe('Bearer '+fake.openai);
    expect(calls[1][1].Authorization).toBe('Bearer '+fake.deepseek);
    expect(calls[2][1]['x-goog-api-key']).toBe(fake.gemini);
    limited = true;
    const failure = await second('ai/openai/chat',{},429);
    expect(failure.error).toMatchObject({kind:'rate',retryAfter:17});
    expect(JSON.stringify(failure)).not.toContain('private upstream details');
    await first('ai/openai/chat',{},429);
    expect(calls.length).toBe(5);
    await second('ai/deepseek/chat');
    expect(calls.length).toBe(6);
    await second('keys',{gemini:null});
    expect((await first('session')).configured).not.toContain('gemini');
    await second('verify',{password:login.password});
    const next = 'new-test-password-only';
    await second('password',{password:login.password,next});
    expect(await first('session')).toBeNull();
    await first('login',{...login,password:next});
    expect((await first('session')).configured).toContain('openai');
    await second('logout');
    expect(await second('session')).toBeNull();
  } finally {
    if (server.listening) await stop();
    rmSync(dir,{recursive:true,force:true});
  }
});
