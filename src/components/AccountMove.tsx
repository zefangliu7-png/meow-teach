import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { getCurrentUsername } from '../services/auth';
import { changePassword, hasSync } from '../services/deckSync';
import { desktop } from '../services/gateway';
import { exportStudy } from '../services/transfer';

export function AccountMove() {
  const [password,setPassword] = useState('');
  const [next,setNext] = useState('');
  const [confirm,setConfirm] = useState('');
  const [change,setChange] = useState(false);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [canChange,setCanChange] = useState(desktop);

  useEffect(()=>{
    if (desktop) return;
    const name = getCurrentUsername();
    if (!name) return;
    let active = true;
    void hasSync(name).then(ready=>{ if (active) setCanChange(ready); });
    return ()=>{ active=false; };
  },[]);

  async function submit() {
    setBusy(true);
    setMessage('');
    try {
      if (change) {
        if (next !== confirm) throw new Error('两次输入的新密码不一致');
        await changePassword(password,next);
        setChange(false);
        setNext('');
        setConfirm('');
        setMessage('密码已更新。其他已开启同步的设备请用新密码重新登录。');
      } else {
        const blob = await exportStudy(password);
        const href = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = href;
        link.download = '喵讲堂换机-'+new Date().toISOString().slice(0,10)+'.meow';
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(()=>URL.revokeObjectURL(href),60000);
        setMessage('已生成换机文件。请传到新设备，在网页登录页选择「从备份文件恢复」。');
      }
      setPassword('');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '操作失败，请重试');
    } finally { setBusy(false); }
  }

  const input = 'rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent w-full p-2.5 text-sm';
  return <details className="border-t border-zinc-200 dark:border-zinc-800 pt-4 text-sm">
    <summary className="cursor-pointer font-semibold">{canChange ? '修改密码与离线备份' : '导出换机文件'}</summary>
    <div className="space-y-3 mt-3">
      <p className="text-xs leading-5">{change
        ? '同步已开启时将同时更新云端密码，本浏览器已保存的模型密钥会自动迁移。旧备份仍使用导出时的密码。'
        : '用当前密码加密题库、复盘、错题和累计时长。文件不含 API 密钥。自动同步题库无需导出。'}</p>
      <input className={input} type="password" autoComplete="current-password" placeholder="当前登录密码"
        aria-label="当前登录密码" value={password} onChange={e=>setPassword(e.target.value)}/>
      {change && <>
        <input className={input} type="password" autoComplete="new-password" placeholder="新密码（12 至 128 位）"
          aria-label="新密码" value={next} onChange={e=>setNext(e.target.value)}/>
        <input className={input} type="password" autoComplete="new-password" placeholder="再次输入新密码"
          aria-label="确认新密码" value={confirm} onChange={e=>setConfirm(e.target.value)}/>
      </>}
      <div className="flex flex-wrap gap-3 items-center">
        <button type="button" className="primary" disabled={busy || !password || (change && !next)} onClick={submit}>
          {!change && <Download size={16}/>}{busy ? '处理中…' : change ? '确认修改密码' : '导出加密文件'}
        </button>
        {canChange && <button type="button" className="pick" disabled={busy} onClick={()=>{
          setChange(!change); setMessage(''); setNext(''); setConfirm('');
        }}>{change ? '返回导出' : '修改密码'}</button>}
      </div>
      {message && <p role="status" className="text-xs leading-5">{message}</p>}
    </div>
  </details>;
}
