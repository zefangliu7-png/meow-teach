import { expect, it, vi, afterEach } from 'vitest';
import { webcrypto } from 'node:crypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MathText } from '../src/components/MathText';
import { saveWebKeys, requestModel } from '../src/services/webModels';
import { deriveAccess, modelAccess } from '../src/services/deckSync';
import { loadSettings, saveSettings, switchProviderProfile } from '../src/services/storage';

vi.mock('../src/services/auth',()=>({getCurrentUsername:()=> 'trial'}));
vi.mock('../src/services/deckSync',async importOriginal=>({
  ...await importOriginal<typeof import('../src/services/deckSync')>(),modelAccess:vi.fn(),
}));
afterEach(()=>{vi.unstubAllGlobals();localStorage.clear();});
it('persists selected web models, isolates encrypted keys and supports removal',async()=>{
  vi.stubGlobal('crypto',webcrypto);
  const access = await deriveAccess('trial','test-only-password');
  vi.mocked(modelAccess).mockResolvedValue({...access,token:'test-proof'});
  const send = vi.fn().mockResolvedValue(new Response('{}'));
  vi.stubGlobal('fetch',send);
  await saveWebKeys({openai:'fixture-openai',gemini:'fixture-gemini',deepseek:'fixture-deepseek'});
  expect(JSON.stringify(localStorage)).not.toContain('fixture');
  expect(loadSettings('other').configured).toEqual([]);
  for (const id of ['gemini','deepseek','openai'] as const) {
    saveSettings(switchProviderProfile(loadSettings('trial'),id),'trial');
    expect(loadSettings('trial').provider).toBe(id);
    await requestModel('ai/'+id+(id==='gemini'?'/models':'/chat'),{});
    expect(JSON.parse(send.mock.lastCall![1].body).secret).toBe('fixture-'+id);
  }
  await saveWebKeys({openai:null});
  expect(loadSettings('trial').provider).toBe('local');
  expect(loadSettings('trial').configured).toEqual(['gemini','deepseek']);
  await expect(requestModel('ai/openai/chat',{})).rejects.toThrow('密钥');
});
it('renders escaped newlines without changing math commands',()=>{
  const html=renderToStaticMarkup(createElement(MathText,{text:String.raw`题目\n(1) $\nu \neq \nabla$\r\n(2)`}));
  expect(html).toContain('题目\n(1)');
  expect(html).toContain('\n(2)');
  expect(html).toContain('∇');
});
