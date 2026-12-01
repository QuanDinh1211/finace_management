'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/db/client';
import { formatMoneyInput, formatVND, formatDateVN } from '@/lib/format';
import { ACCOUNT_TYPE_LABELS, type FinancialAccount, type AccountType, type ChartOfAccount } from '@/lib/types';
import { buildJournalLines, findWalletGl } from '@/lib/accounting/mapping';
import { Button } from '@/components/ui/button';
import BalanceVisibilityButton from '@/components/finance/balance-visibility-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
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
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Plus,
  MoreHorizontal,
  Pencil,
  PauseCircle,
  PlayCircle,
  ArrowLeftRight,
  Landmark,
  Wallet as WalletIcon,
  Banknote,
  Smartphone,
  PiggyBank,
  Globe,
  TrendingUp,
  CircleAlert,
} from 'lucide-react';

const TYPE_ICONS: Record<AccountType, React.ElementType> = {
  cash: Banknote,
  bank: Landmark,
  e_wallet: Smartphone,
  savings: PiggyBank,
  foreign_currency: Globe,
  investment: TrendingUp,
  other: WalletIcon,
};

type AccountRow = FinancialAccount & { balance: number };

type AccountFormState = {
  id?: string;
  name: string;
  account_type: AccountType;
  institution: string;
  account_number: string;
  opening_balance: string;
  opened_date: string;
  is_active: boolean;
  note: string;
};

const emptyForm: AccountFormState = {
  name: '',
  account_type: 'bank',
  institution: '',
  account_number: '',
  opening_balance: '0',
  opened_date: new Date().toISOString().slice(0, 10),
  is_active: true,
  note: '',
};

