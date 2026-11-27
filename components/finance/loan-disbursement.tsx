'use client';

import { useState } from 'react';
import { createClient } from '@/lib/db/client';
import { formatMoneyInput, formatVND } from '@/lib/format';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type Loan = { id: string; name: string; direction: string; principal: number; start_date: string };
type Account = { id: string; name: string; account_type: string; currency: string; is_active: boolean };
type Disbursement = { amount: number; account_id: string; disbursement_date: string };
export default function LoanDisbursement({ loan }: { loan: Loan }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [records, setRecords] = useState<Disbursement[]>([]);
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(loan.start_date);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [accountsError, setAccountsError] = useState('');

  if (loan.direction !== 'lent') return null;
  const posted = records.reduce((sum, row) => sum + Number(row.amount), 0);
  const remaining = Number(loan.principal) - posted;

  async function show() {
    setOpen(true);
    setLoading(true);
    setHistoryError('');
    setAccountsError('');
    setAmount(formatMoneyInput(String(loan.principal)));
    const client = createClient();
    const [accountResult, recordResult] = await Promise.all([
      client.from('financial_accounts').select('id, name, account_type, currency, is_active').eq('is_active', true).is('deleted_at', null),
      client.from('loan_disbursements').select('amount, account_id, disbursement_date').eq('loan_id', loan.id).order('disbursement_date', { ascending: false }),
    ]);
    if (accountResult.error) {
      setAccountsError(accountResult.error.message);
      setAccounts([]);
    } else {
      const eligible = (accountResult.data ?? []).filter((a: any) => a.currency === 'VND');
      setAccounts(eligible);
      setAccountId(current => eligible.some((a: any) => a.id === current) ? current : eligible.find((a: any) => a.account_type === 'cash')?.id ?? eligible[0]?.id ?? '');
    }
    if (recordResult.error) {
      setHistoryError(recordResult.error.message);
      setRecords([]);
    } else {
      setRecords(recordResult.data ?? []);
      setAmount(formatMoneyInput(String(Number(loan.principal) - (recordResult.data ?? []).reduce((sum: number, row: any) => sum + Number(row.amount), 0))));
    }
    setLoading(false);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = Number(amount.replace(/\D/g, ''));
    if (!accountId || !Number.isFinite(value) || value <= 0 || value > remaining) {
      toast({ title: 'Chọn tài khoản và nhập số tiền hợp lệ', variant: 'destructive' }); return;
    }
    setSaving(true);
    const { error } = await createClient().rpc('disburse_lent_loan', {
      p_loan_id: loan.id, p_account_id: accountId, p_amount: value, p_date: date,
    });
    setSaving(false);
    if (error) { toast({ title: 'Không ghi sổ được khoản cho vay', description: error.message, variant: 'destructive' }); return; }
    toast({ title: 'Đã ghi tiền xuất cho vay', description: `${formatVND(value)} đã giảm khỏi tài khoản đã chọn.` });
    void show();
  }

  return <><Button variant="outline" size="sm" onClick={() => void show()}>Xuất tiền</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>Xuất tiền cho vay · {loan.name}</DialogTitle></DialogHeader>{loading ? <p className="text-sm text-slate-500">Đang tải tài khoản...</p> : <><p className="text-sm text-slate-600">Đã xuất {formatVND(posted)} / {formatVND(loan.principal)}. Còn {formatVND(remaining)} cần ghi nhận.</p>{accountsError && <p className="text-sm text-red-600">Không tải được tài khoản: {accountsError}</p>}{historyError && <p className="text-sm text-red-600">Không tải được lịch sử xuất tiền: {historyError}. Cần áp dụng migration khoản cho vay trước khi ghi sổ.</p>}{!accountsError && accounts.length === 0 && <p className="text-sm text-amber-700">Chưa có tài khoản VND đang hoạt động. Hãy thêm hoặc kích hoạt tài khoản Tiền mặt ở mục Tài khoản.</p>}{remaining > 0 ? <form onSubmit={submit} className="space-y-4"><div><Label>Tài khoản xuất tiền</Label><Select value={accountId} onValueChange={setAccountId}><SelectTrigger><SelectValue placeholder="Chọn tài khoản" /></SelectTrigger><SelectContent>{accounts.map(a => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent></Select></div><div><Label htmlFor={`loan-amount-${loan.id}`}>Số tiền</Label><Input id={`loan-amount-${loan.id}`} inputMode="decimal" required value={amount} onChange={e => setAmount(formatMoneyInput(e.target.value))} /></div><div><Label htmlFor={`loan-date-${loan.id}`}>Ngày xuất tiền</Label><Input id={`loan-date-${loan.id}`} type="date" required value={date} onChange={e => setDate(e.target.value)} /></div><Button type="submit" disabled={saving || !!historyError || !!accountsError || accounts.length === 0}>{saving ? 'Đang ghi sổ...' : 'Ghi nhận xuất tiền'}</Button></form> : <p className="text-sm text-emerald-700">Đã ghi đủ tiền gốc.</p>}<div className="space-y-2 border-t pt-4">{records.map((r, i) => <p className="text-sm" key={`${r.account_id}-${r.disbursement_date}-${i}`}>{r.disbursement_date} · {accounts.find(a => a.id === r.account_id)?.name ?? 'Tài khoản'} · {formatVND(r.amount)}</p>)}</div></>}</DialogContent></Dialog></>;
}
