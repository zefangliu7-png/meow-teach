import { CloudAuthError, connect, forgetSync, registerCloudSync, unlockDesktop } from './deckSync';
import { account, desktop, updateSession } from './gateway';
export interface UserAccount {
  username: string;
  passwordHash: string;
  salt?: string;
  cloud?: boolean;
  createdAt: number;
}

export interface AuthSession {
  username: string;
  expiresAt: number;
  remember30Days: boolean;
}

export const ACCOUNTS_KEY = 'meowteach_accounts_v1';
const LEGACY_CURRENT_USER_KEY = 'meowteach_current_user_v1';
const SESSION_KEY = 'meowteach_session_v1';
export const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

async function authenticate(action:'register'|'login', username:string,password:string,remember:boolean) {
  try {
    const user = await updateSession(action,{username,password,remember});
    if (user?.synced) {
      await unlockDesktop(user.username,password,remember);
    }
    return {ok:true as const, username:user!.username};
  } catch (error) {
    return {ok:false as const,error:error instanceof Error ? error.message : '登录失败'};
  }
}

/**
 * Deterministic password hashing (SHA-256 via Web Crypto when available,
 * with a clean deterministic fallback for non-HTTPS test environments).
 */
export async function hashPassword(username: string, password: string): Promise<string> {
  const salted = `meowteach:${username.trim().toLowerCase()}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(salted);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback FNV-1a 64-bit style hex hash for environments without subtle crypto
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < salted.length; i++) {
    const c = salted.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function loadAccounts(): UserAccount[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    const saved: UserAccount[] = raw ? (JSON.parse(raw) as UserAccount[]) : [];
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function saveAccounts(accounts: UserAccount[]): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

export async function saveCloudProfile(username: string, password: string) {
  const salt = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const passwordHash = await profileHash({username,salt},password);
  const accounts = loadAccounts();
  const found = accounts.find(a => a.username.toLowerCase() === username.toLowerCase());
  const profile = {
    username: found?.username ?? username, salt, passwordHash, cloud: true,
    createdAt: found?.createdAt ?? Date.now(),
  };
  saveAccounts([...accounts.filter(a => a !== found), profile]);
}

function parseSession(raw: string | null): AuthSession | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (
      typeof parsed.username === 'string' &&
      parsed.username.trim() &&
      typeof parsed.expiresAt === 'number'
    ) {
      return {
        username: parsed.username.trim(),
        expiresAt: parsed.expiresAt,
        remember30Days: Boolean(parsed.remember30Days),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function getCurrentUsername(): string | null {
  if (desktop) return account()?.username ?? null;
  const now = Date.now();

  // 1. Check active tab/window sessionStorage first
  if (typeof sessionStorage !== 'undefined') {
    const tabSession = parseSession(sessionStorage.getItem(SESSION_KEY));
    if (tabSession && tabSession.expiresAt > now) {
      return tabSession.username;
    }
  }

  // 2. Check persistent 30-day localStorage session
  if (typeof localStorage !== 'undefined') {
    const persisted = parseSession(localStorage.getItem(SESSION_KEY));
    if (persisted) {
      if (persisted.expiresAt > now) {
        return persisted.username;
      }
      // Expired — clean up
      localStorage.removeItem(SESSION_KEY);
    }

    // Legacy fallback migration (treat as 30-day session if present)
    const legacy = localStorage.getItem(LEGACY_CURRENT_USER_KEY)?.trim();
    if (legacy) {
      setCurrentUsername(legacy, true);
      localStorage.removeItem(LEGACY_CURRENT_USER_KEY);
      return legacy;
    }
  }

  return null;
}

export function setCurrentUsername(username: string | null, remember30Days = true): void {
  if (!username) {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(SESSION_KEY);
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(LEGACY_CURRENT_USER_KEY);
    }
    return;
  }

  const session: AuthSession = {
    username: username.trim(),
    expiresAt: Date.now() + (remember30Days ? THIRTY_DAYS_MS : 12 * 60 * 60 * 1000),
    remember30Days,
  };
  const serialized = JSON.stringify(session);

  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.setItem(SESSION_KEY, serialized);
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(LEGACY_CURRENT_USER_KEY);
    if (remember30Days) {
      localStorage.setItem(SESSION_KEY, serialized);
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  }
}

export async function registerAccount(
  usernameInput: string,
  password: string,
  remember30Days = true,
  options?: { cloud?: boolean }
): Promise<{ ok: true; username: string } | { ok: false; error: string }> {
  if (desktop) return authenticate('register',usernameInput,password,remember30Days);
  const username = usernameInput.trim();
  if (options?.cloud) {
    if (!/^[\p{L}\p{N}_.@ -]{2,24}$/u.test(username)) {
      return { ok: false, error: '账号需为 2 至 24 个字符，可使用字母、汉字、数字、空格和 _ . @ -' };
    }
    if (password.length < 12 || password.length > 128) {
      return { ok: false, error: '云同步密码需为 12 至 128 位。' };
    }
  } else if (username.length < 2 || username.length > 24) {
    return { ok: false, error: '账号长度需在 2~24 个字符之间' };
  }
  if (password.length < 4) {
    return { ok: false, error: '密码长度至少需要 4 位' };
  }

  const accounts = loadAccounts();
  const normalized = username.toLowerCase();
  if (accounts.some((a) => a.username.toLowerCase() === normalized)) {
    return { ok: false, error: '该账号已存在，请直接登录或更换用户名' };
  }

  if (options?.cloud) {
    try {
      await registerCloudSync(username,password,remember30Days);
    } catch (err) {
      return {ok:false,error:err instanceof Error ? err.message : '云端注册失败，请稍后再试。'};
    }
    await saveCloudProfile(username,password);
  } else {
    const passwordHash = await hashPassword(username, password);
    saveAccounts([...accounts, { username, passwordHash, createdAt: Date.now() }]);
  }
  setCurrentUsername(username, remember30Days);
  return { ok: true, username };
}

export async function loginAccount(
  usernameInput: string,
  password: string,
  remember30Days = true
): Promise<{ ok: true; username: string } | { ok: false; error: string }> {
  if (desktop) return authenticate('login',usernameInput,password,remember30Days);
  const username = usernameInput.trim();
  if (!username || !password) {
    return { ok: false, error: '请输入账号和密码' };
  }

  const normalized = username.toLowerCase();
  const found = loadAccounts().find((a) => a.username.toLowerCase() === normalized);
  const missing = '未找到该账号或密码有误。如尚未注册，请切换到「创建账号」注册云同步账号。';
  // Protect an existing offline collection before connect merges it with cloud data.
  const offlineProfile = found && !found.cloud ? found : undefined;
  if (offlineProfile && await profileHash(offlineProfile,password) !== offlineProfile.passwordHash) {
    return {ok:false,error:'本浏览器已有同名离线账号，请使用该账号密码登录，或换一个浏览器登录云端。'};
  }
  if (password.length >= 12 && password.length <= 128) {
    const name = found?.username ?? username;
    try {
      await connect(name,password,remember30Days);
    } catch (err) {
      if (!offlineProfile) {
        if (!found && err instanceof CloudAuthError) return {ok:false,error:missing};
        return {ok:false,error:err instanceof Error ? err.message : '云端登录失败，请稍后再试'};
      }
      setCurrentUsername(name,remember30Days);
      return {ok:true,username:name};
    }
    await saveCloudProfile(name,password);
    setCurrentUsername(name,remember30Days);
    return {ok:true,username:name};
  }
  if (!offlineProfile) return {ok:false,error:missing};

  setCurrentUsername(offlineProfile.username, remember30Days);
  return { ok: true, username: offlineProfile.username };
}

export async function logoutAccount() {
  const name = getCurrentUsername();
  if (desktop) await updateSession('logout');
  if (name) await forgetSync(name);
  setCurrentUsername(null);
}

export async function profileHash(profile: Pick<UserAccount,'username'|'salt'>, password: string) {
  if (!profile.salt) return hashPassword(profile.username,password);
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name:'PBKDF2', salt:encoder.encode(profile.salt), iterations:600000, hash:'SHA-256',
  },key,256);
  return btoa(String.fromCharCode(...new Uint8Array(bits)));
}
