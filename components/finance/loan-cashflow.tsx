'use client';

import { useState, type FormEvent } from 'react';
import { createClient } from '@/lib/db/client';
import { formatDateVN, formatMoneyInput, formatVND } from '@/lib/format';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

type Loan = { id: string; name: string; direction: string; principal: number; start_date: string };
type Account = { id: string; name: string; account_type: string; currency: string };
type Funding = { amount: number; account_id: string; receipt_date?: string; disbursement_date?: string };
type Payment = { id: string; payment_date: string; principal_amt: number; interest_amt: number; account_id: string | null; journal_entry_id: string | null };

const amountOf = (value: string) => Number(value.replace(/\D/g, ''));

export default function LoanCashflow({ loan }: { loan: Loan }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [funding, setFunding] = useState<Funding[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [accountId, setAccountId] = useState('');
  const [receiptAmount, setReceiptAmount] = useState('');
  const [principal, setPrincipal] = useState('');
  const [interest, setInterest] = useState('0');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const borrowed = loan.direction === 'borrowed';
  const funded = funding.reduce((sum, row) => sum + Number(row.amount), 0);
  const paid = payments.reduce((sum, row) => sum + Number(row.principal_amt), 0);
  const unreceived = Math.max(0, Number(loan.principal) - funded);
  const outstanding = Math.max(0, funded - paid);

  async function load() {
    setLoading(true);
    setError('');
    const client = createClient();
    const fundingTable = borrowed ? 'loan_receipts' : 'loan_disbursements';
    const [accountsResult, fundingResult, paymentsResult] = await Promise.all([
      client.from('financial_accounts').select('id, name, account_type, currency').eq('is_active', true).is('deleted_at', null),
      client.from(fundingTable).select('*').eq('loan_id', loan.id).order('created_at'),
      client.from('loan_payments').select('id, payment_date, principal_amt, interest_amt, account_id, journal_entry_id').eq('loan_id', loan.id).order('payment_date', { ascending: false }),
    ]);
    const problem = accountsResult.error ?? fundingResult.error ?? paymentsResult.error;
    if (problem) setError(problem.message);
    const usable = ((accountsResult.data ?? []) as Account[]).filter(row => row.currency === 'VND');
    setAccounts(usable);
    setAccountId(current => usable.some(row => row.id === current) ? current : usable[0]?.id ?? '');
    setFunding((fundingResult.data ?? []) as Funding[]);
    setPayments((paymentsResult.data ?? []) as Payment[]);
    setLoading(false);
  }

  function show() { setOpen(true); void load(); }

  async function receive(event: FormEvent) {
    event.preventDefault();
    const value = amountOf(receiptAmount);
    if (!accountId || !date || value <= 0 || value > unreceived) {
      toast({ title: 'Chọn tài khoản và nhập số tiền nhận hợp lệ', variant: 'destructive' }); return;
    }
    setSaving(true);
    const result = await createClient().rpc('receive_borrowed_loan', { p_loan_id: loan.id, p_account_id: accountId, p_amount: value, p_date: date });
    setSaving(false);
    if (result.error) toast({ title: 'Không ghi sổ được tiền vay', description: result.error.message, variant: 'destructive' });
    else { toast({ title: 'Đã ghi nhận tiền vay', description: `${formatVND(value)} đã vào tài khoản.` }); setReceiptAmount(''); void load(); }
  }

  async function pay(event: { preventDefault(): void }, existing?: Payment) {
    event.preventDefault();
    setMessage('');
    const principalValue = existing ? Number(existing.principal_amt) : amountOf(principal);
    const interestValue = existing ? Number(existing.interest_amt) : amountOf(interest);
    const paymentDate = existing?.payment_date ?? date;
    if (!accountId || !paymentDate || principalValue < 0 || interestValue < 0 || principalValue + interestValue <= 0 || (!existing && principalValue > outstanding)) {
      setMessage('Chọn tài khoản và nhập số tiền gốc/lãi hợp lệ.'); return;
    }
    setSaving(true);
    const result = await createClient().rpc('record_loan_payment', {
      p_loan_id: loan.id, p_account_id: accountId, p_principal: principalValue,
      p_interest: interestValue, p_date: paymentDate, p_payment_id: existing?.id ?? null,
    });
    setSaving(false);
    if (result.error) { setMessage(`Không ghi sổ được: ${result.error.message}`); toast({ title: 'Không ghi sổ được lần thanh toán', description: result.error.message, variant: 'destructive' }); }
    else {
      setMessage(`Đã ghi sổ ${formatVND(principalValue + interestValue)} vào ${accounts.find(row => row.id === accountId)?.name ?? 'tài khoản đã chọn'}.`);
      toast({ title: 'Đã ghi sổ thanh toán', description: `${formatVND(principalValue + interestValue)} ${borrowed ? 'đã chi' : 'đã thu'} vào tài khoản đã chọn.` });
      setPrincipal(''); setInterest('0'); void load();
    }
  }

  return <>
    <Button variant="outline" size="sm" onClick={show}>Dòng tiền</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Dòng tiền · {loan.name}</DialogTitle></DialogHeader>
        {loading ? <p>Đang tải...</p> : <div className="space-y-4">
          {error && <p className="text-sm text-red-600">{error}</p>}
          {message && <p role="status" className="text-sm font-medium text-slate-700">{message}</p>}
          <p className="text-sm text-slate-600">{borrowed ? 'Đã nhận' : 'Đã xuất'} {formatVND(funded)} / {formatVND(loan.principal)}. Gốc đã thanh toán {formatVND(paid)}. Còn {formatVND(outstanding)}.</p>
          {!accounts.length && <p className="text-sm text-amber-700">Cần một tài khoản VND đang hoạt động để ghi sổ.</p>}
          <div className="space-y-1"><Label>Tài khoản {borrowed ? 'nhận hoặc trả tiền' : 'nhận tiền người vay trả'}</Label>
            <Select value={accountId} onValueChange={setAccountId}><SelectTrigger><SelectValue placeholder="Chọn tài khoản" /></SelectTrigger><SelectContent>
              {accounts.map(row => <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>)}
            </SelectContent></Select>
          </div>
          {borrowed && unreceived > 0 && <form onSubmit={receive} className="space-y-2 border-t pt-3">
            <h3 className="font-medium">Nhận tiền vay</h3>
            <div><Label>Số tiền nhận</Label><Input inputMode="numeric" required value={receiptAmount} onChange={event => setReceiptAmount(formatMoneyInput(event.target.value))} /></div>
            <div><Label>Ngày nhận</Label><Input type="date" required value={date} onChange={event => setDate(event.target.value)} /></div>
            <Button type="submit" disabled={saving || !!error || !accounts.length}>Ghi nhận tiền vào</Button>
          </form>}
          <form onSubmit={event => void pay(event)} className="space-y-2 border-t pt-3">
            <h3 className="font-medium">{borrowed ? 'Anh trả nợ' : 'Người vay trả anh'}</h3>
            <div><Label>Tiền gốc</Label><Input inputMode="numeric" required value={principal} onChange={event => setPrincipal(formatMoneyInput(event.target.value))} /></div>
            <div><Label>Tiền lãi</Label><Input inputMode="numeric" required value={interest} onChange={event => setInterest(formatMoneyInput(event.target.value))} /></div>
            <div><Label>Ngày thanh toán</Label><Input type="date" required value={date} onChange={event => setDate(event.target.value)} /></div>
            <Button type="submit" disabled={saving || !!error || !accounts.length || funded <= 0}>Ghi nhận thanh toán</Button>
          </form>
          <div className="space-y-2 border-t pt-3"><h3 className="font-medium">Lịch sử thanh toán</h3>
            {payments.length ? payments.map(row => <div key={row.id} className="flex items-center justify-between gap-2 text-sm">
              <span>{formatDateVN(row.payment_date)} · Gốc {formatVND(row.principal_amt)} · Lãi {formatVND(row.interest_amt)}{row.journal_entry_id ? '' : ' · Chưa ghi sổ tiền'}</span>
              {!row.journal_entry_id && <Button type="button" size="sm" variant="outline" disabled={saving || !accountId || !!error} onClick={event => void pay(event, row)}>{saving ? 'Đang ghi sổ...' : 'Ghi sổ'}</Button>}
            </div>) : <p className="text-sm text-slate-500">Chưa có lần thanh toán.</p>}
          </div>
        </div>}
      </DialogContent>
    </Dialog>
  </>;
}
