import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { Cloud, CloudCheck, CloudOff, RefreshCw } from 'lucide-react';
import type { Deck } from '../types';
import { account, desktop } from '../services/gateway';
import { loadDecks } from '../services/storage';
import { enableSync, hasSync, syncDecks } from '../services/deckSync';

interface Props {
  name:string;
  decks:Deck[];
  setDecks:Dispatch<SetStateAction<Deck[]>>;
  visible:boolean;
}

export function DeckSync({name,decks,setDecks,visible}:Props) {
  const [state,setState] = useState<'checking'|'local'|'working'|'done'|'error'>('checking');
  const [password,setPassword] = useState('');
  const [open,setOpen] = useState(false);
  const [message,setMessage] = useState('');
  const [enabled,setEnabled] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const reload = useCallback(()=>setRefresh(n=>n+1),[]);

  useEffect(()=>{
    let active = true;
    void hasSync(name).then(ready=>{
      if (!active) return;
      setEnabled(ready);
      if (!ready) setState('local');
    });
    return ()=>{active=false;};
  },[name]);

  useEffect(()=>{
    if (!enabled) return;
    let active = true;
    let running = false;
    const run = async () => {
      if (running || !active) return;
      running = true;
      setState('working');
      try {
        if (!await syncDecks(name)) throw new Error('请退出并重新登录以连接题库。');
        if (!active) return;
        const data = loadDecks(name);
        setDecks(old=>JSON.stringify(old) === JSON.stringify(data) ? old : data);
        setState('done');
      } catch (err) {
        if (active) {
          setMessage(err instanceof Error ? err.message : '同步失败，稍后重试');
          setState('error');
        }
      } finally { running=false; }
    };
    const check = ()=>{ if (!document.hidden) void run(); };
    const timer = window.setTimeout(run,300);
    const interval = window.setInterval(check,45000);
    window.addEventListener('online',check);
    window.addEventListener('focus',check);
    document.addEventListener('visibilitychange',check);
    return ()=>{
      active=false;
      window.clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener('online',check);
      window.removeEventListener('focus',check);
      document.removeEventListener('visibilitychange',check);
    };
  },[enabled,name,decks,setDecks,refresh]);

  async function enable() {
    setState('working');
    setMessage('');
    try {
      await enableSync(name,password);
      setPassword('');
      setOpen(false);
      setEnabled(true);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '暂时无法启用');
      setState('local');
    }
  }
  if (!visible || state==='checking') return null;
  const busy = state==='working';
  return <section className="mb-4 text-sm" aria-label="题库云同步">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0 flex-1" role="status">
        {state==='done' ? <CloudCheck size={18}/> : state==='error' ? <CloudOff className="shrink-0" size={18}/> : <Cloud size={18}/>}
        {busy ? '正在同步题库…' : state==='done' ? '题库已加密同步' : state==='error' ? message :
          desktop ? '将题库带到其他设备' : '本机题库 · 如已开启云同步，请重新登录'}
      </div>
      {enabled ? <button disabled={busy} className="pick" onClick={reload}>
        <RefreshCw size={14} className={busy?'animate-spin':''}/>立即同步
      </button> : desktop && <button className="pick" onClick={()=>setOpen(!open)}>
        {open?'收起':account()?.synced?'连接云端题库':'启用题库同步'}
      </button>}
    </div>
    {open && <form className="paper p-4 space-y-3" onSubmit={e=>{e.preventDefault();void enable();}}>
      <p className="leading-6">输入当前桌面密码，题库会在本机加密后上传。其他设备用同一账号和密码登录即可。API 密钥、错题和复盘不上传。</p>
      <div className="flex flex-wrap gap-2">
        <input className="min-w-0 flex-1 border rounded-xl px-3 py-2" type="password" autoComplete="current-password" aria-label="当前桌面密码"
          placeholder="当前桌面密码" required value={password} onChange={e=>setPassword(e.target.value)}/>
        <button className="primary" disabled={busy || !password}>确认并同步</button>
      </div>
      {message && <p role="alert">{message}</p>}
    </form>}
  </section>;
}
