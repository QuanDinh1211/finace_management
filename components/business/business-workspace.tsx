'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatDateVN, formatMoneyInput, formatVND } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Account = { id: string; code: string; name: string; group_type: string; debit?: number; credit?: number };
type Counterparty = { id: string; name: string; kind: string; tax_code: string | null };
type Line = { account_id: string; dc: 'debit' | 'credit'; amount: string; description: string };
type Voucher = { id: string; voucher_no: string; voucher_date: string; voucher_type: string; description: string; counterparty_name: string | null; status: string; lines: Array<{ code: string; dc: string; amount: number }> };
type Data = { profile: { legal_name: string; tax_code: string | null; address: string | null; fiscal_year_start_month: number } | null; counterparties: Counterparty[]; accounts: Account[]; vouchers: Voucher[]; trial: Account[]; receivables: Array<{ id: string; name: string; receivable: number; payable: number }>; periods: Array<{ period_key: string; is_closed: boolean }> };
const today = () => new Date().toLocaleDateString('en-CA');
const emptyLine = (dc: 'debit' | 'credit'): Line => ({ account_id: '', dc, amount: '', description: '' });
const types: Record<string, string> = { receipt: 'Phiếu thu', payment: 'Phiếu chi', purchase: 'Mua hàng', sale: 'Bán hàng', general: 'Chứng từ khác' };
const groups: Record<string, string> = { asset: 'Tài sản', liability: 'Nợ phải trả', equity: 'Vốn chủ sở hữu', income: 'Doanh thu', expense: 'Chi phí' };

