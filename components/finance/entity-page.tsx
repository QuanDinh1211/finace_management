'use client';

import { useCallback, useEffect, useState } from 'react';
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
import { Pencil, Plus, Trash2 } from 'lucide-react';

export type Field = { key: string; label: string; kind?: 'text' | 'money' | 'number' | 'date' | 'select' | 'textarea'; required?: boolean; options?: Record<string, string>; default?: string; min?: number };
export type ChildConfig = { title: string; table: string; parentKey: string; fields: Field[]; columns: string[]; categoryOptions?: boolean; validate?: (values: Record<string, string>) => string | null };
export type EntityConfig = { title: string; table: string; fields: Field[]; columns: string[]; description?: string; validate?: (values: Record<string, string>) => string | null; child?: ChildConfig; renderAction?: (row: Record<string, string | number | null> & { id: string }) => React.ReactNode };
type Row = Record<string, string | number | null> & { id: string };

const today = () => new Date().toLocaleDateString('en-CA');
const initial = (fields: Field[]) => Object.fromEntries(fields.map(f => [f.key, f.default === '$today' ? today() : f.default ?? '']));

export default function EntityPage({ config }: { config: EntityConfig }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [id, setId] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>(() => initial(config.fields));
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<Row | null>(null);
  const [children, setChildren] = useState<Row[]>([]);
  const [childValues, setChildValues] = useState<Record<string, string>>({});
  const [categoryOptions, setCategoryOptions] = useState<Record<string, string>>({});
  const [budgetSpending, setBudgetSpending] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    const { data, error } = await createClient().from(config.table).select('*').is('deleted_at', null).order('created_at', { ascending: false });
    if (error) toast({ title: `Không tải được ${config.title.toLowerCase()}`, description: error.message, variant: 'destructive' });
    else setRows((data ?? []) as Row[]);
    if (config.table === 'budgets') {
      try {
        const response = await fetch('/api/budgets/summary');
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? 'Không tải được chi tiêu');
        setBudgetSpending(Object.fromEntries(result.data.map((item: { budget_id: string; category_id: string | null; spent: number }) => [`${item.budget_id}:${item.category_id ?? ''}`, Number(item.spent)])));
      } catch (cause) { toast({ title: 'Không tải được chi tiêu ngân sách', description: cause instanceof Error ? cause.message : '', variant: 'destructive' }); }
    }
    setLoading(false);
  }, [config.table, config.title, toast]);
  useEffect(() => { void load(); }, [load]);

  function edit(row: Row) {
    setId(row.id);
    setValues(Object.fromEntries(config.fields.map(f => [f.key, f.kind === 'money' ? formatMoneyInput(String(row[f.key] ?? '')) : String(row[f.key] ?? '')])));
    setOpen(true);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const issue = config.validate?.(values);
    if (issue) { toast({ title: issue, variant: 'destructive' }); return; }
    const payload: Record<string, string | number | null> = {};
    for (const field of config.fields) {
      const raw = values[field.key]?.trim() ?? '';
      if (field.required && !raw) { toast({ title: `Cần nhập ${field.label.toLowerCase()}`, variant: 'destructive' }); return; }
      if (field.kind === 'money' || field.kind === 'number') {
        const num = Number(field.kind === 'money' ? raw.replace(/\D/g, '') : raw.replace(/,/g, ''));
        if (raw && (!Number.isFinite(num) || (field.min !== undefined && num < field.min))) { toast({ title: `${field.label} không hợp lệ`, variant: 'destructive' }); return; }
        payload[field.key] = raw ? num : null;
      } else payload[field.key] = raw || null;
    }
    setSaving(true);
    const table = createClient().from(config.table);
    const { error } = id ? await table.update(payload).eq('id', id) : await table.insert(payload);
    setSaving(false);
    if (error) { toast({ title: 'Không lưu được dữ liệu', description: error.message, variant: 'destructive' }); return; }
    setOpen(false); toast({ title: 'Đã lưu' }); void load();
  }

  async function remove(row: Row) {
    if (!window.confirm(`Xóa “${row.name ?? row.file_name}”?`)) return;
    const { error } = await createClient().from(config.table).update({ deleted_at: new Date().toISOString() }).eq('id', row.id);
    if (error) toast({ title: 'Không xóa được dữ liệu', description: error.message, variant: 'destructive' });
    else { toast({ title: 'Đã xóa' }); void load(); }
  }

  async function openChildren(row: Row) {
    if (!config.child) return;
    setSelected(row);
    setChildValues(initial(config.child.fields));
    const client = createClient();
    const [records, categories] = await Promise.all([
      client.from(config.child.table).select('*').eq(config.child.parentKey, row.id).order('created_at', { ascending: false }),
      config.child.categoryOptions ? client.from('transaction_categories').select('id, name').eq('direction', 'expense').is('deleted_at', null) : Promise.resolve({ data: null, error: null }),
    ]);
    if (records.error) toast({ title: 'Không tải được chi tiết', description: records.error.message, variant: 'destructive' });
    else setChildren((records.data ?? []) as Row[]);
    if (categories.error) toast({ title: 'Không tải được danh mục', description: categories.error.message, variant: 'destructive' });
    else setCategoryOptions(Object.fromEntries((categories.data ?? []).map((x: { id: string; name: string }) => [x.id, x.name])));
  }

  async function saveChild(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || !config.child) return;
    const issue = config.child.validate?.(childValues);
    if (issue) { toast({ title: issue, variant: 'destructive' }); return; }
    const payload: Record<string, string | number | null> = { [config.child.parentKey]: selected.id };
    for (const field of config.child.fields) {
      const raw = childValues[field.key]?.trim() ?? '';
      if (field.required && !raw) { toast({ title: `Cần nhập ${field.label.toLowerCase()}`, variant: 'destructive' }); return; }
      if (field.kind === 'money' || field.kind === 'number') {
        const num = Number(field.kind === 'money' ? raw.replace(/\D/g, '') : raw.replace(/,/g, ''));
        if (raw && (!Number.isFinite(num) || (field.min !== undefined && num < field.min))) { toast({ title: `${field.label} không hợp lệ`, variant: 'destructive' }); return; }
        payload[field.key] = raw ? num : null;
      } else payload[field.key] = raw || null;
    }
    setSaving(true);
    const { error } = await createClient().from(config.child.table).insert(payload);
    setSaving(false);
    if (error) toast({ title: 'Không lưu được chi tiết', description: error.message, variant: 'destructive' });
    else { toast({ title: 'Đã lưu' }); void openChildren(selected); }
  }

  async function removeChild(row: Row) {
    if (!selected || !config.child || !window.confirm('Xóa dòng này?')) return;
    const { error } = await createClient().from(config.child.table).delete().eq('id', row.id);
    if (error) toast({ title: 'Không xóa được dòng', description: error.message, variant: 'destructive' });
    else void openChildren(selected);
  }

  function display(field: Field, value: Row[string]) {
    if (value === null || value === undefined || value === '') return '—';
    if (field.kind === 'money') return formatVND(value);
    if (field.kind === 'date') return formatDateVN(String(value));
    if (field.kind === 'select') return (field.options ?? (field.key === 'category_id' ? categoryOptions : {}))[String(value)] ?? String(value);
    return String(value);
  }

  function childSummary() {
    if (!selected || !config.child) return '';
    if (config.child.table === 'loan_payments') return `Gốc đã trả: ${formatVND(children.reduce((sum, row) => sum + Number(row.principal_amt ?? 0), 0))} / ${formatVND(selected.principal)}`;
    if (config.child.table === 'goal_contributions') return `Đã góp: ${formatVND(children.reduce((sum, row) => sum + Number(row.amount ?? 0), 0))} / ${formatVND(selected.target_amount)}`;
    if (config.child.table === 'budget_items') return `Đã phân bổ: ${formatVND(children.reduce((sum, row) => sum + Number(row.amount ?? 0), 0))} / ${formatVND(selected.total_amount)}`;
    if (config.child.table === 'investment_transactions') return `Số lượng đang nắm giữ: ${children.reduce((sum, row) => sum + (row.txn_type === 'buy' ? 1 : -1) * Number(row.quantity ?? 0), 0).toLocaleString('vi-VN')}`;
    return '';
  }

  function spentForBudget(budgetId: string) {
    return budgetSpending[`${budgetId}:`] ?? 0;
  }

  if (loading) return <p className="text-sm text-slate-500">Đang tải...</p>;
  return <div className="space-y-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">{config.title}</h1><p className="text-sm text-slate-500">{config.description ?? `${rows.length} mục`}</p></div><Button onClick={() => { setId(null); setValues(initial(config.fields)); setOpen(true); }}><Plus className="mr-2 h-4 w-4" />Thêm mới</Button></div><Card><CardContent className="p-0">{rows.length ? <div className="overflow-x-auto"><Table><TableHeader><TableRow>{config.columns.map(key => <TableHead key={key}>{config.fields.find(f => f.key === key)?.label}</TableHead>)}{config.table === 'budgets' && <><TableHead>Đã chi</TableHead><TableHead>Còn lại</TableHead></>}<TableHead className="text-right">Thao tác</TableHead></TableRow></TableHeader><TableBody>{rows.map(row => <TableRow key={row.id}>{config.columns.map(key => <TableCell key={key}>{display(config.fields.find(f => f.key === key)!, row[key])}</TableCell>)}{config.table === 'budgets' && <><TableCell>{formatVND(spentForBudget(row.id))}</TableCell><TableCell className={spentForBudget(row.id) > Number(row.total_amount) ? 'text-red-600' : ''}>{formatVND(Number(row.total_amount) - spentForBudget(row.id))}</TableCell></>}<TableCell className="text-right">{config.renderAction?.(row)}{config.child && <Button variant="outline" size="sm" onClick={() => void openChildren(row)}>Chi tiết</Button>}<Button variant="ghost" size="icon" title="Sửa" onClick={() => edit(row)}><Pencil className="h-4 w-4" /></Button><Button variant="ghost" size="icon" title="Xóa" onClick={() => void remove(row)}><Trash2 className="h-4 w-4" /></Button></TableCell></TableRow>)}</TableBody></Table></div> : <p className="p-10 text-center text-slate-500">Chưa có dữ liệu. Chọn “Thêm mới” để bắt đầu.</p>}</CardContent></Card><Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{id ? 'Chỉnh sửa' : 'Thêm mới'} {config.title.toLowerCase()}</DialogTitle></DialogHeader><form onSubmit={save} className="space-y-4">{config.fields.map(field => <div key={field.key} className="space-y-1"><Label htmlFor={field.key}>{field.label}{field.required ? ' *' : ''}</Label>{field.kind === 'select' ? <Select value={values[field.key] || undefined} onValueChange={value => setValues({ ...values, [field.key]: value })}><SelectTrigger id={field.key}><SelectValue placeholder="Chọn" /></SelectTrigger><SelectContent>{Object.entries(field.options ?? {}).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select> : field.kind === 'textarea' ? <Textarea id={field.key} value={values[field.key] ?? ''} onChange={e => setValues({ ...values, [field.key]: field.kind === 'money' ? formatMoneyInput(e.target.value) : e.target.value })} /> : <Input id={field.key} type={field.kind === 'date' ? 'date' : 'text'} inputMode={field.kind === 'money' || field.kind === 'number' ? 'decimal' : undefined} required={field.required} value={values[field.key] ?? ''} onChange={e => setValues({ ...values, [field.key]: field.kind === 'money' ? formatMoneyInput(e.target.value) : e.target.value })} />}</div>)}<Button type="submit" disabled={saving}>{saving ? 'Đang lưu...' : 'Lưu'}</Button></form></DialogContent></Dialog><Dialog open={!!selected} onOpenChange={shown => { if (!shown) setSelected(null); }}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{config.child?.title} · {selected?.name}</DialogTitle></DialogHeader>{config.child && <><p className="text-sm font-medium text-slate-600">{childSummary()}</p><form onSubmit={saveChild} className="space-y-3">{config.child.fields.map(field => <div key={field.key} className="space-y-1"><Label htmlFor={`child-${field.key}`}>{field.label}{field.required ? ' *' : ''}</Label>{field.kind === 'select' ? <Select value={childValues[field.key] || undefined} onValueChange={value => setChildValues({ ...childValues, [field.key]: value })}><SelectTrigger id={`child-${field.key}`}><SelectValue placeholder="Chọn" /></SelectTrigger><SelectContent>{Object.entries(field.options ?? (field.key === 'category_id' ? categoryOptions : {})).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent></Select> : <Input id={`child-${field.key}`} type={field.kind === 'date' ? 'date' : 'text'} inputMode={field.kind === 'money' || field.kind === 'number' ? 'decimal' : undefined} required={field.required} value={childValues[field.key] ?? ''} onChange={e => setChildValues({ ...childValues, [field.key]: field.kind === 'money' ? formatMoneyInput(e.target.value) : e.target.value })} />}</div>)}<Button type="submit" disabled={saving}>Thêm dòng</Button></form><div className="space-y-2 border-t pt-4">{children.length ? children.map(row => <div key={row.id} className="flex items-center justify-between gap-2 border-b py-2 text-sm"><span>{config.child!.columns.map(key => display(config.child!.fields.find(f => f.key === key)!, row[key])).join(' · ')}</span>{config.child?.table === 'budget_items' && <span>Đã chi {formatVND(budgetSpending[`${selected?.id}:${row.category_id}`] ?? 0)} · Còn {formatVND(Number(row.amount) - (budgetSpending[`${selected?.id}:${row.category_id}`] ?? 0))}</span>}<Button variant="ghost" size="icon" title="Xóa dòng" onClick={() => void removeChild(row)}><Trash2 className="h-4 w-4" /></Button></div>) : <p className="text-sm text-slate-500">Chưa có chi tiết.</p>}</div></>}</DialogContent></Dialog></div>;
}
