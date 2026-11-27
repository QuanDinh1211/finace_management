'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/db/client';
import { formatDateVN, formatMoneyInput, formatVND } from '@/lib/format';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Plus, Pencil, History, Trash2 } from 'lucide-react';

type AssetType = 'real_estate' | 'vehicle_car' | 'vehicle_bike' | 'gold' | 'stock' | 'deposit' | 'other';
type Method = 'manual' | 'market' | 'depreciation' | 'gold_rate' | 'stock_rate';
type Condition = 'new' | 'good' | 'fair' | 'poor';
type Asset = { id: string; name: string; asset_type: AssetType; purchase_date: string; purchase_value: number; current_value: number; valuation_method: Method; asset_condition: Condition; note: string | null };
type Valuation = { id: string; valuation_date: string; value: number; method: Method; note: string | null };
type Form = { id?: string; name: string; asset_type: AssetType; purchase_date: string; purchase_value: string; current_value: string; asset_condition: Condition; note: string };

const TYPES: Record<AssetType, string> = { real_estate: 'Bất động sản', vehicle_car: 'Ô tô', vehicle_bike: 'Xe máy', gold: 'Vàng', stock: 'Cổ phiếu', deposit: 'Tiền gửi', other: 'Khác' };
const METHODS: Record<Method, string> = { manual: 'Nhập thủ công', market: 'Giá thị trường', depreciation: 'Khấu hao', gold_rate: 'Giá vàng', stock_rate: 'Giá cổ phiếu' };
const CONDITIONS: Record<Condition, string> = { new: 'Mới', good: 'Tốt', fair: 'Trung bình', poor: 'Kém' };
const today = () => new Date().toLocaleDateString('en-CA');
const emptyForm = (): Form => ({ name: '', asset_type: 'other', purchase_date: today(), purchase_value: '', current_value: '', asset_condition: 'good', note: '' });
const amount = (value: string) => Number(value.replace(/[^\d]/g, ''));

