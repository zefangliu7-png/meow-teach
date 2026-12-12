import { ArrowRight, Cat, Moon, Sun } from 'lucide-react';
import { APP_VERSION } from '../version';

interface WelcomeScreenProps {
  theme: 'light' | 'dark' | 'system';
  onToggleTheme: () => void;
  onStartStudy: () => void;
  returning: boolean;
}

export function WelcomeScreen({theme, onToggleTheme, onStartStudy, returning}: WelcomeScreenProps) {
  return <div className="welcome min-h-dvh flex flex-col">
    <header className="max-w-6xl w-full mx-auto flex items-center gap-3 p-6">
      <Cat className="brand-cat"/><strong>喵讲堂</strong><small>{APP_VERSION}</small>
      <button className="ml-auto p-3 cursor-pointer" onClick={onToggleTheme} aria-label="切换主题">
        {theme === 'dark' ? <Sun size={20}/> : <Moon size={20}/>}
      </button>
    </header>
    <main className="m-auto w-full max-w-xl px-6 pb-16 text-center">
      <div>
        <h1 className="text-3xl sm:text-4xl leading-[1.3] font-bold my-5">讲一遍解题思路</h1>
        <p className="leading-7 text-zinc-600 dark:text-zinc-300">选一道题，用语音或文字讲出思路。<br/>对照反馈，找出漏掉的知识点，再讲一遍。</p>
        <button onClick={onStartStudy} className="primary mt-8">{returning ? '进入我的题库' : '开始学习'} <ArrowRight size={18}/></button>
      </div>
    </main>
  </div>;
}
