import type { AIProvider } from '../types';

export const desktop = location.origin === 'http://localhost:5173' && import.meta.env.PROD;
export const providerNames = {
  gemini: 'Gemini', deepseek: 'DeepSeek', openai: 'OpenAI 兼容', local: '离线',
} satisfies Record<AIProvider, string>;
export const engines = (Object.keys(providerNames) as AIProvider[]).map(id => ({id,label:providerNames[id]}));
export type Online = Exclude<AIProvider,'local'>;
export type KeyChanges = Partial<Record<Online,string|null>>;
type Session = { username:string; id:string; configured:Online[] };
let session: Session | null = null;
export const account = () => session;

export function post(path: string, body: unknown = {}) {
  return fetch('/api/'+path, {
    method:'POST', credentials:'same-origin', cache:'no-store', redirect:'error',
    headers:{'Content-Type':'application/json','X-Meow':'1','X-Account':session?.id ?? ''},
    body:JSON.stringify(body),
  });
}

export async function updateSession(action: 'session'|'login'|'register'|'logout'|'keys', body?:unknown) {
  if (!desktop) throw new Error('请从本机桌面打开喵讲堂');
  const response = await post(action, body).catch(()=>null);
  const data = await response?.json().catch(()=>undefined);
  if (!response?.ok || data === undefined) {
    throw new Error(data?.error?.message || '本机代理未连接，请重新打开桌面喵讲堂');
  }
  session = data;
  return session;
}
