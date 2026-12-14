// @ts-expect-error The shared JavaScript module has no .d.mts file. Type its browser API below.
import * as limits from '../../server/limits.mjs';
import { getCurrentUsername, loadAccounts } from './auth';
import { modelAccess, syncEndpoint } from './deckSync';
import { directCnProviders, providerNames, validModelName, type KeyChanges, type Online } from './gateway';
import { modelRecords, modelSlot, webConfigured } from './storage';

type Vault = { owner:string; encryption:CryptoKey };
type ChatProvider = Exclude<Online,'gemini'>;
const {chatEndpoints,classifyLimit,modelRoute}: {
  chatEndpoints:Readonly<Record<ChatProvider,string>>;
  modelRoute:(path:string)=>{provider:Online; op:string} | null;
  classifyLimit:(res:Response,id:Online)=>Promise<{kind:string; message:string; retryAfter?:number}>;
} = limits;
const encode = (value:string) => new TextEncoder().encode(value);
const context = (owner:string,id:string) => encode('meowteach:model:v1:'+owner+':'+id);
const localPrefix = 'local:';
const testKeys = new Map<string,CryptoKey>();
const cloudRequired = 'Gemini / OpenAI 网页端需开启云同步转发；中国大陆免 VPN 建议直接选用 DeepSeek、通义千问或硅基流动';

function current() {
  const name = getCurrentUsername();
  if (!name) throw new Error('请重新登录');
  return name;
}

async function localVault(name:string, create=false):Promise<Vault> {
  const owner = localPrefix + name.trim().toLowerCase();
  const missing = new Error('本机密钥库不可用，请检查浏览器存储权限或重新填写密钥。');
  const candidate = create
    ? await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
    : undefined;
  if (!globalThis.indexedDB) {
    if (!import.meta.env.TEST) throw missing;
    const encryption = testKeys.get(owner) ?? candidate;
    if (!encryption) throw missing;
    testKeys.set(owner,encryption);
    return {owner,encryption};
  }

  return new Promise((resolve,reject)=>{
    const open = indexedDB.open('meowteach-local-vault-v1',1);
    open.onupgradeneeded = ()=>open.result.createObjectStore('accounts');
    open.onerror = ()=>reject(missing);
    open.onsuccess = ()=>{
      const db = open.result;
      // Read and conditionally insert in one transaction so concurrent tabs share a key.
      const tx = db.transaction('accounts',create ? 'readwrite' : 'readonly');
      const store = tx.objectStore('accounts');
      const read = store.get(owner);
      read.onsuccess = ()=>{
        if (!read.result && candidate) store.add(candidate,owner);
      };
      tx.oncomplete = ()=>{
        const encryption = read.result ?? candidate;
        if (encryption) resolve({owner,encryption});
        else reject(missing);
      };
      tx.onabort = ()=>reject(missing);
      db.close();
    };
  });
}

async function encrypt(vault:Vault,id:Online,plain:ArrayBuffer | Uint8Array<ArrayBuffer>) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt({
    name:'AES-GCM',iv,additionalData:context(vault.owner,id),
  },vault.encryption,plain);
  return btoa(String.fromCharCode(...iv,...new Uint8Array(bytes)));
}

function decrypt(vault:Vault,id:Online,record:string) {
  const bytes = Uint8Array.from(atob(record),c=>c.charCodeAt(0));
  return crypto.subtle.decrypt({
    name:'AES-GCM',iv:bytes.slice(0,12),additionalData:context(vault.owner,id),
  },vault.encryption,bytes.slice(12));
}

export async function saveWebKeys(changes:KeyChanges) {
  const name = current();
  const ids = Object.keys(changes) as Online[];
  const records = modelRecords(name);
  let vault:Vault | undefined;
  let prefix = '';
  for (const id of ids) {
    if (id !== 'gemini' && !Object.hasOwn(chatEndpoints,id)) throw new Error('未知模型供应商。');
    const value = changes[id];
    if (value === null) delete records[id];
    else if (value) {
      if (!/^[!-~]{8,512}$/.test(value)) throw new Error('请粘贴完整密钥，检查是否有空格。');
      if (!vault) {
        try { vault = await modelAccess(name); }
        catch (error) {
          const profile = loadAccounts().find(a=>a.username.toLowerCase() === name.toLowerCase());
          if (!profile || profile.cloud) throw error;
          vault = await localVault(name,true);
          prefix = localPrefix;
        }
      }
      records[id] = prefix + await encrypt(vault,id,encode(value));
    }
  }
  localStorage.setItem(modelSlot(name),JSON.stringify(records));
  return webConfigured(name);
}