export type BusinessSection = 'profile' | 'partners' | 'accounts' | 'vouchers' | 'trial' | 'periods' | 'receivables';
const sectionTitles: Record<BusinessSection, string> = {
  profile: 'Thông tin doanh nghiệp',
  partners: 'Khách hàng & nhà cung cấp',
  accounts: 'Hệ thống tài khoản',
  vouchers: 'Chứng từ kế toán',
  trial: 'Báo cáo phát sinh',
  periods: 'Khóa sổ kế toán',
  receivables: 'Công nợ phải thu & phải trả',
};
const sectionDescriptions: Record<BusinessSection, string> = {
  profile: 'Tên pháp lý, mã số thuế và năm tài chính.',
  partners: 'Quản lý các đối tượng giao dịch của doanh nghiệp.',
  accounts: 'Danh mục tài khoản dùng để định khoản Nợ/Có.',
  vouchers: 'Lập chứng từ nháp, kiểm tra và ghi sổ.',
  trial: 'Tổng hợp phát sinh Nợ/Có từ các chứng từ đã ghi sổ.',
  periods: 'Khóa hoặc mở lại kỳ kế toán theo tháng.',
  receivables: 'Theo dõi TK 131 và 331 theo từng đối tượng.',
};
export default function BusinessWorkspace({ section }: { section: BusinessSection }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState({ legal_name: '', tax_code: '', address: '', fiscal_year_start_month: '1' });
  const [party, setParty] = useState({ name: '', kind: 'customer', tax_code: '', address: '', phone: '' });
  const [account, setAccount] = useState({ code: '', name: '', group_type: 'asset', normal_side: 'debit' });
  const [voucher, setVoucher] = useState({ voucher_no: '', voucher_date: today(), voucher_type: 'general', description: '', counterparty_id: '', reference_no: '' });
  const [lines, setLines] = useState<Line[]>([emptyLine('debit'), emptyLine('credit')]);
  const [periodKey, setPeriodKey] = useState(today().slice(0, 7));

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/business', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Không tải được dữ liệu');
      setData(result.data);
      if (result.data.profile) setProfile({ ...result.data.profile, tax_code: result.data.profile.tax_code ?? '', address: result.data.profile.address ?? '', fiscal_year_start_month: String(result.data.profile.fiscal_year_start_month) });
      setError('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không tải được dữ liệu'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function submit(action: string, payload: Record<string, unknown>) {
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/business', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...payload }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? 'Không lưu được dữ liệu');
      setNotice(action === 'post' ? 'Đã ghi sổ chứng từ.' : action === 'delete_draft' ? 'Đã xóa chứng từ nháp.' : 'Đã lưu dữ liệu.');
      if (action === 'voucher') { setVoucher({ voucher_no: '', voucher_date: today(), voucher_type: 'general', description: '', counterparty_id: '', reference_no: '' }); setLines([emptyLine('debit'), emptyLine('credit')]); }
      if (action === 'counterparty') setParty({ name: '', kind: 'customer', tax_code: '', address: '', phone: '' });
      if (action === 'account') setAccount({ code: '', name: '', group_type: 'asset', normal_side: 'debit' });
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không lưu được dữ liệu'); }
    finally { setBusy(false); }
  }

  const totals = useMemo(() => lines.reduce((sum, line) => {
    const amount = Number(line.amount.replace(/\D/g, '')) || 0;
    sum[line.dc] += amount; return sum;
  }, { debit: 0, credit: 0 }), [lines]);
  const trialTotals = useMemo(() => (data?.trial ?? []).reduce((sum, row) => ({ debit: sum.debit + Number(row.debit), credit: sum.credit + Number(row.credit) }), { debit: 0, credit: 0 }), [data]);
  const updateLine = (index: number, patch: Partial<Line>) => setLines(current => current.map((line, i) => i === index ? { ...line, ...patch } : line));

  if (!data) return <p className="text-sm text-slate-500">{error || 'Đang tải kế toán doanh nghiệp...'}</p>;
  return <div className="space-y-5">
    <div><h1 className="text-2xl font-bold">{sectionTitles[section]}</h1><p className="text-sm text-slate-500">{sectionDescriptions[section]}</p></div>
    {error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
      {(section === 'profile') && <div><Card><CardHeader><CardTitle>Thông tin doanh nghiệp</CardTitle></CardHeader><CardContent><form className="grid gap-4 md:grid-cols-2" onSubmit={event => { event.preventDefault(); void submit('profile', profile); }}><div><Label>Tên pháp lý *</Label><Input required value={profile.legal_name} onChange={event => setProfile({ ...profile, legal_name: event.target.value })} /></div><div><Label>Mã số thuế</Label><Input value={profile.tax_code} onChange={event => setProfile({ ...profile, tax_code: event.target.value })} /></div><div><Label>Địa chỉ</Label><Input value={profile.address} onChange={event => setProfile({ ...profile, address: event.target.value })} /></div><div><Label>Tháng bắt đầu năm tài chính</Label><Input type="number" min={1} max={12} value={profile.fiscal_year_start_month} onChange={event => setProfile({ ...profile, fiscal_year_start_month: event.target.value })} /></div><div className="md:col-span-2"><p className="mb-3 text-sm text-slate-500">Chế độ dự kiến: Thông tư 133. Hãy đối chiếu thông tin và hệ thống tài khoản với kế toán phụ trách trước khi dùng để lập báo cáo pháp định.</p><Button disabled={busy}>Lưu doanh nghiệp và tạo tài khoản thông dụng</Button></div></form></CardContent></Card></div>}
      {(section === 'partners') && <div><div className="space-y-4"><Card><CardHeader><CardTitle>Thêm khách hàng / nhà cung cấp</CardTitle></CardHeader><CardContent><form className="grid gap-3 md:grid-cols-3" onSubmit={event => { event.preventDefault(); void submit('counterparty', party); }}><Input placeholder="Tên đối tượng *" required value={party.name} onChange={event => setParty({ ...party, name: event.target.value })} /><Select value={party.kind} onValueChange={kind => setParty({ ...party, kind })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="customer">Khách hàng</SelectItem><SelectItem value="supplier">Nhà cung cấp</SelectItem><SelectItem value="both">Cả hai</SelectItem></SelectContent></Select><Input placeholder="Mã số thuế" value={party.tax_code} onChange={event => setParty({ ...party, tax_code: event.target.value })} /><Input placeholder="Địa chỉ" value={party.address} onChange={event => setParty({ ...party, address: event.target.value })} /><Input placeholder="Số điện thoại" value={party.phone} onChange={event => setParty({ ...party, phone: event.target.value })} /><Button disabled={busy}>Thêm đối tượng</Button></form></CardContent></Card><Card><CardContent className="p-0"><Table><TableHeader><TableRow><TableHead>Tên</TableHead><TableHead>Loại</TableHead><TableHead>Mã số thuế</TableHead></TableRow></TableHeader><TableBody>{data.counterparties.map(item => { return <TableRow key={item.id}><TableCell>{item.name}</TableCell><TableCell>{item.kind === 'both' ? 'Khách hàng / nhà cung cấp' : item.kind === 'customer' ? 'Khách hàng' : 'Nhà cung cấp'}</TableCell><TableCell>{item.tax_code ?? '—'}</TableCell></TableRow>; })}</TableBody></Table></CardContent></Card></div></div>}
      {(section === 'accounts') && <div><div className="space-y-4"><Card><CardHeader><CardTitle>Thêm tài khoản kế toán</CardTitle></CardHeader><CardContent><form className="grid gap-3 md:grid-cols-4" onSubmit={event => { event.preventDefault(); void submit('account', account); }}><Input placeholder="Mã tài khoản *" required value={account.code} onChange={event => setAccount({ ...account, code: event.target.value })} /><Input placeholder="Tên tài khoản *" required value={account.name} onChange={event => setAccount({ ...account, name: event.target.value })} /><Select value={account.group_type} onValueChange={group_type => setAccount({ ...account, group_type })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(groups).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select><Select value={account.normal_side} onValueChange={normal_side => setAccount({ ...account, normal_side })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="debit">Dư Nợ</SelectItem><SelectItem value="credit">Dư Có</SelectItem></SelectContent></Select><Button disabled={busy}>Thêm tài khoản</Button></form></CardContent></Card><Card><CardContent className="p-0"><Table><TableHeader><TableRow><TableHead>Mã</TableHead><TableHead>Tên tài khoản</TableHead><TableHead>Nhóm</TableHead></TableRow></TableHeader><TableBody>{data.accounts.map(item => <TableRow key={item.id}><TableCell>{item.code}</TableCell><TableCell>{item.name}</TableCell><TableCell>{groups[item.group_type]}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card></div></div>}
      {(section === 'vouchers') && <div><div className="space-y-4">{!data.profile && <p className="rounded bg-amber-50 p-3 text-sm text-amber-800">Hãy lưu thông tin doanh nghiệp ở thẻ “Doanh nghiệp” trước khi tạo chứng từ.</p>}<Card><CardHeader><CardTitle>Lập chứng từ mới</CardTitle></CardHeader><CardContent><form className="space-y-4" onSubmit={event => { event.preventDefault(); void submit('voucher', { ...voucher, counterparty_id: voucher.counterparty_id || null, lines: lines.map(line => ({ ...line, amount: Number(line.amount.replace(/\D/g, '')) })) }); }}><div className="grid gap-3 md:grid-cols-3"><Input placeholder="Số chứng từ *" required value={voucher.voucher_no} onChange={event => setVoucher({ ...voucher, voucher_no: event.target.value })} /><Input type="date" required value={voucher.voucher_date} onChange={event => setVoucher({ ...voucher, voucher_date: event.target.value })} /><Select value={voucher.voucher_type} onValueChange={voucher_type => setVoucher({ ...voucher, voucher_type })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(types).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select><Input className="md:col-span-2" placeholder="Diễn giải *" required value={voucher.description} onChange={event => setVoucher({ ...voucher, description: event.target.value })} /><Input placeholder="Số chứng từ gốc / hóa đơn" value={voucher.reference_no} onChange={event => setVoucher({ ...voucher, reference_no: event.target.value })} /><Select value={voucher.counterparty_id || 'none'} onValueChange={counterparty_id => setVoucher({ ...voucher, counterparty_id: counterparty_id === 'none' ? '' : counterparty_id })}><SelectTrigger><SelectValue placeholder="Đối tượng (nếu có)" /></SelectTrigger><SelectContent><SelectItem value="none">Không chọn đối tượng</SelectItem>{data.counterparties.map(item => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label>Định khoản Nợ / Có</Label>{lines.map((line, index) => <div key={index} className="grid gap-2 rounded border p-2 md:grid-cols-[100px_1fr_160px_1fr_auto]"><Select value={line.dc} onValueChange={value => updateLine(index, { dc: value as Line['dc'] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="debit">Nợ</SelectItem><SelectItem value="credit">Có</SelectItem></SelectContent></Select><Select value={line.account_id} onValueChange={account_id => updateLine(index, { account_id })}><SelectTrigger><SelectValue placeholder="Tài khoản" /></SelectTrigger><SelectContent>{data.accounts.map(item => <SelectItem key={item.id} value={item.id}>{item.code} · {item.name}</SelectItem>)}</SelectContent></Select><Input inputMode="numeric" placeholder="Số tiền" required value={line.amount} onChange={event => updateLine(index, { amount: formatMoneyInput(event.target.value) })} /><Input placeholder="Diễn giải dòng" value={line.description} onChange={event => updateLine(index, { description: event.target.value })} /><Button type="button" variant="ghost" disabled={lines.length <= 2} onClick={() => setLines(current => current.filter((_, i) => i !== index))}>Xóa</Button></div>)}<Button type="button" variant="outline" onClick={() => setLines(current => [...current, emptyLine('debit')])}>Thêm dòng</Button><p className={`text-sm ${totals.debit !== totals.credit ? 'text-red-600' : 'text-slate-600'}`}>Tổng Nợ {formatVND(totals.debit)} · Tổng Có {formatVND(totals.credit)}</p></div><Button disabled={busy || !data.profile || totals.debit <= 0 || totals.debit !== totals.credit || lines.some(line => !line.account_id)}>Lưu nháp chứng từ</Button></form></CardContent></Card><Card><CardHeader><CardTitle>Chứng từ gần đây</CardTitle></CardHeader><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Số / ngày</TableHead><TableHead>Loại</TableHead><TableHead>Diễn giải</TableHead><TableHead>Đối tượng</TableHead><TableHead>Định khoản</TableHead><TableHead>Trạng thái</TableHead></TableRow></TableHeader><TableBody>{data.vouchers.map(item => <TableRow key={item.id}><TableCell>{item.voucher_no}<br />{formatDateVN(item.voucher_date)}</TableCell><TableCell>{types[item.voucher_type]}</TableCell><TableCell>{item.description}</TableCell><TableCell>{item.counterparty_name ?? '—'}</TableCell><TableCell className="text-xs">{item.lines.map((line, i) => <div key={i}>{line.dc === 'debit' ? 'Nợ' : 'Có'} {line.code}: {formatVND(line.amount)}</div>)}</TableCell><TableCell>{item.status === 'posted' ? 'Đã ghi sổ' : <div className="flex gap-1"><Button size="sm" disabled={busy} onClick={() => void submit('post', { id: item.id })}>Ghi sổ</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => { if (window.confirm(`Xóa chứng từ nháp ${item.voucher_no}?`)) void submit('delete_draft', { id: item.id }); }}>Xóa nháp</Button></div>}</TableCell></TableRow>)}</TableBody></Table></CardContent></Card></div></div>}
      {section === 'receivables' && <Card><CardHeader><CardTitle>Công nợ theo đối tượng</CardTitle></CardHeader><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Khách hàng / nhà cung cấp</TableHead><TableHead className="text-right">Phải thu (131)</TableHead><TableHead className="text-right">Phải trả (331)</TableHead></TableRow></TableHeader><TableBody>{data.receivables.map(row => <TableRow key={row.id}><TableCell>{row.name}</TableCell><TableCell className="text-right">{formatVND(row.receivable)}</TableCell><TableCell className="text-right">{formatVND(row.payable)}</TableCell></TableRow>)}</TableBody></Table><p className="p-4 text-sm text-slate-500">Chỉ tính chứng từ đã ghi sổ, có chọn đối tượng và dùng TK 131/331.</p></CardContent></Card>}
      {(section === 'trial') && <div><Card><CardHeader><CardTitle>Bảng cân đối số phát sinh</CardTitle></CardHeader><CardContent className="overflow-x-auto p-0"><Table><TableHeader><TableRow><TableHead>Tài khoản</TableHead><TableHead className="text-right">Phát sinh Nợ</TableHead><TableHead className="text-right">Phát sinh Có</TableHead></TableRow></TableHeader><TableBody>{data.trial.filter(row => Number(row.debit) || Number(row.credit)).map(row => <TableRow key={row.id}><TableCell>{row.code} · {row.name}</TableCell><TableCell className="text-right">{formatVND(row.debit ?? 0)}</TableCell><TableCell className="text-right">{formatVND(row.credit ?? 0)}</TableCell></TableRow>)}<TableRow className="font-semibold"><TableCell>Tổng cộng</TableCell><TableCell className="text-right">{formatVND(trialTotals.debit)}</TableCell><TableCell className="text-right">{formatVND(trialTotals.credit)}</TableCell></TableRow></TableBody></Table><p className="p-4 text-sm text-slate-500">Bảng này hiển thị phát sinh từ bút toán đã ghi. Chưa bao gồm số dư đầu kỳ và chưa phải báo cáo tài chính pháp định.</p></CardContent></Card></div>}
      {(section === 'periods') && <div><Card><CardHeader><CardTitle>Khóa sổ theo tháng</CardTitle></CardHeader><CardContent className="space-y-4"><p className="text-sm text-slate-500">Kỳ đã khóa sẽ chặn ghi sổ chứng từ có ngày thuộc kỳ đó. Chứng từ nháp phải được xử lý trước khi khóa.</p><div className="flex flex-wrap items-center gap-3"><Input className="w-44" type="month" value={periodKey} onChange={event => setPeriodKey(event.target.value)} /><Button disabled={busy || !periodKey || data.periods.some(item => item.period_key === periodKey && item.is_closed)} onClick={() => void submit('period', { period_key: periodKey, is_closed: true })}>Khóa kỳ</Button>{data.periods.some(item => item.period_key === periodKey && item.is_closed) && <Button variant="outline" disabled={busy} onClick={() => { if (window.confirm(`Mở lại kỳ ${periodKey}?`)) void submit('period', { period_key: periodKey, is_closed: false }); }}>Mở lại kỳ</Button>}</div><div className="space-y-1 text-sm">{data.periods.map(item => <div key={item.period_key}>{item.period_key}: {item.is_closed ? 'Đã khóa' : 'Đang mở'}</div>)}</div></CardContent></Card></div>}

  </div>;
}
