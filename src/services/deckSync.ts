import { endpoint as defaultEndpoint } from '../../cloud/location.json';
import { account, desktop, updateSession } from './gateway';
import { readCollection, writeCollection, scopedKey, KEYS } from './storage';
import { mergeDecks, type Collection } from './deckMerge';
import { readField, validQuestion } from './transfer';

function configuredEndpoint() {
  const value = (import.meta.env?.MEOW_PUBLIC_SYNC_ENDPOINT as string | undefined)?.trim().replace(/\/+$/, '');
  if (!value || !/^https?:\/\/[^/]/i.test(value) || /[\s\\?#]/.test(value)) return defaultEndpoint;
  try {
    const url = new URL(value);
    if (url.username || url.password) return defaultEndpoint;
    if (url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === 'localhost')) {
      return url.href.replace(/\/+$/, '');
    }
  } catch { /* Invalid build configuration, keep the bundled endpoint. */ }
  return defaultEndpoint;
}
export const syncEndpoint = configuredEndpoint();
const encoder = new TextEncoder();
const maxBytes = 1900000;
const invalid = '无法验证云端账号。请检查账号和密码，或先在首页启用题库同步。';
export class CloudAuthError extends Error {}
const networkHint = '中国大陆免 VPN 可创建本机直连账号，使用国内模型。云同步需能访问同步节点，或由部署者配置自定义域名。';
const offline = '云端暂时无法连接，本机更改已保留，联网后会重试。' + networkHint;
type Access = {owner:string; encryption:CryptoKey; authentication:CryptoKey};
type Snapshot = { revision:number; value:Collection };
const memory = new Map<string,Access>();
const latest = new Map<string,Snapshot>();
const id = (name:string) => name.trim().toLowerCase();
const hex = (bytes:ArrayBuffer) => Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');

export async function deriveAccess(name:string,password:string):Promise<Access> {
  const salt = encoder.encode('meowteach:v1:'+id(name));
  const owner = hex(await crypto.subtle.digest('SHA-256',salt));
  const source = await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  const material = await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},source,512);
  const encryption = await crypto.subtle.importKey('raw',material.slice(0,32),'AES-GCM',false,['encrypt','decrypt']);
  const authentication = await crypto.subtle.importKey('raw',material.slice(32),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return {owner,encryption,authentication};
}
const proof = async (key:Access) => hex(await crypto.subtle.sign('HMAC',key.authentication,encoder.encode('deck-sync-v1')));

