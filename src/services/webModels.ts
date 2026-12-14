import { endpoint } from '../../cloud/location.json';
import { getCurrentUsername } from './auth';
import { modelAccess } from './deckSync';
import type { KeyChanges, Online } from './gateway';
import { modelRecords, modelSlot, webConfigured } from './storage';

const encode = (value:string) => new TextEncoder().encode(value);
const context = (owner:string,id:string) => encode('meowteach:model:v1:'+owner+':'+id);
function current() {
  const name = getCurrentUsername();
  if (!name) throw new Error('请重新登录');
  return name;
}

export async function saveWebKeys(changes:KeyChanges) {
  const name = current();
  const {owner,encryption} = await modelAccess(name);
  const records = modelRecords(name);
  for (const id of Object.keys(changes) as Online[]) {
    const value = changes[id];
    if (value === null) delete records[id];
    else if (value) {
      if (!/^[!-~]{8,512}$/.test(value)) throw new Error('请粘贴完整密钥，检查是否有空格。');
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const bytes = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:context(owner,id)},encryption,encode(value));
      records[id] = btoa(String.fromCharCode(...iv,...new Uint8Array(bytes)));
    }
  }
  localStorage.setItem(modelSlot(name),JSON.stringify(records));
  return webConfigured(name);
}

export async function rewrapWebKeys(name:string, old:{owner:string; encryption:CryptoKey}, next:{owner:string; encryption:CryptoKey}) {
  const records = modelRecords(name);
  const ids = Object.keys(records) as Online[];
  if (!ids.length) return;
  const updated:Partial<Record<Online,string>> = {};
  for (const id of ids) {
    const record = records[id];
    if (!record) continue;
    try {
      const bytes = Uint8Array.from(atob(record),c=>c.charCodeAt(0));
      const plain = await crypto.subtle.decrypt({
        name:'AES-GCM',iv:bytes.slice(0,12),additionalData:context(old.owner,id),
      },old.encryption,bytes.slice(12));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const sealed = await crypto.subtle.encrypt({
        name:'AES-GCM',iv,additionalData:context(next.owner,id),
      },next.encryption,plain);
      updated[id] = btoa(String.fromCharCode(...iv,...new Uint8Array(sealed)));
    } catch {
      // Drop unreadable legacy records cleanly so settings can prompt re-entry if needed.
    }
  }
  localStorage.setItem(modelSlot(name),JSON.stringify(updated));
}

export async function requestModel(path:string,body:unknown) {
  const name = current();
  const id = path.split('/')[1] as Online;
  const {owner,encryption,token} = await modelAccess(name);
  const record = modelRecords(name)[id];
  if (!record) throw new Error('请在设置中填写此模型的密钥。');
  let secret:string;
  try {
    const bytes = Uint8Array.from(atob(record),c=>c.charCodeAt(0));
    secret = new TextDecoder().decode(await crypto.subtle.decrypt({
      name:'AES-GCM',iv:bytes.slice(0,12),additionalData:context(owner,id),
    },encryption,bytes.slice(12)));
  } catch { throw new Error('无法解锁密钥，请在设置中重新填写。'); }
  const result = await fetch(endpoint+'/'+path,{
    method:'POST',cache:'no-store',credentials:'omit',redirect:'error',
    headers:{'Content-Type':'application/json','X-Owner':owner,Authorization:'Bearer '+token},
    body:JSON.stringify({secret,body}),
  }).catch(()=>{throw new Error('无法连接模型，请检查网络后重试。');});
  if (result.status === 401 && !(await result.clone().text())) throw new Error('请重新登录并检查密钥。');
  return result;
}
