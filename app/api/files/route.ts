import { NextRequest, NextResponse } from 'next/server';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import path from 'path';
import { currentUser } from '@/lib/server/auth';

export const runtime = 'nodejs';
const ROOT = path.join(process.cwd(), 'data', 'uploads');
function safePath(userId: string, name: string) {
  if (!name.startsWith(`${userId}/`) || !/^[a-f0-9-]+\/[a-zA-Z0-9._-]+$/.test(name)) throw new Error('Invalid file path');
  return path.join(ROOT, name);
}

export async function GET(request: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const filePath = safePath(user.id, request.nextUrl.searchParams.get('path') ?? '');
    const bytes = await readFile(filePath);
    return new NextResponse(bytes, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${path.basename(filePath)}"`, 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'File not found' }, { status: 404 }); }
}

export async function POST(request: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const form = await request.formData();
    const file = form.get('file');
    const name = String(form.get('path') ?? '');
    if (!(file instanceof File) || file.size > 10 * 1024 * 1024) return NextResponse.json({ error: 'Tệp không hợp lệ hoặc vượt quá 10 MB' }, { status: 400 });
    const filePath = safePath(user.id, name);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, Buffer.from(await file.arrayBuffer()), { flag: 'wx' });
    return NextResponse.json({ data: { path: name } });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'Upload failed' }, { status: 400 }); }
}

export async function DELETE(request: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const body = await request.json();
    for (const name of body.paths ?? []) await rm(safePath(user.id, String(name)), { force: true });
    return NextResponse.json({ data: true });
  } catch { return NextResponse.json({ error: 'Delete failed' }, { status: 400 }); }
}
