'use client';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/db/client';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
export default function SettingsPage() {
  const { toast } = useToast();
  const [id, setId] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [theme, setTheme] = useState('system');
  const [saving, setSaving] = useState(false);
  useEffect(() => { const client = createClient(); void client.auth.getUser().then(async ({ data: { user }, error }) => { if (error || !user) return; setId(user.id); setEmail(user.email ?? ''); const { data } = await client.from('user_settings').select('display_name, theme').eq('id', user.id).maybeSingle(); if (data) { setDisplayName(data.display_name ?? ''); setTheme(data.theme); } }); }, []);
  async function save(event: React.FormEvent) { event.preventDefault(); if (!id) return; setSaving(true); const { error } = await createClient().from('user_settings').update({ display_name: displayName.trim() || null, theme }).eq('id', id); setSaving(false); toast(error ? { title: 'Không lưu được cài đặt', description: error.message, variant: 'destructive' } : { title: 'Đã lưu cài đặt' }); }
  return <div className="space-y-6"><h1 className="text-2xl font-bold">Cài đặt</h1><Card className="max-w-xl"><CardHeader><CardTitle>Hồ sơ</CardTitle></CardHeader><CardContent><form onSubmit={save} className="space-y-4"><div><Label>Email</Label><Input value={email} disabled /></div><div><Label htmlFor="display-name">Tên hiển thị</Label><Input id="display-name" value={displayName} onChange={e => setDisplayName(e.target.value)} /></div><div><Label>Giao diện ưu tiên</Label><Select value={theme} onValueChange={setTheme}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="system">Theo hệ thống</SelectItem><SelectItem value="light">Sáng</SelectItem><SelectItem value="dark">Tối</SelectItem></SelectContent></Select></div><p className="text-sm text-slate-500">Đơn vị tiền tệ mặc định: VND · Múi giờ: Asia/Ho_Chi_Minh</p><Button type="submit" disabled={!id || saving}>{saving ? 'Đang lưu...' : 'Lưu cài đặt'}</Button></form></CardContent></Card></div>;
}
