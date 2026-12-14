import { expect, it, vi, afterEach } from 'vitest';
import { webcrypto } from 'node:crypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MathText } from '../src/components/MathText';
import { saveWebKeys, requestModel, rewrapWebKeys } from '../src/services/webModels';
import { deriveAccess, modelAccess, syncEndpoint } from '../src/services/deckSync';
import { loginAccount, registerAccount, setCurrentUsername } from '../src/services/auth';
import { loadSettings, modelRecords, modelSlot, saveSettings, switchProviderProfile } from '../src/services/storage';

vi.mock('../src/services/deckSync',async importOriginal=>({
  ...await importOriginal<typeof import('../src/services/deckSync')>(),modelAccess:vi.fn(),
}));
afterEach(()=>{
  vi.mocked(modelAccess).mockReset();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});
it('persists selected web models, isolates encrypted keys and supports removal',async()=>{
  vi.stubGlobal('crypto',webcrypto);
  setCurrentUsername('trial');
  const access = await deriveAccess('trial','test-only-password');
  vi.mocked(modelAccess).mockResolvedValue({...access,token:'test-proof'});
  const send = vi.fn<typeof fetch>().mockImplementation(async()=>Response.json({choices:[]}));
  vi.stubGlobal('fetch',send);
  await saveWebKeys({openai:'fixture-openai',gemini:'fixture-gemini',deepseek:'fixture-deepseek'});
  expect(JSON.stringify(localStorage)).not.toContain('fixture');
  expect(loadSettings('other').configured).toEqual([]);
  for (const id of ['gemini','deepseek','openai'] as const) {
    saveSettings(switchProviderProfile(loadSettings('trial'),id),'trial');
    expect(loadSettings('trial').provider).toBe(id);
    const path = 'ai/'+id+(id==='gemini'?'/models':'/chat');
    await requestModel(path,{model:loadSettings('trial').model,messages:[]});
    const [url, options] = send.mock.lastCall!;
    if (id === 'deepseek') {
      expect(url).toBe('https://api.deepseek.com/v1/chat/completions');
      expect(options?.headers).toMatchObject({Authorization:'Bearer fixture-deepseek'});
      expect(options?.body).not.toContain('fixture');
    } else {
      expect(url).toBe(syncEndpoint+'/'+path);
      expect(options?.headers).toMatchObject({Authorization:'Bearer test-proof'});
      expect(JSON.parse(String(options?.body)).secret).toBe('fixture-'+id);
    }
  }
  await saveWebKeys({openai:null});
  expect(loadSettings('trial').provider).toBe('local');
  expect(loadSettings('trial').configured).toEqual(['deepseek','gemini']);
  await expect(requestModel('ai/openai/chat',{})).rejects.toThrow('密钥');
});

async function offlineAccount() {
  vi.stubGlobal('crypto',webcrypto);
  vi.stubGlobal('indexedDB',undefined);
  vi.mocked(modelAccess).mockRejectedValue(new Error('未开启同步'));
  const send = vi.fn<typeof fetch>().mockImplementation(async()=>Response.json({choices:[]}));
  vi.stubGlobal('fetch',send);
  expect(await registerAccount('LocalUser','long-password-123')).toMatchObject({ok:true});
  return send;
}

it('never contacts the cloud on local logins, including long passwords',async()=>{
  const send = await offlineAccount();
  setCurrentUsername(null);
  expect((await loginAccount('localuser','wrong-password-123')).ok).toBe(false);
  expect(await loginAccount('localuser','long-password-123',false)).toEqual({ok:true,username:'LocalUser'});
  expect(send).not.toHaveBeenCalled();
});

