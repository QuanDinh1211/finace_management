import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/server/auth';
import { database } from '@/lib/server/db';

export const runtime = 'nodejs';
const MAX_FILE_SIZE = 4 * 1024 * 1024;

function safeName(userId: string, name: string) {
  if (!name.startsWith(`${userId}/`) || !/^[a-f0-9-]+\/[a-zA-Z0-9._-]+$/.test(name)) throw new Error('Invalid file path');
  return name;
}

export async function GET(request: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const name = safeName(user.id, request.nextUrl.searchParams.get('path') ?? '');
    const result = await database().query('select content from document_files where user_id = $1 and path = $2', [user.id, name]);
    if (!result.rows.length) return NextResponse.json({ error: 'File not found' }, { status: 404 });
    return new NextResponse(result.rows[0].content, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${name.split('/')[1]}"`, 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'File not found' }, { status: 404 }); }
}

export async function POST(request: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const form = await request.formData();
    const file = form.get('file');
    const name = safeName(user.id, String(form.get('path') ?? ''));
    if (!(file instanceof File) || file.size > MAX_FILE_SIZE) return NextResponse.json({ error: 'Tệp không hợp lệ hoặc vượt quá 4 MB' }, { status: 400 });
    await database().query('insert into document_files (user_id, path, content) values ($1, $2, $3)', [user.id, name, Buffer.from(await file.arrayBuffer())]);
    return NextResponse.json({ data: { path: name } });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'Upload failed' }, { status: 400 }); }
}

export async function DELETE(request: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const body = await request.json();
    if (!Array.isArray(body.paths)) throw new Error('Invalid paths');
    const paths = body.paths.map((name: unknown) => safeName(user.id, String(name)));
    await database().query('delete from document_files where user_id = $1 and path = any($2::text[])', [user.id, paths]);
    return NextResponse.json({ data: true });
  } catch { return NextResponse.json({ error: 'Delete failed' }, { status: 400 }); }
}
