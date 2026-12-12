import { Check } from 'lucide-react';
import type { AIProvider, AppSettings } from '../types';
import { engines, desktop } from '../services/gateway';

export function EngineSwitch({settings, select, expanded=false}: {
  settings: AppSettings; select:(id:AIProvider)=>void; expanded?:boolean;
}) {
  return <div className={expanded ? 'engines expanded' : 'engines'} role="group" aria-label="点评与出题引擎">
    {engines.map(({id,label}) => {
      const saved = settings.configured.includes(id);
      const hint = id === 'local' ? '无需密钥' : !desktop ? '需桌面版' : saved ? '本机账号已配置' : '未配置';
      return <button key={id} type="button" title={label+' · '+hint} aria-label={label+' · '+hint}
        aria-pressed={settings.provider === id} onClick={()=>select(id)}>
        {label}{saved && <Check size={13} aria-hidden/>}
      </button>;
    })}
  </div>;
}
