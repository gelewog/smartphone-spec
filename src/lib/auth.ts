import 'server-only';
import { cookies } from 'next/headers';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';

const COOKIE = 'smartspec_admin';
const SESSION_TTL = 60 * 60 * 8; // 8 jam

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function adminPassword(): string | null {
  const pwd = process.env.ADMIN_PASSWORD;
  return pwd && pwd.length > 0 ? pwd : null;
}

/**
 * Kunci HMAC untuk menandatangani token sesi. Diturunkan dari password admin
 * plus (bila ada) SESSION_SECRET, sehingga token tidak bisa dipalsukan tanpa
 * mengetahui password.
 */
function sessionKey(): string | null {
  const pwd = adminPassword();
  if (!pwd) return null;
  return hash(`smartspec:session:${process.env.SESSION_SECRET ?? ''}:${pwd}`);
}

function sign(payload: string, key: string): string {
  return createHmac('sha256', key).update(payload).digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export async function verifyAdminPassword(password: string): Promise<boolean> {
  const pwd = adminPassword();
  if (!pwd) return false;
  return safeEqual(hash(password), hash(pwd));
}

/**
 * Token sesi berformat `<exp>.<nonce>.<sig>`:
 * - `exp`   — waktu kedaluwarsa (epoch detik), divalidasi di server
 * - `nonce` — nilai acak per sesi, sehingga setiap login menghasilkan token
 *             berbeda dan tidak bisa diputar ulang lintas sesi
 * - `sig`   — HMAC-SHA256 atas `exp.nonce`
 */
export async function createSession(): Promise<void> {
  const key = sessionKey();
  if (!key) throw new Error('ADMIN_PASSWORD belum diset.');
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL;
  const nonce = randomBytes(16).toString('hex');
  const payload = `${exp}.${nonce}`;
  const token = `${payload}.${sign(payload, key)}`;

  const store = await cookies();
  store.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_TTL,
    path: '/',
  });
}

export async function isAuthenticated(): Promise<boolean> {
  const key = sessionKey();
  if (!key) return false;

  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (!token) return false;

  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expRaw, nonce, sig] = parts;

  const exp = Number(expRaw);
  if (!Number.isInteger(exp) || exp <= 0) return false;
  // Kedaluwarsa ditegakkan di server, bukan hanya lewat maxAge di browser.
  if (exp <= Math.floor(Date.now() / 1000)) return false;
  if (!nonce) return false;

  return safeEqual(sig, sign(`${expRaw}.${nonce}`, key));
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE);
}