export default function AccountsPage() {
  const { toast } = useToast();
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [coa, setCoa] = useState<ChartOfAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [balancesVisible, setBalancesVisible] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<AccountFormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transfer, setTransfer] = useState({ fromId: '', toId: '', amount: '', date: new Date().toISOString().slice(0, 10), note: '' });
  const [deactivateRow, setDeactivateRow] = useState<AccountRow | null>(null);

  const loadData = useCallback(async () => {
    const db = createClient();
    const [accountsRes, glRes, coaRes] = await Promise.all([
      db.from('financial_accounts').select('*').order('created_at'),
      db.from('v_account_balances').select('id, balance'),
      db.from('chart_of_accounts').select('*').eq('is_active', true).order('code'),
    ]);
    if (glRes.data) setCoa(coaRes.data ?? []);
    const balMap = new Map((glRes.data ?? []).map((r: any) => [r.id, Number(r.balance)]));
    setRows(
      (accountsRes.data ?? []).map((a: any) => ({
        ...a,
        balance: balMap.get(a.id) ?? a.opening_balance,
      }))
    );
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totals = useMemo(
    () => ({
      all: rows.reduce((s, r) => s + r.balance, 0),
      active: rows.filter((r) => r.is_active).length,
    }),
    [rows]
  );

  function openCreate() {
    setForm(emptyForm);
    setFormOpen(true);
  }

  function openEdit(row: AccountRow) {
    setForm({
      id: row.id,
      name: row.name,
      account_type: row.account_type,
      institution: row.institution ?? '',
      account_number: row.account_number ?? '',
      opening_balance: formatMoneyInput(String(row.opening_balance)),
      opened_date: row.opened_date,
      is_active: row.is_active,
      note: row.note ?? '',
    });
    setFormOpen(true);
  }

  async function saveAccount(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const db = createClient();

    const payload = {
      name: form.name.trim(),
      account_type: form.account_type,
      institution: form.institution.trim() || null,
      account_number: form.account_number.trim() || null,
      opening_balance: Number(form.opening_balance.replace(/[^\d]/g, '')) || 0,
      opened_date: form.opened_date,
      is_active: form.is_active,
      note: form.note.trim() || null,
    };

    const res = form.id
      ? await db.from('financial_accounts').update(payload).eq('id', form.id)
      : await db.from('financial_accounts').insert(payload);

    setSaving(false);
    if (res.error) {
      toast({
        title: 'Lỗi',
        description: res.error.message.includes('unique')
          ? 'Tên tài khoản đã tồn tại.'
          : 'Không thể lưu tài khoản. Vui lòng thử lại.',
        variant: 'destructive',
      });
      return;
    }

    toast({ title: form.id ? 'Đã cập nhật tài khoản' : 'Đã thêm tài khoản' });
    setFormOpen(false);
    loadData();
  }

  /**
   * Deactivation is a soft state change, not a balance edit. Balance
   * corrections go through the adjustment flow (journal entry), never by
   * editing balances directly.
   */
  async function toggleActive(row: AccountRow) {
    const db = createClient();
    const res = await db
      .from('financial_accounts')
      .update({ is_active: !row.is_active })
      .eq('id', row.id);
    if (res.error) {
      toast({ title: 'Lỗi', description: 'Không thể cập nhật trạng thái.', variant: 'destructive' });
      return;
    }
    toast({
      title: row.is_active ? 'Đã ngừng sử dụng tài khoản' : 'Đã kích hoạt lại tài khoản',
    });
    setDeactivateRow(null);
    loadData();
  }

  async function submitTransfer(e: React.FormEvent) {
    e.preventDefault();
    const from = rows.find((r) => r.id === transfer.fromId);
    const to = rows.find((r) => r.id === transfer.toId);
    const amount = Number(transfer.amount.replace(/[^\d]/g, ''));

    if (!from || !to || from.id === to.id) {
      toast({ title: 'Lỗi', description: 'Chọn hai tài khoản khác nhau.', variant: 'destructive' });
      return;
    }
    if (!amount || amount <= 0) {
      toast({ title: 'Lỗi', description: 'Số tiền không hợp lệ.', variant: 'destructive' });
      return;
    }

    setSaving(true);
    const db = createClient();

    const sourceGl = findWalletGl(coa, from.account_type);
    const targetGl = findWalletGl(coa, to.account_type);
    const lines = buildJournalLines({
      txnType: 'transfer',
      amount,
      sourceGl,
      targetGl,
      contraGl: null,
    });
    if (!lines) {
      setSaving(false);
      toast({
        title: 'Lỗi',
        description: 'Không tìm thấy tài khoản kế toán tương ứng.',
        variant: 'destructive',
      });
      return;
    }

    // Post the transaction, then its journal entry through the DB engine
    // (enforces debit = credit and the period lock).
    const txRes = await db
      .from('transactions')
      .insert({
        code: `TRANSFER-${transfer.date.replace(/-/g, '')}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        txn_date: transfer.date,
        posting_date: transfer.date,
        txn_type: 'transfer',
        source_account_id: from.id,
        target_account_id: to.id,
        amount,
        description: transfer.note.trim() || `Chuyển tiền từ ${from.name} đến ${to.name}`,
        status: 'posted',
      })
      .select('id')
      .single();

    if (txRes.error || !txRes.data) {
      setSaving(false);
      toast({ title: 'Lỗi', description: 'Không thể tạo giao dịch chuyển tiền.', variant: 'destructive' });
      return;
    }

    const { error: postError } = await db.rpc('post_journal_entry', {
      p_entry_date: transfer.date,
      p_description: transfer.note.trim() || `Chuyển tiền từ ${from.name} đến ${to.name}`,
      p_transaction_id: txRes.data.id,
      p_lines: lines,
    });

    setSaving(false);
    if (postError) {
      // Roll the orphan transaction back so no unmatched record remains
      await db.from('transactions').delete().eq('id', txRes.data.id);
      const msg = postError.message;
      toast({
        title: 'Không ghi sổ được',
        description: msg.includes('JOURNAL_UNBALANCED')
          ? 'Bút toán mất cân bằng.'
          : msg.includes('PERIOD_CLOSED')
            ? 'Kỳ kế toán đã khóa sổ.'
            : 'Lỗi khi ghi bút toán. Vui lòng thử lại.',
        variant: 'destructive',
      });
      return;
    }

    toast({ title: 'Chuyển tiền thành công', description: `Đã ghi sổ ${formatVND(amount)}` });
    setTransferOpen(false);
    setTransfer({ fromId: '', toId: '', amount: '', date: new Date().toISOString().slice(0, 10), note: '' });
    loadData();
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tài khoản</h1>
          <p className="text-sm text-slate-500">
            {totals.active} đang hoạt động · Tổng: {balancesVisible ? formatVND(totals.all) : '••••••'}
          </p>
        </div>
        <div className="flex gap-2">
          <BalanceVisibilityButton visible={balancesVisible} onToggle={() => setBalancesVisible(value => !value)} />
          <Button
            variant="outline"
            onClick={() => {
              if (rows.length < 2) {
                toast({
                  title: 'Cần ít nhất 2 tài khoản',
                  description: 'Hãy thêm thêm tài khoản để chuyển tiền giữa chúng.',
                });
                return;
              }
              setTransfer((t) => ({
                ...t,
                fromId: t.fromId || rows[0].id,
                toId: t.toId || rows[1].id,
              }));
              setTransferOpen(true);
            }}
          >
            <ArrowLeftRight className="mr-2 h-4 w-4" /> Chuyển tiền
          </Button>
          <Button onClick={openCreate} className="bg-emerald-600 hover:bg-emerald-700">
            <Plus className="mr-2 h-4 w-4" /> Thêm tài khoản
          </Button>
        </div>
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <Landmark className="h-12 w-12 text-slate-300" />
            <p className="font-medium text-slate-600">Chưa có tài khoản nào</p>
            <p className="max-w-sm text-sm text-slate-500">
              Thêm tài khoản ngân hàng, ví điện tử hoặc tiền mặt để bắt đầu theo dõi tài chính.
            </p>
            <Button onClick={openCreate} className="mt-2 bg-emerald-600 hover:bg-emerald-700">
              <Plus className="mr-2 h-4 w-4" /> Thêm tài khoản đầu tiên
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tài khoản</TableHead>
                  <TableHead>Loại</TableHead>
                  <TableHead className="text-right">Số dư hiện tại</TableHead>
                  <TableHead>Ngày mở</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const Icon = TYPE_ICONS[row.account_type];
                  return (
                    <TableRow key={row.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <div className="rounded-lg bg-slate-100 p-2">
                            <Icon className="h-4 w-4 text-slate-500" />
                          </div>
                          <div>
                            <p className="font-medium text-slate-900">{row.name}</p>
                            <p className="text-xs text-slate-500">
                              {row.institution}
                              {row.account_number ? ` · ••••${row.account_number.slice(-4)}` : ''}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{ACCOUNT_TYPE_LABELS[row.account_type]}</Badge>
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {balancesVisible ? formatVND(row.balance) : '••••••'}
                      </TableCell>
                      <TableCell className="text-slate-500">{formatDateVN(row.opened_date)}</TableCell>
                      <TableCell>
                        {row.is_active ? (
                          <Badge className="bg-emerald-50 text-emerald-700 hover:bg-emerald-50">
                            Đang dùng
                          </Badge>
                        ) : (
                          <Badge variant="secondary">Ngừng sử dụng</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => openEdit(row)}>
                              <Pencil className="mr-2 h-4 w-4" /> Chỉnh sửa
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className={row.is_active ? 'text-amber-600' : 'text-emerald-600'}
                              onClick={() => setDeactivateRow(row)}
                            >
                              {row.is_active ? (
                                <>
                                  <PauseCircle className="mr-2 h-4 w-4" /> Ngừng sử dụng
                                </>
                              ) : (
                                <>
                                  <PlayCircle className="mr-2 h-4 w-4" /> Kích hoạt lại
                                </>
                              )}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Create / edit dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={saveAccount}>
            <DialogHeader>
              <DialogTitle>{form.id ? 'Chỉnh sửa tài khoản' : 'Thêm tài khoản mới'}</DialogTitle>
              <DialogDescription>
                Số dư hiện tại được tính từ sổ kế toán, không thể sửa trực tiếp.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="acc-name">Tên tài khoản *</Label>
                <Input
                  id="acc-name"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="VD: Vietcombank - Tiết kiệm"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Loại tài khoản *</Label>
                  <Select
                    value={form.account_type}
                    onValueChange={(v) => setForm({ ...form, account_type: v as AccountType })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="acc-opened">Ngày mở</Label>
                  <Input
                    id="acc-opened"
                    type="date"
                    value={form.opened_date}
                    onChange={(e) => setForm({ ...form, opened_date: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="acc-inst">Ngân hàng / Tổ chức</Label>
                  <Input
                    id="acc-inst"
                    value={form.institution}
                    onChange={(e) => setForm({ ...form, institution: e.target.value })}
                    placeholder="VD: Vietcombank"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="acc-num">Số tài khoản</Label>
                  <Input
                    id="acc-num"
                    value={form.account_number}
                    onChange={(e) => setForm({ ...form, account_number: e.target.value })}
                    placeholder="Bị ẩn khi hiển thị"
                  />
                </div>
              </div>
              {!form.id && (
                <div className="space-y-2">
                  <Label htmlFor="acc-balance">Số dư đầu kỳ</Label>
                  <Input
                    id="acc-balance"
                    inputMode="numeric"
                    value={form.opening_balance}
                    onChange={(e) => setForm({ ...form, opening_balance: formatMoneyInput(e.target.value) })}
                    placeholder="0"
                  />
                  <p className="text-xs text-slate-500">
                    Chỉ đặt được khi tạo mới. Sau đó mọi thay đổi số dư phải qua nghiệp vụ điều chỉnh.
                  </p>
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="acc-note">Ghi chú</Label>
                <Textarea
                  id="acc-note"
                  rows={2}
                  value={form.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <p className="text-sm font-medium">Đang hoạt động</p>
                  <p className="text-xs text-slate-500">Tài khoản ngừng hoạt động không hiển thị ở giao dịch mới</p>
                </div>
                <Switch
                  checked={form.is_active}
                  onCheckedChange={(v) => setForm({ ...form, is_active: v })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={saving} className="bg-emerald-600 hover:bg-emerald-700">
                {form.id ? 'Lưu thay đổi' : 'Thêm tài khoản'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Transfer dialog */}
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={submitTransfer}>
            <DialogHeader>
              <DialogTitle>Chuyển tiền nội bộ</DialogTitle>
              <DialogDescription>
                Ghi sổ kép: Nợ tài khoản đích, Có tài khoản nguồn. Không tính vào thu nhập hay chi phí.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="space-y-2">
                <Label>Từ tài khoản *</Label>
                <Select value={transfer.fromId} onValueChange={(v) => setTransfer({ ...transfer, fromId: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder="Chọn tài khoản nguồn" />
                  </SelectTrigger>
                  <SelectContent>
                    {rows
                      .filter((r) => r.is_active)
                      .map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.name} ({balancesVisible ? formatVND(r.balance) : '••••••'})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Đến tài khoản *</Label>
                <Select value={transfer.toId} onValueChange={(v) => setTransfer({ ...transfer, toId: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder="Chọn tài khoản đích" />
                  </SelectTrigger>
                  <SelectContent>
                    {rows
                      .filter((r) => r.is_active && r.id !== transfer.fromId)
                      .map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="tf-amount">Số tiền *</Label>
                  <Input
                    id="tf-amount"
                    required
                    inputMode="numeric"
                    value={transfer.amount}
                    onChange={(e) => setTransfer({ ...transfer, amount: formatMoneyInput(e.target.value) })}
                    placeholder="0"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="tf-date">Ngày chuyển</Label>
                  <Input
                    id="tf-date"
                    type="date"
                    value={transfer.date}
                    onChange={(e) => setTransfer({ ...transfer, date: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="tf-note">Nội dung</Label>
                <Input
                  id="tf-note"
                  value={transfer.note}
                  onChange={(e) => setTransfer({ ...transfer, note: e.target.value })}
                  placeholder="VD: Chuyển sang tiền mặt"
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTransferOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" disabled={saving} className="bg-emerald-600 hover:bg-emerald-700">
                Ghi sổ chuyển tiền
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deactivate confirm */}
      <AlertDialog open={deactivateRow !== null} onOpenChange={(o) => !o && setDeactivateRow(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deactivateRow?.is_active ? 'Ngừng sử dụng tài khoản?' : 'Kích hoạt lại tài khoản?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deactivateRow?.is_active
                ? `Tài khoản "${deactivateRow?.name}" sẽ không xuất hiện khi tạo giao dịch mới. Số dư và lịch sử được giữ nguyên.`
                : `Tài khoản "${deactivateRow?.name}" sẽ được hiển thị trở lại khi tạo giao dịch.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deactivateRow && toggleActive(deactivateRow)}
              className={
                deactivateRow?.is_active
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }
            >
              Xác nhận
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
