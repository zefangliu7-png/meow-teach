import { account, desktop, updateSession } from './gateway';
export interface UserAccount {
  username: string;
  passwordHash: string;
  salt?: string;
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

// Static Pages profiles are local only and never authorize proxy requests.

async function authenticate(action:'register'|'login', username:string,password:string,remember:boolean) {
  try {
    const user = await updateSession(action,{username,password,remember});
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
  remember30Days = true
): Promise<{ ok: true; username: string } | { ok: false; error: string }> {
  if (desktop) return authenticate('register',usernameInput,password,remember30Days);
  const username = usernameInput.trim();
  if (username.length < 2 || username.length > 24) {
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

  const passwordHash = await hashPassword(username, password);
  const next: UserAccount[] = [
    ...accounts,
    { username, passwordHash, createdAt: Date.now() },
  ];
  saveAccounts(next);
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

  const accounts = loadAccounts();
  const normalized = username.toLowerCase();
  const found = accounts.find((a) => a.username.toLowerCase() === normalized);
  if (!found) {
    return { ok: false, error: '此浏览器还没有这个账号。换设备请先点「从其他设备导入」，无需重新注册。' };
  }

  const passwordHash = await profileHash(found, password);
  if (passwordHash !== found.passwordHash) {
    return { ok: false, error: '密码不正确，请重新输入' };
  }

  setCurrentUsername(found.username, remember30Days);
  return { ok: true, username: found.username };
}

export async function logoutAccount() {
  if (desktop) await updateSession('logout');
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
