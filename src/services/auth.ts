export interface UserAccount {
  username: string;
  passwordHash: string;
  createdAt: number;
}

const ACCOUNTS_KEY = 'meowteach_accounts_v1';
const CURRENT_USER_KEY = 'meowteach_current_user_v1';

/**
 * Default pre-provisioned account (stores only one-way salted SHA-256 hash, never plaintext).
 */
const DEFAULT_ACCOUNTS: UserAccount[] = [
  {
    username: 'MargarineL',
    passwordHash: '19c9ec5c03d6b2750a286af633fc5debb42956b3127bb3363a030ac469b5e50c',
    createdAt: 1765466400000,
  },
];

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
  if (typeof localStorage === 'undefined') return [...DEFAULT_ACCOUNTS];
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    const saved: UserAccount[] = raw ? (JSON.parse(raw) as UserAccount[]) : [];
    const list = Array.isArray(saved) ? saved : [];
    const existingNames = new Set(list.map((a) => a.username.toLowerCase()));
    const missingDefaults = DEFAULT_ACCOUNTS.filter(
      (d) => !existingNames.has(d.username.toLowerCase())
    );
    return [...missingDefaults, ...list];
  } catch {
    return [...DEFAULT_ACCOUNTS];
  }
}

function saveAccounts(accounts: UserAccount[]): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

export function getCurrentUsername(): string | null {
  if (typeof localStorage === 'undefined') return null;
  const u = localStorage.getItem(CURRENT_USER_KEY)?.trim();
  return u || null;
}

export function setCurrentUsername(username: string | null): void {
  if (typeof localStorage === 'undefined') return;
  if (username) {
    localStorage.setItem(CURRENT_USER_KEY, username);
  } else {
    localStorage.removeItem(CURRENT_USER_KEY);
  }
}

export async function registerAccount(
  usernameInput: string,
  password: string
): Promise<{ ok: true; username: string } | { ok: false; error: string }> {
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
  setCurrentUsername(username);
  return { ok: true, username };
}

export async function loginAccount(
  usernameInput: string,
  password: string
): Promise<{ ok: true; username: string } | { ok: false; error: string }> {
  const username = usernameInput.trim();
  if (!username || !password) {
    return { ok: false, error: '请输入账号和密码' };
  }

  const accounts = loadAccounts();
  const normalized = username.toLowerCase();
  const found = accounts.find((a) => a.username.toLowerCase() === normalized);
  if (!found) {
    return { ok: false, error: '账号不存在，请先注册新账号' };
  }

  const passwordHash = await hashPassword(found.username, password);
  if (passwordHash !== found.passwordHash) {
    return { ok: false, error: '密码不正确，请重新输入' };
  }

  setCurrentUsername(found.username);
  return { ok: true, username: found.username };
}

export function logoutAccount(): void {
  setCurrentUsername(null);
}
