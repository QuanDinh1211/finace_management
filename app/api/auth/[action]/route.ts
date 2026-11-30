import { NextRequest, NextResponse } from 'next/server';
import { compare, hash } from 'bcryptjs';
import { randomUUID } from 'crypto';
import { createSession, currentUser, destroySession } from '@/lib/server/auth';
import { database, withUser } from '@/lib/server/db';

export const runtime = 'nodejs';

export async function GET(_request: NextRequest, { params }: { params: { action: string } }) {
  if (params.action !== 'session') return NextResponse.json({ error: 'Not found' }, { status: 404 });
  try { const user = await currentUser(); return NextResponse.json({ user }); }
  catch { return NextResponse.json({ error: 'Database unavailable' }, { status: 503 }); }
}

export async function POST(request: NextRequest, { params }: { params: { action: string } }) {
  try {
    if (params.action === 'logout') { await destroySession(); return NextResponse.json({ ok: true }); }
    if (params.action !== 'login' && params.action !== 'signup') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const body = await request.json();
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 6) return NextResponse.json({ error: 'Email hoặc mật khẩu không hợp lệ.' }, { status: 400 });
    if (params.action === 'signup') {
      const id = randomUUID();
      const passwordHash = await hash(password, 12);
      await withUser(id, async client => {
        await client.query('insert into app_users(id, email, password_hash) values ($1,$2,$3)', [id, email, passwordHash]);
        await client.query('insert into user_settings(id, display_name) values ($1,$2)', [id, email.split('@')[0]]);
        // Business chart of accounts is created after the company profile is saved.
      });
      await createSession(id);
      return NextResponse.json({ user: { id, email } });
    }
    const found = await database().query('select id, email, password_hash from app_users where email = $1', [email]);
    const user = found.rows[0];
    if (!user || !await compare(password, user.password_hash)) return NextResponse.json({ error: 'Email hoặc mật khẩu không đúng.' }, { status: 401 });
    await createSession(user.id);
    return NextResponse.json({ user: { id: user.id, email: user.email } });
  } catch (error) {
    const code = (error as { code?: string }).code;
    return NextResponse.json({ error: code === '23505' ? 'Email này đã được đăng ký.' : 'Không thể kết nối cơ sở dữ liệu.' }, { status: code === '23505' ? 409 : 503 });
  }
}
