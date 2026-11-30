'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/db/client';
import { formatMoneyInput, formatVND, formatDateVN } from '@/lib/format';
import {
  ACCOUNT_TYPE_LABELS,
  TXN_TYPE_LABELS,
  type FinancialAccount,
  type TransactionCategory,
  type ChartOfAccount,
  type TxnType,
} from '@/lib/types';
import { buildJournalLines, findWalletGl, categoryGlCode } from '@/lib/accounting/mapping';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Plus,
  MoreHorizontal,
  Pencil,
  Copy,
  TrendingUp,
  TrendingDown,
  ArrowLeftRight,
  Scale,
  ChevronLeft,
  ChevronRight,
  Inbox,
} from 'lucide-react';

const PAGE_SIZE = 15;

type TxnRow = Transaction & {
  category_name: string | null;
};

// local type to avoid circular import
type Transaction = {
  id: string;
  code: string;
  txn_date: string;
  posting_date: string;
  txn_type: TxnType;
  source_account_id: string | null;
  target_account_id: string | null;
  category_id: string | null;
  amount: number;
  currency: string;
  counterparty: string | null;
  description: string;
  note: string | null;
  status: string;
  created_at: string;
};

type FormState = {
  id?: string;
  txn_type: TxnType;
  txn_date: string;
  source_account_id: string;
  target_account_id: string;
  category_id: string;
  amount: string;
  counterparty: string;
  description: string;
  note: string;
};

function emptyForm(): FormState {
  return {
    txn_type: 'expense',
    txn_date: new Date().toISOString().slice(0, 10),
    source_account_id: '',
    target_account_id: '',
    category_id: '',
    amount: '',
    counterparty: '',
    description: '',
    note: '',
  };
}

const TYPE_META: Record<TxnType, { icon: React.ElementType; tone: string }> = {
  income: { icon: TrendingUp, tone: 'text-emerald-600' },
  expense: { icon: TrendingDown, tone: 'text-rose-600' },
  transfer: { icon: ArrowLeftRight, tone: 'text-sky-600' },
  adjustment: { icon: Scale, tone: 'text-amber-600' },
  investment: { icon: TrendingUp, tone: 'text-violet-600' },
};