export async function rewrapWebKeys(name:string, old:Vault, next:Vault) {
  const records = modelRecords(name);
  const ids = Object.keys(records) as Online[];
  if (!ids.length) return;
  for (const id of ids) {
    const record = records[id];
    if (!record || record.startsWith(localPrefix)) continue;
    try {
      records[id] = await encrypt(next,id,await decrypt(old,id,record));
    } catch {
      // Drop unreadable legacy records so settings can prompt re-entry.
      delete records[id];
    }
  }
  localStorage.setItem(modelSlot(name),JSON.stringify(records));
}

async function directChat(id:ChatProvider,secret:string,body:unknown) {
  const {model,messages,temperature} = (body ?? {}) as Record<string,unknown>;
  const fail = (status:number,message:string)=>Response.json({error:{message:providerNames[id]+message}},{status});
  if (typeof model !== 'string' || !validModelName(id,model)) return fail(400,' 模型名称无效，请检查设置。');
  const res = await fetch(chatEndpoints[id],{
    method:'POST',cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(120000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+secret},
    body:JSON.stringify({model,messages,temperature}),
  }).catch(()=>null);
  if (!res) return fail(502,' 连接失败，请检查网络后重试。');
  if (res.status === 429) return Response.json({error:await classifyLimit(res,id)},{status:429});
  if (res.status === 401 || res.status === 403) return fail(res.status,' 拒绝访问，请检查密钥和模型权限。');
  if (res.status >= 500) return fail(res.status,' 服务暂时不可用，请稍后重试。');
  if (!res.ok) return fail(res.status >= 400 ? res.status : 502,' 请求失败，请检查模型名称和额度。');
  const data = await res.json().catch(()=>null);
  if (!Array.isArray(data?.choices) || JSON.stringify(data.choices).includes(JSON.stringify(secret).slice(1,-1))) {
    return fail(502,' 模型返回异常，请稍后重试。');
  }
  return Response.json({choices:data.choices});
}

export async function requestModel(path:string,body:unknown) {
  const name = current();
  const route = path.startsWith('ai/') && modelRoute(path.slice(3));
  if (!route) throw new Error('请检查模型名称和请求类型。');
  const {provider:id,op} = route;
  const direct = id !== 'gemini' && directCnProviders.has(id) && op === 'chat';
  const record = modelRecords(name)[id];
  if (direct && !record) throw new Error('请在设置中填写此模型的密钥。');
  const local = record?.startsWith(localPrefix);
  const cloud = direct ? null : await modelAccess(name).catch(()=>{throw new Error(cloudRequired);});
  if (!record) throw new Error('请在设置中填写此模型的密钥。');
  let secret:string;
  try {
    const plain = local
      ? await decrypt(await localVault(name),id,record.slice(localPrefix.length))
      : await decrypt(cloud ?? await modelAccess(name),id,record);
    secret = new TextDecoder().decode(plain);
  } catch { throw new Error('无法解锁密钥，请在设置中重新填写。'); }
  if (direct) return directChat(id,secret,body);
  if (!cloud) throw new Error(cloudRequired);
  const result = await fetch(syncEndpoint+'/'+path,{
    method:'POST',cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(120000),
    headers:{'Content-Type':'application/json','X-Owner':cloud.owner,Authorization:'Bearer '+cloud.token},
    body:JSON.stringify({secret,body}),
  }).catch(()=>{throw new Error('无法连接模型，请检查网络后重试。');});
  if (result.status === 401 && !(await result.clone().text())) throw new Error('请重新登录并检查密钥。');
  return result;
}