it('encrypts local keys and only sends credentials to the three official chat endpoints',async()=>{
  const send = await offlineAccount();
  await saveWebKeys({qwen:'fixture-qwen',siliconflow:'fixture-siliconflow',deepseek:'fixture-deepseek'});
  expect(JSON.stringify(localStorage)).not.toContain('fixture');
  expect(send).not.toHaveBeenCalled();
  for (const [id,url] of [
    ['deepseek','https://api.deepseek.com/v1/chat/completions'],
    ['qwen','https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'],
    ['siliconflow','https://api.siliconflow.cn/v1/chat/completions'],
  ] as const) {
    expect(modelRecords('LocalUser')[id]).toMatch(/^local:/);
    const settings = switchProviderProfile(loadSettings('LocalUser'),id);
    saveSettings(settings,'LocalUser');
    const payload = {model:settings.model,messages:[],temperature:0.4};
    await requestModel('ai/'+id+'/chat',{...payload,url:'https://example.test',secret:'ignored'});
    const [target,init] = send.mock.lastCall!;
    expect(target).toBe(url);
    expect(init).toMatchObject({redirect:'error',credentials:'omit',cache:'no-store',
      headers:{Authorization:'Bearer fixture-'+id}});
    expect(JSON.parse(String(init?.body))).toEqual(payload);
  }
  expect(loadSettings('LocalUser').model).toBe('Qwen/Qwen2.5-VL-72B-Instruct');
  await registerAccount('Another','1234');
  await saveWebKeys({qwen:'another-secret'});
  localStorage.setItem(modelSlot('Another'),JSON.stringify(modelRecords('LocalUser')));
  await expect(requestModel('ai/qwen/chat',{model:'qwen-plus'})).rejects.toThrow('无法解锁');
  expect(send).toHaveBeenCalledTimes(3);
});

it('requires cloud forwarding for international models even with locally saved keys',async()=>{
  const send = await offlineAccount();
  await saveWebKeys({openai:'fixture-openai',gemini:'fixture-gemini'});
  for (const path of ['ai/openai/chat','ai/gemini/models']) {
    await expect(requestModel(path,{})).rejects.toThrow('Gemini / OpenAI 网页端需开启云同步转发');
  }
  expect(send).not.toHaveBeenCalled();
});

it('retains local ciphertext across upgrade and rewraps the cloud key only',async()=>{
  const send = await offlineAccount();
  await saveWebKeys({qwen:'fixture-qwen'});
  const local = modelRecords('LocalUser').qwen;
  const old = await deriveAccess('LocalUser','old-password-123');
  const next = await deriveAccess('LocalUser','new-password-123');
  vi.mocked(modelAccess).mockResolvedValue({...old,token:'old-proof'});
  await saveWebKeys({openai:'fixture-openai'});
  const previous = modelRecords('LocalUser').openai;
  await rewrapWebKeys('LocalUser',old,next);
  expect(modelRecords('LocalUser').qwen).toBe(local);
  expect(modelRecords('LocalUser').openai).not.toBe(previous);
  vi.mocked(modelAccess).mockResolvedValue({...next,token:'new-proof'});
  await requestModel('ai/qwen/chat',{model:'qwen-plus'});
  expect(send.mock.lastCall![1]?.headers).toMatchObject({Authorization:'Bearer fixture-qwen'});
  await requestModel('ai/openai/chat',{});
  expect(JSON.parse(String(send.mock.lastCall![1]?.body)).secret).toBe('fixture-openai');
});

it('sanitizes direct errors and normalizes rate limits',async()=>{
  const send = await offlineAccount();
  await expect(requestModel('ai/qwen/chat',{})).rejects.toThrow('密钥');
  await saveWebKeys({qwen:'fixture-qwen'});
  for (const path of ['ai/qwen/models','ai/qwen/chat?url=evil','ai/gemini/../chat','ai/unknown/chat']) {
    await expect(requestModel(path,{})).rejects.toThrow('请求类型');
  }
  expect(send).not.toHaveBeenCalled();
  for (const status of [401,403,429,503]) {
    send.mockResolvedValueOnce(Response.json({error:{message:'fixture-qwen'}},{status,headers:{'retry-after':'5'}}));
    const result = await requestModel('ai/qwen/chat',{model:'qwen-plus'});
    expect(result.status).toBe(status);
    const {error} = await result.json();
    expect(error.message).toContain('通义千问');
    expect(error.message).not.toContain('fixture-qwen');
    if (status === 429) expect(error).toMatchObject({kind:'rate',retryAfter:5});
  }
  send.mockResolvedValueOnce(Response.json({choices:[{message:{content:'fixture-qwen'}}]}));
  const result = await requestModel('ai/qwen/chat',{model:'qwen-plus'});
  expect(result.status).toBe(502);
  expect(await result.text()).not.toContain('fixture-qwen');
});
it('renders escaped newlines without changing math commands',()=>{
  const html=renderToStaticMarkup(createElement(MathText,{text:String.raw`题目\n(1) $\nu \neq \nabla$\r\n(2)`}));
  expect(html).toContain('题目\n(1)');
  expect(html).toContain('\n(2)');
  expect(html).toContain('∇');
});