export default function TransactionsPage() {
  const { toast } = useToast();
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [categories, setCategories] = useState<TransactionCategory[]>([]);
  const [coa, setCoa] = useState<ChartOfAccount[]>([]);
  const [rows, setRows] = useState<TxnRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);

  // filters
  const [fType, setFType] = useState<'all' | TxnType>('all');
  const [fAccountId, setFAccountId] = useState('all');
  const [fFrom, setFFrom] = useState('');
  const [fTo, setFTo] = useState('');
  const [fMinAmount, setFMinAmount] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [deleteRow, setDeleteRow] = useState<TxnRow | null>(null);

  const loadBase = useCallback(async () => {
    const db = createClient();
    const [accRes, catRes, coaRes] = await Promise.all([
      db.from('financial_accounts').select('*').order('created_at'),
      db.from('transaction_categories').select('*').order('name'),
      db.from('chart_of_accounts').select('*').eq('is_active', true),
    ]);
    setAccounts(accRes.data ?? []);
    setCategories(catRes.data ?? []);
    setCoa(coaRes.data ?? []);
  }, []);

  const loadRows = useCallback(async () => {
    setLoading(true);
    const db = createClient();
    let query = db
      .from('transactions')
      .select('*, transaction_categories(name)', { count: 'exact' })
      .order('txn_date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

    if (fType !== 'all') query = query.eq('txn_type', fType);
    if (fFrom) query = query.gte('txn_date', fFrom);
    if (fTo) query = query.lte('txn_date', fTo);
    if (fMinAmount) query = query.gte('amount', Number(fMinAmount.replace(/[^\d]/g, '')));
    if (fAccountId !== 'all') {
      query = query.or(`source_account_id.eq.${fAccountId},target_account_id.eq.${fAccountId}`);
    }

    const res = await query;
    if (res.error) {
      toast({ title: 'Lỗi', description: 'Không tải được giao dịch.', variant: 'destructive' });
      setRows([]);
      setTotal(0);
    } else {
      setRows(res.data ?? []);
      setTotal(res.count ?? 0);
    }
    setLoading(false);
  }, [page, fType, fAccountId, fFrom, fTo, fMinAmount, toast]);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  useEffect(() => {
    setPage(0);
  }, [fType, fAccountId, fFrom, fTo, fMinAmount]);

  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function openCreate(type: TxnType) {
    const f = emptyForm();
    f.txn_type = type;
    if (type !== 'transfer' && accounts.length > 0) {
      f.source_account_id = accounts[0].id;
      f.target_account_id = accounts[0].id;
    }
    const firstCat = categories.find((c) =>
      type === 'income' ? c.direction === 'income' : c.direction === 'expense'
    );
    if (type !== 'transfer' && type !== 'adjustment' && firstCat) f.category_id = firstCat.id;
    setForm(f);
    setFormOpen(true);
  }

  function openEdit(row: TxnRow) {
    setForm({
      id: row.id,
      txn_type: row.txn_type,
      txn_date: row.txn_date,
      source_account_id: row.source_account_id ?? '',
      target_account_id: row.target_account_id ?? '',
      category_id: row.category_id ?? '',
      amount: formatMoneyInput(String(row.amount)),
      counterparty: row.counterparty ?? '',
      description: row.description,
      note: row.note ?? '',
    });
    setFormOpen(true);
  }

  async function submitForm(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(form.amount.replace(/[^\d]/g, ''));
    if (!amount || amount <= 0) {
      toast({ title: 'Lỗi', description: 'Số tiền không hợp lệ.', variant: 'destructive' });
      return;
    }
    if (form.txn_type === 'transfer' && form.source_account_id === form.target_account_id) {
      toast({ title: 'Lỗi', description: 'Chọn hai tài khoản khác nhau.', variant: 'destructive' });
      return;
    }
    if (form.txn_type !== 'transfer' && form.txn_type !== 'adjustment' && !form.category_id) {
      toast({ title: 'Lỗi', description: 'Chọn danh mục.', variant: 'destructive' });
      return;
    }

    setSaving(true);
    const db = createClient();

    const isTransfer = form.txn_type === 'transfer';
    const description =
      form.description.trim() ||
      (isTransfer
        ? `Chuyển từ ${accountById.get(form.source_account_id)?.name} sang ${accountById.get(form.target_account_id)?.name}`
        : `Giao dịch ${TXN_TYPE_LABELS[form.txn_type].toLowerCase()}`);

    const payload = {
      ...(form.id ? {} : { code: `${form.txn_type.toUpperCase()}-${form.txn_date.replace(/-/g, '')}-${crypto.randomUUID().slice(0, 8).toUpperCase()}` }),
      txn_date: form.txn_date,
      posting_date: form.txn_date,
      txn_type: form.txn_type,
      source_account_id: form.source_account_id || null,
      target_account_id: form.target_account_id || null,
      category_id: form.category_id || null,
      amount,
      currency: 'VND',
      counterparty: form.counterparty.trim() || null,
      description,
      note: form.note.trim() || null,
      status: 'posted',
    };

    const txRes = form.id
      ? await db.from('transactions').update(payload).eq('id', form.id).select('id').single()
      : await db.from('transactions').insert(payload).select('id').single();

    if (txRes.error || !txRes.data) {
      setSaving(false);
      toast({ title: 'Không thể lưu giao dịch', description: txRes.error?.message ?? 'Không nhận được dữ liệu từ máy chủ.', variant: 'destructive' });
      return;
    }

    // Build balanced journal lines from the business transaction
    const sourceAcc = accountById.get(form.source_account_id);
    const targetAcc = accountById.get(form.target_account_id);
    const category = categories.find((c) => c.id === form.category_id);

    let sourceGl: ChartOfAccount | null = null;
    let targetGl: ChartOfAccount | null = null;
    let contraGl: ChartOfAccount | null = null;

    if (isTransfer) {
      sourceGl = sourceAcc ? findWalletGl(coa, sourceAcc.account_type) : null;
      targetGl = targetAcc ? findWalletGl(coa, targetAcc.account_type) : null;
    } else if (form.txn_type === 'income') {
      const wallet = targetAcc ?? sourceAcc;
      targetGl = wallet ? findWalletGl(coa, wallet.account_type) : null;
      const code = categoryGlCode(category?.name, 'income');
      contraGl = coa.find((a) => a.code === code) ?? null;
    } else if (form.txn_type === 'expense') {
      sourceGl = sourceAcc ? findWalletGl(coa, sourceAcc.account_type) : null;
      const code = categoryGlCode(category?.name, 'expense');
      contraGl = coa.find((a) => a.code === code) ?? null;
    } else if (form.txn_type === 'adjustment') {
      // surplus recount: Nợ 422 / Có wallet  (source = 422, target = wallet)
      sourceGl = coa.find((a) => a.code === '422') ?? null;
      const wallet = targetAcc ?? sourceAcc;
      targetGl = wallet ? findWalletGl(coa, wallet.account_type) : null;
    }

    const lines = buildJournalLines({
      txnType: form.txn_type as 'income' | 'expense' | 'transfer' | 'adjustment',
      amount,
      sourceGl,
      targetGl,
      contraGl,
    });

    if (!lines) {
      setSaving(false);
      toast({
        title: 'Chưa ghi sổ được',
        description: 'Giao dịch đã lưu nhưng thiếu tài khoản kế toán tương ứng.',
        variant: 'destructive',
      });
      setFormOpen(false);
      loadRows();
      return;
    }

    const { error: postError } = await db.rpc('post_journal_entry', {
      p_entry_date: form.txn_date,
      p_description: description,
      p_transaction_id: txRes.data.id,
      p_lines: lines,
    });

    setSaving(false);
    if (postError) {
      await db.from('transactions').delete().eq('id', txRes.data.id);
      const msg = postError.message;
      toast({
        title: 'Không ghi sổ được',
        description: msg.includes('PERIOD_CLOSED')
          ? 'Kỳ kế toán này đã khóa sổ.'
          : msg.includes('JOURNAL_UNBALANCED')
            ? 'Bút toán mất cân bằng.'
            : 'Lỗi khi ghi bút toán. Giao dịch chưa được lưu.',
        variant: 'destructive',
      });
      return;
    }

    toast({ title: form.id ? 'Đã cập nhật giao dịch' : 'Đã ghi nhận giao dịch', description: formatVND(amount) });
    setFormOpen(false);
    loadRows();
  }

  async function removeRow() {
    if (!deleteRow) return;
    setSaving(true);
    const db = createClient();
    // Delete the transaction; the journal entry stays (audit trail) but is
    // marked reversed via the reversal engine so ledger totals stay correct.
    // Find its entry first.
    const entryRes = await db
      .from('journal_entries')
      .select('id, status')
      .eq('transaction_id', deleteRow.id)
      .maybeSingle();

    if (entryRes.data && entryRes.data.status === 'posted') {
      await db.rpc('reverse_journal_entry', { p_entry_id: entryRes.data.id });
    }
    const delRes = await db.from('transactions').delete().eq('id', deleteRow.id);

    setSaving(false);
    if (delRes.error) {
      toast({ title: 'Lỗi', description: 'Không thể xóa giao dịch.', variant: 'destructive' });
      return;
    }
    toast({ title: 'Đã xóa giao dịch', description: 'Bút toán liên quan đã được đảo để đảm bảo sổ sách chính xác.' });
    setDeleteRow(null);
    loadRows();
  }

  const visibleCategories = categories.filter((c) =>
    form.txn_type === 'income'
      ? c.direction === 'income'
      : form.txn_type === 'expense'
        ? c.direction === 'expense'
        : false
  );

  if (loading && rows.length === 0 && total === 0) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-10" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Giao dịch</h1>
          <p className="text-sm text-slate-500">{total} giao dịch · Mọi giao dịch đều tự động ghi sổ kép</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => openCreate('income')}>
            <TrendingUp className="mr-1.5 h-4 w-4 text-emerald-600" /> Thu nhập
          </Button>
          <Button variant="outline" size="sm" onClick={() => openCreate('expense')}>
            <TrendingDown className="mr-1.5 h-4 w-4 text-rose-600" /> Chi phí
          </Button>
          <Button variant="outline" size="sm" onClick={() => openCreate('transfer')}>
            <ArrowLeftRight className="mr-1.5 h-4 w-4 text-sky-600" /> Chuyển tiền
          </Button>
          <Button variant="outline" size="sm" onClick={() => openCreate('adjustment')}>
            <Scale className="mr-1.5 h-4 w-4 text-amber-600" /> Điều chỉnh
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="space-y-1">
            <Label className="text-xs text-slate-500">Loại</Label>
            <Tabs value={fType} onValueChange={(v) => setFType(v as typeof fType)}>
              <TabsList>
                <TabsTrigger value="all">Tất cả</TabsTrigger>
                <TabsTrigger value="income">Thu</TabsTrigger>
                <TabsTrigger value="expense">Chi</TabsTrigger>
                <TabsTrigger value="transfer">Chuyển</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-slate-500">Tài khoản</Label>
            <Select value={fAccountId} onValueChange={setFAccountId}>
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tất cả tài khoản</SelectItem>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-slate-500">Từ ngày</Label>
            <Input type="date" className="w-36" value={fFrom} onChange={(e) => setFFrom(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-slate-500">Đến ngày</Label>
            <Input type="date" className="w-36" value={fTo} onChange={(e) => setFTo(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-slate-500">Số tiền từ</Label>
            <Input
              inputMode="numeric"
              className="w-32"
              placeholder="0"
              value={fMinAmount}
              onChange={(e) => setFMinAmount(formatMoneyInput(e.target.value))}
            />
          </div>
          {(fType !== 'all' || fAccountId !== 'all' || fFrom || fTo || fMinAmount) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFType('all');
                setFAccountId('all');
                setFFrom('');
                setFTo('');
                setFMinAmount('');
              }}
            >
              Xóa lọc
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <Inbox className="h-12 w-12 text-slate-300" />
              <p className="font-medium text-slate-600">Không có giao dịch nào</p>
              <p className="max-w-sm text-sm text-slate-500">
                Thêm giao dịch đầu tiên hoặc điều chỉnh bộ lọc để xem dữ liệu.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ngày</TableHead>
                  <TableHead>Loại</TableHead>
                  <TableHead>Nội dung</TableHead>
                  <TableHead>Danh mục / Tài khoản</TableHead>
                  <TableHead className="text-right">Số tiền</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const meta = TYPE_META[row.txn_type];
                  const Icon = meta.icon;
                  const loanPayment = row.code.startsWith('LOANPAY-');
                  const loanPaymentOut = loanPayment && !!row.source_account_id;
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="whitespace-nowrap text-slate-500">
                        {formatDateVN(row.txn_date)}
                      </TableCell>
                      <TableCell>
                        <span className={`inline-flex items-center gap-1 text-xs font-medium ${meta.tone}`}>
                          <Icon className="h-3.5 w-3.5" />
                          {loanPayment ? (loanPaymentOut ? 'Trả nợ vay' : 'Thu nợ cho vay') : TXN_TYPE_LABELS[row.txn_type]}
                        </span>
                      </TableCell>
                      <TableCell>
                        <p className="max-w-[280px] truncate font-medium text-slate-900">{row.description}</p>
                        {row.counterparty && (
                          <p className="text-xs text-slate-500">Đối tượng: {row.counterparty}</p>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {row.category_name && <Badge variant="secondary">{row.category_name}</Badge>}
                          {row.source_account_id && (
                            <Badge variant="outline" className="font-normal">
                              {accountById.get(row.source_account_id)?.name ?? '—'}
                            </Badge>
                          )}
                          {row.target_account_id && (row.txn_type === 'transfer' || loanPayment) && (
                            <Badge variant="outline" className="font-normal">
                              → {accountById.get(row.target_account_id)?.name ?? '—'}
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell
                        className={`whitespace-nowrap text-right font-semibold tabular-nums ${
                          row.txn_type === 'income' || (loanPayment && !loanPaymentOut)
                            ? 'text-emerald-600'
                            : row.txn_type === 'expense' || loanPaymentOut
                              ? 'text-rose-600'
                              : 'text-slate-700'
                        }`}
                      >
                        {row.txn_type === 'income' || (loanPayment && !loanPaymentOut) ? '+' : row.txn_type === 'expense' || loanPaymentOut ? '−' : ''}
                        {formatVND(row.amount)}
                      </TableCell>
                      <TableCell>
                        {!loanPayment && <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => openEdit(row)}>
                              <Pencil className="mr-2 h-4 w-4" /> Sửa
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                const f = emptyForm();
                                f.txn_type = row.txn_type;
                                f.txn_date = row.txn_date;
                                f.source_account_id = row.source_account_id ?? '';
                                f.target_account_id = row.target_account_id ?? '';
                                f.category_id = row.category_id ?? '';
                                f.amount = String(row.amount);
                                f.counterparty = row.counterparty ?? '';
                                f.description = row.description;
                                f.note = row.note ?? '';
                                setForm(f);
                                setFormOpen(true);
                              }}
                            >
                              <Copy className="mr-2 h-4 w-4" /> Nhân bản
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-red-600"
                              onClick={() => setDeleteRow(row)}
                            >
                              Xóa
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t px-4 py-3">
              <p className="text-sm text-slate-500">
                Trang {page + 1}/{totalPages} · {total} giao dịch
              </p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                  <ChevronLeft className="h-4 w-4" /> Trước
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages - 1}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Sau <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create / edit dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={submitForm}>
            <DialogHeader>
              <DialogTitle>
                {form.id ? 'Sửa giao dịch' : 'Giao dịch mới'} · {TXN_TYPE_LABELS[form.txn_type]}
              </DialogTitle>
              <DialogDescription>
                {form.txn_type === 'transfer'
                  ? 'Chuyển tiền nội bộ: ghi Nợ tài khoản đích, Có tài khoản nguồn - không tính thu/chi.'
                  : form.txn_type === 'adjustment'
                    ? 'Điều chỉnh số dư khi kê lại thực tế: ghi qua tài khoản vốn chủ sở hữu (422).'
                    : 'Giao dịch sẽ được tự động ghi bút toán cân đối vào sổ kế toán.'}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="tx-date">Ngày giao dịch *</Label>
                  <Input
                    id="tx-date"
                    type="date"
                    required
                    value={form.txn_date}
                    onChange={(e) => setForm({ ...form, txn_date: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="tx-amount">Số tiền *</Label>
                  <Input
                    id="tx-amount"
                    required
                    inputMode="numeric"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: formatMoneyInput(e.target.value) })}
                    placeholder="0"
                  />
                </div>
              </div>

              {form.txn_type === 'transfer' ? (
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Từ tài khoản *</Label>
                    <Select
                      value={form.source_account_id}
                      onValueChange={(v) => setForm({ ...form, source_account_id: v })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Chọn" />
                      </SelectTrigger>
                      <SelectContent>
                        {accounts
                          .filter((a) => a.is_active)
                          .map((a) => (
                            <SelectItem key={a.id} value={a.id}>
                              {a.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Đến tài khoản *</Label>
                    <Select
                      value={form.target_account_id}
                      onValueChange={(v) => setForm({ ...form, target_account_id: v })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Chọn" />
                      </SelectTrigger>
                      <SelectContent>
                        {accounts
                          .filter((a) => a.is_active && a.id !== form.source_account_id)
                          .map((a) => (
                            <SelectItem key={a.id} value={a.id}>
                              {a.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label>
                      {form.txn_type === 'income' ? 'Vào tài khoản *' : 'Từ tài khoản *'}
                    </Label>
                    <Select
                      value={form.source_account_id}
                      onValueChange={(v) => setForm({ ...form, source_account_id: v, target_account_id: v })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Chọn tài khoản" />
                      </SelectTrigger>
                      <SelectContent>
                        {accounts
                          .filter((a) => a.is_active)
                          .map((a) => (
                            <SelectItem key={a.id} value={a.id}>
                              {a.name} ({ACCOUNT_TYPE_LABELS[a.account_type]})
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {(form.txn_type === 'income' || form.txn_type === 'expense') && (
                    <div className="space-y-2">
                      <Label>Danh mục *</Label>
                      <Select
                        value={form.category_id}
                        onValueChange={(v) => setForm({ ...form, category_id: v })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Chọn danh mục" />
                        </SelectTrigger>
                        <SelectContent>
                          {visibleCategories.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </>
              )}

              <div className="space-y-2">
                <Label htmlFor="tx-desc">Nội dung</Label>
                <Input
                  id="tx-desc"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="VD: Nhận lương tháng 11"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="tx-party">Đối tượng liên quan</Label>
                  <Input
                    id="tx-party"
                    value={form.counterparty}
                    onChange={(e) => setForm({ ...form, counterparty: e.target.value })}
                    placeholder="VD: Công ty ABC"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="tx-note">Ghi chú</Label>
                  <Input
                    id="tx-note"
                    value={form.note}
                    onChange={(e) => setForm({ ...form, note: e.target.value })}
                  />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={saving} className="bg-emerald-600 hover:bg-emerald-700">
                {form.id ? 'Lưu thay đổi' : 'Ghi nhận'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={deleteRow !== null} onOpenChange={(o) => !o && setDeleteRow(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xóa giao dịch này?</AlertDialogTitle>
            <AlertDialogDescription>
              Bút toán liên quan sẽ được đảo (không xóa) để sổ kế toán luôn chính xác và truy vết được.
              Thao tác này không thể hoàn tác.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction onClick={removeRow} className="bg-red-600 hover:bg-red-700">
              Xóa giao dịch
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