// Keep non-exportable keys for remembered logins; the login password is never stored.
async function deviceKeys(name:string, value?:Access|null):Promise<Access|undefined> {
  if (!globalThis.indexedDB) return;
  return new Promise((resolve,reject)=>{
    const request = indexedDB.open('meowteach-sync-v1',1);
    request.onupgradeneeded = ()=>request.result.createObjectStore('accounts');
    request.onerror = ()=>reject(request.error);
    request.onsuccess = ()=>{
      const db = request.result;
      const tx = db.transaction('accounts', value === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('accounts');
      const op = value === undefined ? store.get(id(name)) : value ? store.put(value,id(name)) : store.delete(id(name));
      tx.oncomplete = ()=>{ db.close(); resolve(value === undefined ? op.result as Access : undefined); };
      tx.onabort = ()=>{ db.close(); reject(tx.error); };
    };
  });
}
async function keep(name:string, key:Access, remember=true) {
  memory.set(id(name),key);
  await deviceKeys(name,remember ? key : null).catch(()=>undefined);
}
export async function forgetSync(name:string) {
  memory.delete(id(name));
  latest.delete(id(name));
  await deviceKeys(name,null).catch(()=>undefined);
}
export async function hasSync(name:string) {
  return memory.has(id(name)) || !!await deviceKeys(name).catch(()=>undefined);
}

export async function seal(value:Collection, key:Access) {
  const bytes = JSON.stringify(value,(k,v)=>['apiKey','token','password','passwordHash','session'].includes(k) ? undefined : v);
  const compressed = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(key.owner)},key.encryption,compressed);
  if (ciphertext.byteLength+12 > maxBytes) throw new Error('题库压缩后超过 1.9 MB，暂时只保留在本机，请精简后重试。');
  return new Blob([iv,ciphertext],{type:'application/octet-stream'});
}
export async function unseal(data:ArrayBuffer, key:Access):Promise<Collection> {
  const raw = await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12),additionalData:encoder.encode(key.owner)},
    key.encryption,data.slice(12));
  const plain = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  const value:Collection = JSON.parse(plain,readField);
  if (!Array.isArray(value.decks) || !value.decks.every(d=>typeof d.id==='string' && Array.isArray(d.questions) && d.questions.every(validQuestion)) ||
      !Array.isArray(value.removed) || !Array.isArray(value.stamps)) throw new Error('云端题库格式异常，本机题库未更改');
  return value;
}
async function send(path:'/decks'|'/register'|'/rotate',key:Access,headers:Record<string,string>,blob?:Blob) {
  return fetch(syncEndpoint+path,{
    method:blob?'POST':'GET',credentials:'omit',redirect:'error',cache:'no-store',
    headers:{'X-Owner':key.owner,'Authorization':'Bearer '+await proof(key),...headers},
    body:blob,signal:AbortSignal.timeout(9000),
  }).catch(()=>null);
}
async function request(key:Access, revision:number, blob?:Blob) {
  const response = await send('/decks',key,{'X-Revision':String(revision)},blob);
  if (!response) throw new Error(revision ? offline : '无法连接云端，请检查网络后重试。' + networkHint);
  if (response.status === 401) throw new CloudAuthError(invalid);
  if (!response.ok && response.status !== 409) throw new Error(offline);
  return response;
}
async function download(key:Access,cached?:Snapshot):Promise<Snapshot> {
  const result = await request(key,cached?.revision ?? 0);
  if (result.status === 204 && cached) return cached;
  const revision = Number(result.headers.get('X-Revision'));
  if (!revision) throw new Error(offline);
  return {revision,value:await unseal(await result.arrayBuffer(),key)};
}
async function packageForMac(key:Access,value:Collection) {
  const bytes = new Uint8Array(await (await seal(value,key)).arrayBuffer());
  let binary = '';
  for (let n=0;n<bytes.length;n+=8192) binary += String.fromCharCode(...bytes.subarray(n,n+8192));
  return btoa(binary);
}

export async function registerCloudSync(name:string,password:string,remember=true) {
  const key = await deriveAccess(name,password);
  const value = readCollection(name);
  const response = await send('/register',key,{},await seal(value,key));
  if (response?.status === 409) throw new Error('该账号已被注册，请直接登录或更换用户名。');
  if (response?.status !== 204) throw new Error('无法连接云端完成注册，请检查网络后重试。' + networkHint);
  latest.set(id(name),{revision:Number(response.headers.get('X-Revision')) || 1,value});
  await keep(name,key,remember);
}

export async function enableSync(name:string,password:string,newCloudPassword?:string) {
  if (!desktop) {
    const {getCurrentUsername,loadAccounts,profileHash,saveCloudProfile} = await import('./auth');
    if (!name || getCurrentUsername() !== name) throw new Error('请先登录当前账号再启用同步。');
    const user = loadAccounts().find(a=>id(a.username) === id(name));
    if (!user || await profileHash(user,password) !== user.passwordHash) throw new Error('当前登录密码有误。');
    const cloudPass = newCloudPassword?.trim() ? newCloudPassword : password;
    if (cloudPass.length < 12 || cloudPass.length > 128) {
      throw new Error('云同步密码需为 12 至 128 位，请设置新的云同步密码。');
    }
    await registerCloudSync(name,cloudPass,true);
    await saveCloudProfile(name,cloudPass);
    return;
  }
  if (!account() || account()?.username!==name) throw new Error('请在 Mac 登录后启用同步');
  await updateSession('verify',{password});
  const key = await deriveAccess(name,password);
  if (!account()?.synced) {
    const value = readCollection(name);
    await updateSession('enroll',{password,sync:{endpoint:syncEndpoint,proof:await proof(key),blob:await packageForMac(key,value)}});
    latest.delete(id(name));
  } else latest.set(id(name),await download(key));
  await keep(name,key);
}

