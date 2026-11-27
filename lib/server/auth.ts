import 'server-only';
import { createHash, randomBytes } from 'crypto';
import { cookies } from 'next/headers';
import { database } from './db';

export type AppUser = { id: string; email: string };
const COOKIE = 'finance_session';
const digest = (token: string) => createHash('sha256').update(token).digest('hex');

export async function currentUser(): Promise<AppUser | null> {
  const token = cookies().get(COOKIE)?.value;
  if (!token) return null;
  const result = await database().query(
    'select u.id, u.email from app_sessions s join app_users u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > now()',
    [digest(token)]
  );
  return result.rows[0] ?? null;
}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  await database().query(
    "insert into app_sessions(user_id, token_hash, expires_at) values ($1, $2, now() + interval '30 days')",
    [userId, digest(token)]
  );
  cookies().set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30 });
}

export async function destroySession(): Promise<void> {
  const token = cookies().get(COOKIE)?.value;
  if (token) await database().query('delete from app_sessions where token_hash = $1', [digest(token)]);
  cookies().delete(COOKIE);
}
