import type { AIProvider } from '../types';

export const desktop = location.origin === 'http://localhost:5173' && import.meta.env.PROD;
export const providerNames = {
  deepseek: 'DeepSeek', qwen: '通义千问', siliconflow: '硅基流动',
  gemini: 'Gemini', openai: 'OpenAI', local: '离线',
} satisfies Record<AIProvider, string>;
export const engines = (Object.keys(providerNames) as AIProvider[]).map(id => ({id,label:providerNames[id]}));
export type Online = Exclude<AIProvider,'local'>;
export const directCnProviders = new Set<Online>(['deepseek', 'qwen', 'siliconflow']);

export function validModelName(provider: Online, model: string): boolean {
  if (typeof model !== 'string' || !model.length || model.length > 128 || model.includes('..')) return false;
  if (provider === 'gemini') return /^[a-zA-Z0-9_.-]{1,128}$/.test(model);
  return /^[a-zA-Z0-9_.:-]+(?:\/[a-zA-Z0-9_.:-]+){0,2}$/.test(model);
}
export type KeyChanges = Partial<Record<Online,string|null>>;
type Session = { username:string; id:string; configured:Online[]; synced:boolean };
let session: Session | null = null;
export const account = () => session;

export class ModelLimit extends Error {
  readonly kind: string;
  readonly until: number;
  constructor(message: string, kind: string, seconds: number) {
    super(message);
    this.kind = kind;
    this.until = Date.now() + seconds * 1000;
  }
}

export async function post(path: string, body: unknown = {}) {
  const response = !desktop && path.startsWith('ai/')
    ? await (await import('./webModels')).requestModel(path,body)
    : await fetch('/api/'+path, {
    method:'POST', credentials:'same-origin', cache:'no-store', redirect:'error',
    headers:{'Content-Type':'application/json','X-Meow':'1','X-Account':session?.id ?? ''},
    body:JSON.stringify(body),
  });
  if (path.startsWith('ai/') && response.status === 429) {
    const data = await response.json().catch(() => null);
    const error = data?.error;
    const seconds = Number.isSafeInteger(error?.retryAfter) ? error.retryAfter : 0;
    throw new ModelLimit(error?.kind ? error.message : '请求受限（429），请检查额度或稍后再试。',
      error?.kind ?? 'unknown', seconds);
  }
  return response;
}

export async function updateSession(action: 'session'|'login'|'register'|'logout'|'keys'|'verify'|'password'|'enroll', body?:unknown) {
  if (!desktop) throw new Error('请从本机桌面打开喵讲堂');
  const response = await post(action, body).catch(()=>null);
  const data = await response?.json().catch(()=>undefined);
  if (!response?.ok || data === undefined) {
    throw new Error(data?.error?.message || '本机代理未连接，请重新打开桌面喵讲堂');
  }
  session = data;
  return session;
}