export default function AssetsPage() {
  const { toast } = useToast();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form>(emptyForm);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<Asset | null>(null);
  const [history, setHistory] = useState<Valuation[]>([]);
  const [valuation, setValuation] = useState({ date: today(), value: '', method: 'manual' as Method, note: '' });

  const load = useCallback(async () => {
    const { data, error } = await createClient().from('assets').select('*').is('deleted_at', null).order('created_at', { ascending: false });
    if (error) toast({ title: 'Không tải được tài sản', description: error.message, variant: 'destructive' });
    else setAssets(data ?? []);
    setLoading(false);
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  const totals = useMemo(() => assets.reduce((sum, a) => ({ purchase: sum.purchase + Number(a.purchase_value), current: sum.current + Number(a.current_value) }), { purchase: 0, current: 0 }), [assets]);

  function edit(asset: Asset) {
    setForm({ id: asset.id, name: asset.name, asset_type: asset.asset_type, purchase_date: asset.purchase_date, purchase_value: formatMoneyInput(String(asset.purchase_value)), current_value: formatMoneyInput(String(asset.current_value)), asset_condition: asset.asset_condition, note: asset.note ?? '' });
    setFormOpen(true);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const purchase = amount(form.purchase_value);
    const current = amount(form.current_value);
    if (!form.name.trim() || !form.purchase_date || !form.purchase_value.trim() || !form.current_value.trim() || !Number.isFinite(purchase) || !Number.isFinite(current) || purchase < 0 || current < 0) {
      toast({ title: 'Dữ liệu không hợp lệ', variant: 'destructive' }); return;
    }
    setSaving(true);
    const client = createClient();
    const payload = { name: form.name.trim(), asset_type: form.asset_type, purchase_date: form.purchase_date, purchase_value: purchase, current_value: current, asset_condition: form.asset_condition, note: form.note.trim() || null };
    const result = form.id ? await client.from('assets').update(payload).eq('id', form.id) : await client.from('assets').insert(payload);
    setSaving(false);
    if (result.error) { toast({ title: 'Không lưu được tài sản', description: result.error.message, variant: 'destructive' }); return; }
    setFormOpen(false); toast({ title: form.id ? 'Đã cập nhật tài sản' : 'Đã thêm tài sản' }); void load();
  }

  async function openHistory(asset: Asset) {
    setSelected(asset);
    setHistory([]);
    setValuation({ date: today(), value: formatMoneyInput(String(asset.current_value)), method: 'manual', note: '' });
    const { data, error } = await createClient().from('asset_valuations').select('id, valuation_date, value, method, note').eq('asset_id', asset.id).order('valuation_date', { ascending: false });
    if (error) toast({ title: 'Không tải được lịch sử', description: error.message, variant: 'destructive' });
    else setHistory(data ?? []);
  }

  async function addValuation(event: React.FormEvent) {
    event.preventDefault();
    if (!selected) return;
    const value = amount(valuation.value);
    if (!valuation.value.trim() || !Number.isFinite(value) || value < 0 || !valuation.date) { toast({ title: 'Giá trị không hợp lệ', variant: 'destructive' }); return; }
    if (history.length && valuation.date < history[0].valuation_date) { toast({ title: 'Ngày định giá phải bằng hoặc sau lần gần nhất', variant: 'destructive' }); return; }
    setSaving(true);
    const client = createClient();
    const insert = await client.from('asset_valuations').insert({ asset_id: selected.id, valuation_date: valuation.date, value, method: valuation.method, note: valuation.note.trim() || null }).select('id').single();
    if (insert.error) { setSaving(false); toast({ title: 'Không lưu được định giá', description: insert.error.message, variant: 'destructive' }); return; }
    const update = await client.from('assets').update({ current_value: value, valuation_method: valuation.method }).eq('id', selected.id);
    setSaving(false);
    if (update.error) { await client.from('asset_valuations').delete().eq('id', insert.data.id); toast({ title: 'Không cập nhật được giá hiện tại', description: update.error.message, variant: 'destructive' }); return; }
    toast({ title: 'Đã cập nhật giá trị tài sản' }); setSelected(null); void load();
  }

  async function remove(asset: Asset) {
    if (!window.confirm(`Xóa tài sản “${asset.name}”?`)) return;
    const { error } = await createClient().from('assets').update({ deleted_at: new Date().toISOString() }).eq('id', asset.id);
    if (error) toast({ title: 'Không xóa được tài sản', description: error.message, variant: 'destructive' });
    else { toast({ title: 'Đã xóa tài sản' }); void load(); }
  }

  if (loading) return <p className="text-sm text-slate-500">Đang tải tài sản...</p>;
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">Tài sản</h1><p className="text-sm text-slate-500">{assets.length} tài sản · Giá trị hiện tại {formatVND(totals.current)}</p></div><Button onClick={() => { setForm(emptyForm()); setFormOpen(true); }}><Plus className="mr-2 h-4 w-4" />Thêm tài sản</Button></div>
    <div className="grid gap-4 sm:grid-cols-3">{[['Giá mua', totals.purchase], ['Giá trị hiện tại', totals.current], ['Chênh lệch', totals.current - totals.purchase]].map(([label, value]) => <Card key={label}><CardContent className="p-5"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-xl font-semibold">{formatVND(value as number)}</p></CardContent></Card>)}</div>
    <Card><CardContent className="p-0">{assets.length === 0 ? <p className="p-10 text-center text-slate-500">Chưa có tài sản. Thêm tài sản đầu tiên để theo dõi giá trị.</p> : <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Tài sản</TableHead><TableHead>Loại</TableHead><TableHead>Ngày mua</TableHead><TableHead className="text-right">Giá mua</TableHead><TableHead className="text-right">Hiện tại</TableHead><TableHead className="text-right">Thao tác</TableHead></TableRow></TableHeader><TableBody>{assets.map(a => <TableRow key={a.id}><TableCell className="font-medium">{a.name}</TableCell><TableCell>{TYPES[a.asset_type]}</TableCell><TableCell>{formatDateVN(a.purchase_date)}</TableCell><TableCell className="text-right">{formatVND(a.purchase_value)}</TableCell><TableCell className="text-right font-semibold">{formatVND(a.current_value)}</TableCell><TableCell className="text-right"><Button variant="ghost" size="icon" title="Lịch sử định giá" onClick={() => void openHistory(a)}><History className="h-4 w-4" /></Button><Button variant="ghost" size="icon" title="Sửa" onClick={() => edit(a)}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" title="Xóa" onClick={() => void remove(a)}><Trash2 className="h-4 w-4" /></Button></TableCell></TableRow>)}</TableBody></Table></div>}</CardContent></Card>
    <Dialog open={formOpen} onOpenChange={setFormOpen}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{form.id ? 'Sửa tài sản' : 'Thêm tài sản'}</DialogTitle></DialogHeader><form onSubmit={save} className="space-y-4"><div><Label htmlFor="asset-name">Tên tài sản</Label><Input id="asset-name" required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div><div><Label>Loại</Label><Select value={form.asset_type} onValueChange={v => setForm({ ...form, asset_type: v as AssetType })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(TYPES).map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}</SelectContent></Select></div><div className="grid grid-cols-2 gap-3"><div><Label htmlFor="asset-date">Ngày mua</Label><Input id="asset-date" type="date" required value={form.purchase_date} onChange={e => setForm({ ...form, purchase_date: e.target.value })} /></div><div><Label>Tình trạng</Label><Select value={form.asset_condition} onValueChange={v => setForm({ ...form, asset_condition: v as Condition })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(CONDITIONS).map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}</SelectContent></Select></div></div><div className="grid grid-cols-2 gap-3"><div><Label htmlFor="asset-purchase">Giá mua (VND)</Label><Input id="asset-purchase" inputMode="numeric" required value={form.purchase_value} onChange={e => setForm({ ...form, purchase_value: formatMoneyInput(e.target.value) })} /></div><div><Label htmlFor="asset-current">Giá trị hiện tại (VND)</Label><Input id="asset-current" inputMode="numeric" required value={form.current_value} onChange={e => setForm({ ...form, current_value: formatMoneyInput(e.target.value) })} /></div></div><div><Label htmlFor="asset-note">Ghi chú</Label><Textarea id="asset-note" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></div><Button type="submit" disabled={saving}>{saving ? 'Đang lưu...' : 'Lưu tài sản'}</Button></form></DialogContent></Dialog>
    <Dialog open={!!selected} onOpenChange={open => { if (!open) setSelected(null); }}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Định giá · {selected?.name}</DialogTitle></DialogHeader><form onSubmit={addValuation} className="space-y-3"><div className="grid grid-cols-2 gap-3"><div><Label htmlFor="valuation-date">Ngày định giá</Label><Input id="valuation-date" type="date" required value={valuation.date} onChange={e => setValuation({ ...valuation, date: e.target.value })} /></div><div><Label htmlFor="valuation-value">Giá trị (VND)</Label><Input id="valuation-value" inputMode="numeric" required value={valuation.value} onChange={e => setValuation({ ...valuation, value: formatMoneyInput(e.target.value) })} /></div></div><div><Label>Phương pháp</Label><Select value={valuation.method} onValueChange={v => setValuation({ ...valuation, method: v as Method })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(METHODS).map(([v, label]) => <SelectItem key={v} value={v}>{label}</SelectItem>)}</SelectContent></Select></div><div><Label htmlFor="valuation-note">Ghi chú</Label><Input id="valuation-note" value={valuation.note} onChange={e => setValuation({ ...valuation, note: e.target.value })} /></div><Button type="submit" disabled={saving}>{saving ? 'Đang lưu...' : 'Lưu định giá'}</Button></form><div className="space-y-2 border-t pt-4"><h3 className="font-medium">Lịch sử định giá</h3>{history.length ? history.map(h => <div key={h.id} className="flex justify-between gap-2 text-sm"><span>{formatDateVN(h.valuation_date)} · {METHODS[h.method]}</span><strong>{formatVND(h.value)}</strong></div>) : <p className="text-sm text-slate-500">Chưa có lịch sử định giá.</p>}</div></DialogContent></Dialog>
  </div>;
}
