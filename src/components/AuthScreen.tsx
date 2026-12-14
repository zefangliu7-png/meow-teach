import { importStudy } from '../services/transfer';
import { desktop } from '../services/gateway';
import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Moon, Sun, User, AlertCircle } from 'lucide-react';
import { loginAccount, registerAccount } from '../services/auth';

interface AuthScreenProps {
  theme: 'light' | 'dark' | 'system';
  onToggleTheme: () => void;
  onBack: () => void;
  onAuthenticated: (username: string) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  theme,
  onToggleTheme,
  onBack,
  onAuthenticated,
}) => {
  const [moving,setMoving] = useState(false);
  const [file,setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [offlineOnly, setOfflineOnly] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [remember30Days, setRemember30Days] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (mode === 'register' && password !== confirmPassword) {
      setErrorMsg('两次输入的密码不一致');
      return;
    }

    setIsSubmitting(true);
    try {
      if (moving) {
        if (!file) throw new Error('请先选择换机文件');
        onAuthenticated(await importStudy(file,username,password,remember30Days));
        return;
      }
      const res =
        mode === 'register'
          ? await registerAccount(username, password, remember30Days, { cloud: !offlineOnly })
          : await loginAccount(username, password, remember30Days);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      onAuthenticated(res.username);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '操作失败，请重试');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="welcome min-h-screen flex flex-col bg-white dark:bg-[#0E0F12] text-zinc-900 dark:text-zinc-100 transition-colors">
      {/* Top Bar */}
      <div className="flex items-center justify-between px-6 py-5">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
          返回
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          title="切换白日 / 黑夜模式"
          aria-label="切换主题"
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4" strokeWidth={1.75} />
          ) : (
            <Moon className="w-4 h-4" strokeWidth={1.75} />
          )}
        </button>
      </div>

      {/* Centered Auth Card */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 pb-20">
        <div className="w-full max-w-md space-y-6 paper p-6 sm:p-9">
          <div className="text-center space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              {moving ? '从备份文件恢复' : mode === 'login' ? '登录喵讲堂' : '创建学习账号'}
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {moving ? '在原设备的设置里导出加密文件，传到本机后选择文件。请输入导出时的账号和密码，文件只在本浏览器解密。' : desktop
                ? '首次同步请登录后，在首页启用加密题库同步。'
                : mode === 'login'
                  ? '本机直连账号请用原浏览器登录。云同步账号可跨设备登录，复盘和错题保留在本机。'
                  : '两种账号都能直连国内模型，密钥仅加密保存在当前浏览器。'}
            </p>
          </div>

          {/* Mode Tabs */}
          {!moving && <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              账号登录
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {desktop ? '创建桌面账号' : '创建账号'}
            </button>
          </div>}
          {!desktop && <button type="button" disabled={isSubmitting} className="pick w-full border border-current" onClick={()=>{
            setMoving(!moving); setMode('login'); setErrorMsg(null); setFile(null); setShowPassword(false);
            setPassword(''); setConfirmPassword('');
          }}>{moving ? '返回账号登录' : '从备份文件恢复'}</button>}

          <form onSubmit={handleSubmit} className="space-y-4">
            {!desktop && mode === 'register' && (
              <fieldset disabled={isSubmitting} className="space-y-2">
                <legend className="sr-only">账号类型</legend>
                {[
                  {local:true,title:'本机直连账号（推荐 · 大陆免 VPN）',
                    detail:'密码至少 4 位，注册和登录无需联网。可直连 DeepSeek、通义千问和硅基流动，后两者的视觉模型支持拍照批改。可用 .meow 备份换机，或随时在首页升级云同步。'},
                  {local:false,title:'云同步账号（跨设备自动同步）',
                    detail:'密码 12 至 128 位，题库在本机加密后同步。默认云端节点需能访问外网，也可由部署者配置自定义域名。'},
                ].map(({local,title,detail})=>(
                  <label key={title} className={`flex gap-2 p-3 rounded-xl border cursor-pointer text-xs leading-5 ${offlineOnly === local ? 'border-[var(--accent)] bg-[var(--mist)]' : 'border-[var(--line)]'}`}>
                    <input type="radio" name="accountType" className="shrink-0 mt-1 self-start"
                      checked={offlineOnly === local} onChange={()=>{setOfflineOnly(local);setErrorMsg(null);}}/>
                    <span><strong className="block">{title}</strong>{detail}</span>
                  </label>
                ))}
              </fieldset>
            )}
            {moving && <label className="block text-sm">
              选择换机文件（.meow）
              <input type="file" required className="block w-full text-xs my-2 file:rounded-lg file:bg-teal-100 file:px-3 file:py-2 file:mr-2 file:text-teal-900"
                onChange={e=>setFile(e.target.files?.[0] ?? null)}/>
              <span className="text-xs">仅导入自己导出的文件。导入后数据独立保存，不含 API 密钥。</span>
            </label>}
            {errorMsg && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-400">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                账号
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="输入用户名（2~24字符）"
                  required
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                密码
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={moving ? '导出时的登录密码' : mode === 'login' ? '输入账号密码'
                    : desktop ? '输入新设的桌面密码（至少 12 位）'
                    : offlineOnly ? '本机密码（至少 4 位）' : '云同步密码（12 至 128 位）'}
                  required
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? '隐藏密码' : '显示密码'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  确认密码
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="再次输入密码"
                    required
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
                  />
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 select-none cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={remember30Days}
                onChange={(e) => setRemember30Days(e.target.checked)}
                className="w-4 h-4 rounded accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
              />
              <span>在此设备保持登录 30 天</span>
            </label>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 rounded-xl text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting
                ? '处理中…'
                : moving ? '导入并登录' : mode === 'login'
                  ? '登录并开始学习'
                  : '创建账号并进入题库'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