// Only a successfully decrypted server snapshot may establish a new web profile.
export async function connect(name:string,password:string,remember:boolean) {
  const key = await deriveAccess(name,password);
  const remote = await download(key);
  const local = localStorage.getItem(scopedKey(KEYS.DECKS,name)) === null
    ? {decks:[],removed:[],stamps:[]} : readCollection(name);
  const merged = mergeDecks(remote.value,local);
  writeCollection(name,merged);
  latest.set(id(name),remote);
  await keep(name,key,remember);
}
export async function unlockDesktop(name:string,password:string,remember:boolean) {
  if (account()?.synced) await keep(name,await deriveAccess(name,password),remember);
}

const same = (a:Collection,b:Collection) => JSON.stringify(a)===JSON.stringify(b);
async function exchange(name:string, key:Access) {
  for (let attempt=0;attempt<4;attempt++) {
    const remote = await download(key, latest.get(id(name)));
    if (memory.get(id(name)) !== key) return false;
    const local = readCollection(name);
    const merged = mergeDecks(remote.value,local);
    let revision = remote.revision;
    if (!same(merged,remote.value)) {
      const body = await seal(merged,key);
      if (memory.get(id(name)) !== key) return false;
      const result = await request(key,revision,body);
      if (result.status === 409) { latest.delete(id(name)); continue; }
      revision = Number(result.headers.get('X-Revision'));
    }
    if (memory.get(id(name)) !== key) return false;
    latest.set(id(name),{revision,value:merged});
    if (!same(local,readCollection(name))) continue;
    if (!same(local,merged)) writeCollection(name,merged);
    return true;
  }
  throw new Error('另一个设备正在更新，稍后自动重试');
}
let chain:Promise<unknown> = Promise.resolve();
export function syncDecks(name:string):Promise<boolean> {
  const task = chain.then(async ()=>{
    const key = memory.get(id(name)) ?? await deviceKeys(name);
    if (!key) return false;
    memory.set(id(name),key);
    return exchange(name,key);
  });
  chain = task.catch(()=>undefined);
  return task;
}

export async function changePassword(password:string,next:string) {
  const user = desktop ? account() : null;
  if (desktop && !user?.synced) return updateSession('password',{password,next});
  const name = desktop ? user?.username : (await import('./auth')).getCurrentUsername();
  if (!name) throw new Error('请先登录后再修改密码。');
  if (!desktop) {
    if (next.length < 12 || next.length > 128) throw new Error('新密码需为 12 至 128 位。');
    if (next === password) throw new Error('新密码不能与当前密码相同。');
  }
  const old = await deriveAccess(name,password);
  const remote = await download(old);
  const replacement = await deriveAccess(name,next);
  const nextProof = await proof(replacement);
  if (desktop) {
    const sync = {endpoint:syncEndpoint,proof:await proof(old),nextProof,revision:remote.revision,
      blob:await packageForMac(replacement,remote.value)};
    await updateSession('password',{password,next,sync});
  } else {
    const response = await send('/rotate',old,{
      'X-Revision':String(remote.revision),'X-New-Proof':nextProof,
    },await seal(remote.value,replacement));
    if (response?.status === 401) throw new CloudAuthError(invalid);
    if (response?.status === 409) throw new Error('云端题库或密码已变更，请重新登录后重试。');
    if (response?.status !== 204) throw new Error('无法确认云端密码是否已更新，请检查网络后重新登录。');
    const {saveCloudProfile} = await import('./auth');
    await saveCloudProfile(name,next);
    const {rewrapWebKeys} = await import('./webModels');
    await rewrapWebKeys(name,old,replacement);
  }
  latest.delete(id(name));
  await keep(name,replacement);
}

export async function modelAccess(name:string) {
  const key = memory.get(id(name)) ?? await deviceKeys(name);
  if (!key) throw new CloudAuthError('请先在首页启用题库同步，或用已开启同步的账号重新登录，再使用 Gemini / OpenAI。');
  return {owner:key.owner, encryption:key.encryption, token:await proof(key)};
}
