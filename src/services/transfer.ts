import { ACCOUNTS_KEY, getCurrentUsername, loadAccounts, profileHash, setCurrentUsername } from './auth';
import { desktop, updateSession } from './gateway';
import { KEYS, loadDecks, loadDismissedBuiltIns, loadMistakes, loadReports, loadTotalStudySec, scopedKey } from './storage';
import type { Question } from '../types';

const encoder = new TextEncoder();
const signature = encoder.encode('MeowTeach-1');
const maxBytes = 16 * 1024 * 1024;

async function fileKey(password: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},base,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}

function snapshot(username: string) {
  return {
    username, decks:loadDecks(username), reports:loadReports(username), mistakes:loadMistakes(username),
    dismissed:[...loadDismissedBuiltIns(username)], seconds:loadTotalStudySec(username),
  };
}

export async function exportStudy(password: string) {
  const username = getCurrentUsername();
  if (!username) throw new Error('请重新登录');
  if (desktop) {
    const verified = await updateSession('verify',{password});
    if (verified?.username !== username) throw new Error('账号已切换，请刷新页面');
  } else {
    const user = loadAccounts().find(a=>a.username === username);
    if (!user || await profileHash(user,password) !== user.passwordHash) throw new Error('当前密码不正确');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await fileKey(password,salt);
  const json = JSON.stringify(snapshot(username),(k,v) =>
    ['apiKey','password','passwordHash','session','token'].includes(k) ? undefined : v);
  const encrypted = await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(json));
  const file = new Blob([signature,salt,iv,encrypted],{type:'application/octet-stream'});
  if (file.size > maxBytes) throw new Error('学习数据超过 16 MB，无法生成换机文件');
  return file;
}

export function validQuestion(q: Question) {
  return q && typeof q.id === 'string' && typeof q.title === 'string'
    && typeof q.prompt === 'string' && Array.isArray(q.tags) && Array.isArray(q.keyPoints);
}

// Study diagrams are rendered inline. Reject active content in imported illustrations.
export function readField(name: string, value: unknown) {
  if (name !== 'diagramSvg' && name !== 'fbdSvg') return value;
  if (!value) return undefined;
  if (typeof value !== 'string') throw new Error();
  const doc = new DOMParser().parseFromString(value,'image/svg+xml');
  if (doc.documentElement.localName !== 'svg' || doc.doctype) return undefined;
  for (const node of doc.querySelectorAll('*')) {
    if (!/^(svg|g|defs|marker|path|line|polygon|polyline|circle|ellipse|rect|text|tspan|title|desc|clipPath|linearGradient|radialGradient|stop|pattern)$/.test(node.localName)) return undefined;
    for (const attr of node.attributes) {
      if (/^on|href|src|^style$/i.test(attr.name) || /url\(\s*[^#]/i.test(attr.value)) return undefined;
    }
  }
  return new XMLSerializer().serializeToString(doc.documentElement);
}

export async function importStudy(file: Blob, username: string, password: string, remember: boolean) {
  if (desktop) throw new Error('请在网页版导入');
  if (!file.size || file.size > maxBytes) throw new Error('请选择小于 16 MB 的换机文件');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const start = signature.length;
  if (!signature.every((v,i)=>bytes[i] === v)) throw new Error('请选择喵讲堂导出的 .meow 文件');
  let data: ReturnType<typeof snapshot>;
  try {
    const key = await fileKey(password,bytes.slice(start,start+16));
    const decoded = await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(start+16,start+28)},key,bytes.slice(start+28));
    data = JSON.parse(new TextDecoder().decode(decoded),readField);
    if (typeof data.username !== 'string' || !data.username.trim() || data.username.length > 24 ||
      !Array.isArray(data.decks) || !data.decks.every(d=>typeof d.id === 'string' && Array.isArray(d.questions) && d.questions.every(validQuestion)) ||
      !Array.isArray(data.reports) || !data.reports.every(r=>Array.isArray(r.attempts) && r.attempts.every(a=>a.finalFeedback)) ||
      !Array.isArray(data.mistakes) || !data.mistakes.every(m=>validQuestion(m.question)) ||
      !Array.isArray(data.dismissed) || !Number.isFinite(data.seconds)) throw new Error();
  } catch {
    throw new Error('无法打开文件。请检查导出时使用的密码和文件是否完整。');
  }
  const name = data.username;
  if (name.toLowerCase() !== username.trim().toLowerCase()) throw new Error('账号与换机文件不一致');
  const salt = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const passwordHash = await profileHash({username:name,salt},password);
  const users = loadAccounts();
  const records = new Map([
    [scopedKey(KEYS.DECKS,name), JSON.stringify(data.decks)],
    [scopedKey(KEYS.REPORTS,name), JSON.stringify(data.reports)],
    [scopedKey(KEYS.MISTAKES,name), JSON.stringify(data.mistakes)],
    [scopedKey(KEYS.DISMISSED_BUILTINS,name), JSON.stringify(data.dismissed)],
    [scopedKey(KEYS.STUDY_TOTAL_SEC,name), String(data.seconds)],
  ]);
  if (users.some(u=>u.username.toLowerCase() === name.toLowerCase()) ||
      [...records.keys()].some(key=>localStorage.getItem(key) !== null)) {
    throw new Error('本浏览器已有同名账号或记录，已停止导入以免覆盖。请直接登录或使用另一个浏览器。');
  }
  const oldUsers = localStorage.getItem(ACCOUNTS_KEY);
  try {
    for (const [key,value] of records) localStorage.setItem(key,value);
    localStorage.setItem(ACCOUNTS_KEY,JSON.stringify([...users,{username:name,salt,passwordHash,createdAt:Date.now()}]));
    setCurrentUsername(name,remember);
  } catch {
    for (const key of records.keys()) localStorage.removeItem(key);
    if (oldUsers === null) localStorage.removeItem(ACCOUNTS_KEY);
    else localStorage.setItem(ACCOUNTS_KEY,oldUsers);
    setCurrentUsername(null);
    throw new Error('无法保存。请检查浏览器存储空间或退出无痕浏览。');
  }
  return name;
}
