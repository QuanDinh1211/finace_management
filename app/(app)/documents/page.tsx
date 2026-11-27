'use client';
import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/db/client';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Download, Trash2 } from 'lucide-react';

type Document = { id: string; file_name: string; file_url: string; file_size: number | null; doc_type: string; created_at: string };
const TYPES: Record<string, string> = { receipt: 'Biên lai', invoice: 'Hóa đơn', contract: 'Hợp đồng', statement: 'Sao kê', other: 'Khác' };
const BUCKET = 'finance-documents';
export default function DocumentsPage() {
  const { toast } = useToast();
  const [docs, setDocs] = useState<Document[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [type, setType] = useState('other');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => { const { data, error } = await createClient().from('documents').select('id, file_name, file_url, file_size, doc_type, created_at').is('deleted_at', null).order('created_at', { ascending: false }); if (error) toast({ title: 'Không tải được chứng từ', description: error.message, variant: 'destructive' }); else setDocs(data ?? []); setLoading(false); }, [toast]);
  useEffect(() => { void load(); }, [load]);
  async function upload(event: React.FormEvent) { event.preventDefault(); if (!file) return; if (file.size > 10 * 1024 * 1024) { toast({ title: 'Tệp vượt quá 10 MB', variant: 'destructive' }); return; } setSaving(true); const client = createClient(); const { data: { user } } = await client.auth.getUser(); if (!user) { setSaving(false); return; } const path = `${user.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`; const stored = await client.storage.from(BUCKET).upload(path, file, { upsert: false }); if (stored.error) { setSaving(false); toast({ title: 'Không tải được tệp lên', description: stored.error.message, variant: 'destructive' }); return; } const saved = await client.from('documents').insert({ file_name: file.name, file_url: path, file_size: file.size, mime_type: file.type || null, doc_type: type }); if (saved.error) { await client.storage.from(BUCKET).remove([path]); toast({ title: 'Không lưu được chứng từ', description: saved.error.message, variant: 'destructive' }); } else { setFile(null); const input = document.getElementById('document-file') as HTMLInputElement | null; if (input) input.value = ''; toast({ title: 'Đã lưu chứng từ' }); void load(); } setSaving(false); }
  async function download(doc: Document) { const { data, error } = await createClient().storage.from(BUCKET).createSignedUrl(doc.file_url, 60); if (error || !data) toast({ title: 'Không mở được tệp', description: error?.message, variant: 'destructive' }); else window.open(data.signedUrl, '_blank', 'noopener,noreferrer'); }
  async function remove(doc: Document) { if (!window.confirm(`Xóa chứng từ “${doc.file_name}”?`)) return; const client = createClient(); const { error } = await client.from('documents').update({ deleted_at: new Date().toISOString() }).eq('id', doc.id); if (error) toast({ title: 'Không xóa được chứng từ', description: error.message, variant: 'destructive' }); else { toast({ title: 'Đã xóa chứng từ' }); void load(); } }
  if (loading) return <p className="text-sm text-slate-500">Đang tải chứng từ...</p>;
  return <div className="space-y-6"><div><h1 className="text-2xl font-bold">Chứng từ</h1><p className="text-sm text-slate-500">Lưu biên lai, hóa đơn, hợp đồng và sao kê. Tệp tối đa 10 MB.</p></div><Card><CardContent className="p-5"><form onSubmit={upload} className="flex flex-wrap items-end gap-3"><div className="min-w-60 flex-1"><Label htmlFor="document-file">Tệp chứng từ</Label><Input id="document-file" type="file" required onChange={e => setFile(e.target.files?.[0] ?? null)} /></div><div className="w-40"><Label>Loại</Label><Select value={type} onValueChange={setType}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(TYPES).map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}</SelectContent></Select></div><Button type="submit" disabled={!file || saving}>{saving ? 'Đang tải...' : 'Tải lên'}</Button></form></CardContent></Card><Card><CardContent className="p-0">{docs.length ? <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Tên tệp</TableHead><TableHead>Loại</TableHead><TableHead>Kích thước</TableHead><TableHead className="text-right">Thao tác</TableHead></TableRow></TableHeader><TableBody>{docs.map(doc => <TableRow key={doc.id}><TableCell>{doc.file_name}</TableCell><TableCell>{TYPES[doc.doc_type]}</TableCell><TableCell>{doc.file_size === null ? '—' : `${Math.round(doc.file_size / 1024)} KB`}</TableCell><TableCell className="text-right"><Button variant="ghost" size="icon" title="Mở tệp" onClick={() => void download(doc)}><Download className="h-4 w-4" /></Button><Button variant="ghost" size="icon" title="Xóa" onClick={() => void remove(doc)}><Trash2 className="h-4 w-4" /></Button></TableCell></TableRow>)}</TableBody></Table></div> : <p className="p-10 text-center text-slate-500">Chưa có chứng từ nào.</p>}</CardContent></Card></div>;
}
