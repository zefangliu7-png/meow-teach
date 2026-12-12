import { useState } from 'react';
import { Download } from 'lucide-react';
import { desktop, updateSession } from '../services/gateway';
import { exportStudy } from '../services/transfer';

export function AccountMove() {
  const [password,setPassword] = useState('');
  const [next,setNext] = useState('');
  const [confirm,setConfirm] = useState('');
  const [change,setChange] = useState(false);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');

  async function submit() {
    setBusy(true);
    setMessage('');
    try {
      if (change) {
        if (next !== confirm) throw new Error('两次输入的新密码不一致');
        await updateSession('password',{password,next});
        setChange(false);
        setNext('');
        setConfirm('');
        setMessage('桌面密码已更新，其他桌面登录已退出。请用新密码导出文件。');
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
        setMessage('已生成换机文件。请传到新设备，在网页登录页选择「从其他设备导入」。');
      }
      setPassword('');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '操作失败，请重试');
    } finally { setBusy(false); }
  }

  const input = 'rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent w-full p-2.5 text-sm';
  return <details className="paper p-4 text-sm">
    <summary className="cursor-pointer font-semibold">{desktop ? '换设备与修改密码' : '导出换机文件'}</summary>
    <div className="space-y-3 mt-3">
      <p className="text-xs leading-5">{change
        ? '更改这台 Mac 的登录密码。旧换机文件和已导入的账号仍使用导出时的密码。'
        : '用当前密码加密题库、复盘、错题和累计时长。文件不含 API 密钥。新设备导入后独立保存，不会自动同步。'}</p>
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
        {desktop && <button type="button" className="pick" disabled={busy} onClick={()=>{
          setChange(!change); setMessage(''); setNext(''); setConfirm('');
        }}>{change ? '返回导出' : '修改密码'}</button>}
      </div>
      {message && <p role="status" className="text-xs leading-5">{message}</p>}
    </div>
  </details>;
}
