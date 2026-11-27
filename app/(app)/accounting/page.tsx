'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/db/client';
import { formatVND, formatDateVN } from '@/lib/format';
import type { ChartOfAccount, JournalEntry, JournalLine } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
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
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Undo2,
  Scale,
} from 'lucide-react';

const PAGE_SIZE = 15;

type EntryWithLines = JournalEntry & { journal_lines: JournalLine[] };

type GlRow = {
  id: string;
  code: string;
  name: string;
  group_type: string;
  balance: number;
};

const GROUP_LABELS: Record<string, string> = {
  asset: 'Tài sản',
  liability: 'Nợ phải trả',
  equity: 'Vốn chủ sở hữu',
  income: 'Thu nhập',
  expense: 'Chi phí',
};

export default function AccountingPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState('journal');

  // shared filters
  const [fFrom, setFFrom] = useState('');
  const [fTo, setFTo] = useState('');

  // journal state
  const [entries, setEntries] = useState<EntryWithLines[]>([]);
  const [entryCount, setEntryCount] = useState(0);
  const [page, setPage] = useState(0);
  const [loadingEntries, setLoadingEntries] = useState(true);

  // ledger state
  const [coa, setCoa] = useState<ChartOfAccount[]>([]);
  const [glBalances, setGlBalances] = useState<Map<string, number>>(new Map());
  const [glOpeningBalances, setGlOpeningBalances] = useState<Map<string, number>>(new Map());
  const [selectedGl, setSelectedGl] = useState('all');
  const [detailLines, setDetailLines] = useState<
    { entry_id: string; entry_no: string; entry_date: string; description: string; dc: string; amount: number; status: string }[]
  >([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // reversal dialog
  const [reversalEntry, setReversalEntry] = useState<EntryWithLines | null>(null);
  const [reversing, setReversing] = useState(false);

  const loadJournal = useCallback(async () => {
    setLoadingEntries(true);
    const db = createClient();
    let query = db
      .from('journal_entries')
      .select('*, journal_lines(*)', { count: 'exact' })
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (fFrom) query = query.gte('entry_date', fFrom);
    if (fTo) query = query.lte('entry_date', fTo);

    const res = await query;
    if (res.error) {
      toast({ title: 'Lỗi', description: 'Không tải được nhật ký.', variant: 'destructive' });
      setEntries([]);
    } else {
      setEntries(res.data ?? []);
      setEntryCount(res.count ?? 0);
    }
    setLoadingEntries(false);
  }, [page, fFrom, fTo, toast]);

  const loadLedger = useCallback(async () => {
    const db = createClient();
    const [coaRes, balRes] = await Promise.all([
      db.from('chart_of_accounts').select('*').order('code'),
      db.from('v_gl_balances').select('id, balance, opening_balance'),
    ]);
    setCoa(coaRes.data ?? []);
    setGlBalances(new Map((balRes.data ?? []).map((r: any) => [r.id, Number(r.balance)])));
    setGlOpeningBalances(new Map((balRes.data ?? []).map((r: any) => [r.id, Number(r.opening_balance)])));
  }, []);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  useEffect(() => {
    loadJournal();
  }, [loadJournal]);

  useEffect(() => {
    setPage(0);
  }, [fFrom, fTo]);

  // sổ chi tiết: lines of one GL account with entry info
  const loadDetail = useCallback(
    async (accountId: string) => {
      setLoadingDetail(true);
      const db = createClient();
      let query = db
        .from('journal_lines')
        .select('entry_id, dc, amount, journal_entries(entry_no, entry_date, description, status)')
        .eq('account_id', accountId)
        .order('entry_id');
      const res = await query;
      type DetailRow = {
        entry_id: string;
        dc: string;
        amount: number;
        journal_entries: { entry_no: string; entry_date: string; description: string; status: string } | null;
      };
      let rows: DetailRow[] = (res.data as unknown as DetailRow[]) ?? [];
      // date filter + sort by entry date
      if (fFrom) rows = rows.filter((r) => r.journal_entries && r.journal_entries.entry_date >= fFrom);
      if (fTo) rows = rows.filter((r) => r.journal_entries && r.journal_entries.entry_date <= fTo);
      rows.sort((a, b) =>
        (a.journal_entries?.entry_date ?? '') < (b.journal_entries?.entry_date ?? '') ? -1 : 1
      );

      const mapped = rows.map((r) => ({
        entry_id: r.entry_id,
        entry_no: r.journal_entries?.entry_no ?? '',
        entry_date: r.journal_entries?.entry_date ?? '',
        description: r.journal_entries?.description ?? '',
        dc: r.dc,
        amount: r.amount,
        status: r.journal_entries?.status ?? 'posted',
      }));
      setDetailLines(mapped);
      setLoadingDetail(false);
    },
    [fFrom, fTo]
  );

  useEffect(() => {
    if (selectedGl !== 'all') {
      loadDetail(selectedGl);
    } else {
      setDetailLines([]);
    }
  }, [selectedGl, loadDetail]);

  async function reverseEntry() {
    if (!reversalEntry) return;
    setReversing(true);
    const db = createClient();
    const { error } = await db.rpc('reverse_journal_entry', {
      p_entry_id: reversalEntry.id,
    });
    setReversing(false);
    if (error) {
      toast({
        title: 'Không đảo được bút toán',
        description: error.message.includes('PERIOD_CLOSED')
          ? 'Kỳ kế toán đã khóa sổ.'
          : 'Vui lòng thử lại.',
        variant: 'destructive',
      });
      return;
    }
    toast({ title: 'Đã đảo bút toán', description: 'Bút toán mới với dấu ngược đã được ghi sổ.' });
    setReversalEntry(null);
    loadJournal();
    loadLedger();
  }

  const totalPages = Math.max(1, Math.ceil(entryCount / PAGE_SIZE));

  const groupedCoa = useMemo(() => {
    const groups: Record<string, ChartOfAccount[]> = {};
    for (const acc of coa) {
      if (!groups[acc.group_type]) groups[acc.group_type] = [];
      groups[acc.group_type].push(acc);
    }
    return groups;
  }, [coa]);

  const selectedGlAccount = coa.find((a) => a.id === selectedGl);
  const detailTotals = useMemo(() => {
    let debit = 0;
    let credit = 0;
    for (const l of detailLines) {
      if (l.status === 'reversed') continue;
      if (l.dc === 'debit') debit += l.amount;
      else credit += l.amount;
    }
    return { debit, credit };
  }, [detailLines]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Kế toán</h1>
        <p className="text-sm text-slate-500">
          Sổ kế toán kép: mọi giao dịch đều ghi Nợ/Có cân đối, truy vết được toàn bộ lịch sử
        </p>
      </div>

      {/* date range filter */}
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="space-y-1">
            <Label className="text-xs text-slate-500">Từ ngày</Label>
            <Input type="date" className="w-36" value={fFrom} onChange={(e) => setFFrom(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-slate-500">Đến ngày</Label>
            <Input type="date" className="w-36" value={fTo} onChange={(e) => setFTo(e.target.value)} />
          </div>
          {(fFrom || fTo) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setFFrom('');
                setFTo('');
              }}
            >
              Xóa lọc
            </Button>
          )}
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="journal">Nhật ký chung</TabsTrigger>
          <TabsTrigger value="ledger">Sổ cái</TabsTrigger>
        </TabsList>

        {/* ================= Nhật ký chung ================= */}
        <TabsContent value="journal" className="space-y-4">
          {loadingEntries ? (
            <Skeleton className="h-96" />
          ) : entries.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
                <BookOpen className="h-12 w-12 text-slate-300" />
                <p className="font-medium text-slate-600">Chưa có bút toán nào</p>
                <p className="max-w-sm text-sm text-slate-500">
                  Mỗi giao dịch thu/chi/chuyển tiền sẽ tự động tạo một bút toán cân đối tại đây.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              {entries.map((entry) => {
                const debit = entry.journal_lines
                  .filter((l) => l.dc === 'debit')
                  .reduce((s, l) => s + Number(l.amount), 0);
                return (
                  <Card key={entry.id}>
                    <CardHeader className="flex-row items-center justify-between pb-2">
                      <div className="flex items-center gap-3">
                        <CardTitle className="text-sm font-semibold text-slate-900">
                          {entry.entry_no}
                        </CardTitle>
                        <span className="text-xs text-slate-500">{formatDateVN(entry.entry_date)}</span>
                        {entry.status === 'reversed' && (
                          <Badge variant="secondary">
                            <Undo2 className="mr-1 h-3 w-3" /> Đã đảo
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold tabular-nums text-slate-900">
                          {formatVND(debit)}
                        </span>
                        {entry.status === 'posted' && (
                          <Button variant="ghost" size="sm" onClick={() => setReversalEntry(entry)}>
                            <Undo2 className="mr-1 h-3.5 w-3.5" /> Đảo bút toán
                          </Button>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent className="p-0 pb-4">
                      <p className="px-6 pb-2 text-sm text-slate-600">{entry.description}</p>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="pl-6">Tài khoản</TableHead>
                            <TableHead className="text-right">Nợ</TableHead>
                            <TableHead className="text-right">Có</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {entry.journal_lines
                            .sort((a, b) => a.line_no - b.line_no)
                            .map((line) => {
                              const gl = coa.find((a) => a.id === line.account_id);
                              return (
                                <TableRow key={line.id}>
                                  <TableCell className="pl-6">
                                    <span className="text-sm text-slate-700">
                                      <span className="font-mono text-xs text-slate-400">{gl?.code}</span>{' '}
                                      {gl?.name ?? '—'}
                                    </span>
                                  </TableCell>
                                  <TableCell className="text-right tabular-nums">
                                    {line.dc === 'debit' ? formatVND(line.amount) : ''}
                                  </TableCell>
                                  <TableCell className="text-right tabular-nums">
                                    {line.dc === 'credit' ? formatVND(line.amount) : ''}
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>
                );
              })}

              {totalPages > 1 && (
                <div className="flex items-center justify-between">
                  <p className="text-sm text-slate-500">
                    Trang {page + 1}/{totalPages} · {entryCount} bút toán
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
            </>
          )}
        </TabsContent>

        {/* ================= Sổ cái ================= */}
        <TabsContent value="ledger" className="space-y-4">
          <Card>
            <CardContent className="p-4">
              <div className="space-y-2">
                <Label className="text-xs text-slate-500">Tài khoản kế toán</Label>
                <Select value={selectedGl} onValueChange={setSelectedGl}>
                  <SelectTrigger className="max-w-md">
                    <SelectValue placeholder="Chọn tài khoản để xem sổ chi tiết" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">— Danh sách số dư tất cả tài khoản —</SelectItem>
                    {Object.entries(GROUP_LABELS).map(([group, label]) => (
                      <div key={group}>
                        <p className="px-2 pt-2 text-xs font-semibold text-slate-400">{label}</p>
                        {(groupedCoa[group] ?? []).map((acc) => (
                          <SelectItem key={acc.id} value={acc.id}>
                            {acc.code} - {acc.name}
                          </SelectItem>
                        ))}
                      </div>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {selectedGl === 'all' ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Số dư các tài khoản</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {coa.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-12 text-center">
                    <Inbox className="h-10 w-10 text-slate-300" />
                    <p className="text-sm text-slate-500">Chưa có dữ liệu.</p>
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Mã</TableHead>
                        <TableHead>Tài khoản</TableHead>
                        <TableHead>Nhóm</TableHead>
                        <TableHead className="text-right">Số dư</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {Object.entries(GROUP_LABELS).map(([group, label]) =>
                        (groupedCoa[group] ?? [])
                          .filter((acc) => glBalances.get(acc.id) !== undefined && glBalances.get(acc.id) !== 0)
                          .map((acc) => (
                            <TableRow
                              key={acc.id}
                              className="cursor-pointer"
                              onClick={() => setSelectedGl(acc.id)}
                            >
                              <TableCell className="font-mono text-xs text-slate-500">{acc.code}</TableCell>
                              <TableCell className="font-medium text-slate-900">{acc.name}</TableCell>
                              <TableCell>
                                <Badge variant="secondary">{label}</Badge>
                              </TableCell>
                              <TableCell
                                className={`text-right font-semibold tabular-nums ${
                                  Number(glBalances.get(acc.id)) < 0 ? 'text-rose-600' : 'text-slate-900'
                                }`}
                              >
                                {formatVND(glBalances.get(acc.id) ?? 0)}
                              </TableCell>
                            </TableRow>
                          ))
                      )}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle className="text-base">
                  {selectedGlAccount?.code} - {selectedGlAccount?.name}
                </CardTitle>
                <Button variant="ghost" size="sm" onClick={() => setSelectedGl('all')}>
                  ← Danh sách tài khoản
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                {selectedGlAccount && <div className="flex flex-wrap gap-x-6 gap-y-1 border-b bg-slate-50 px-4 py-3 text-sm">
                  <span>Số dư đầu kỳ: <strong>{formatVND(glOpeningBalances.get(selectedGlAccount.id) ?? 0)}</strong></span>
                  <span>Số dư hiện tại: <strong>{formatVND(glBalances.get(selectedGlAccount.id) ?? 0)}</strong></span>
                </div>}
                {loadingDetail ? (
                  <Skeleton className="m-4 h-72" />
                ) : detailLines.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-12 text-center">
                    <Inbox className="h-10 w-10 text-slate-300" />
                    <p className="text-sm text-slate-500">Tài khoản này chưa có phát sinh.</p>
                  </div>
                ) : (
                  <>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Chứng từ</TableHead>
                          <TableHead>Ngày</TableHead>
                          <TableHead>Diễn giải</TableHead>
                          <TableHead className="text-right">Nợ</TableHead>
                          <TableHead className="text-right">Có</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {detailLines.map((l, i) => (
                          <TableRow key={`${l.entry_id}-${i}`} className={l.status === 'reversed' ? 'opacity-40' : ''}>
                            <TableCell className="font-mono text-xs">{l.entry_no}</TableCell>
                            <TableCell className="whitespace-nowrap text-slate-500">
                              {formatDateVN(l.entry_date)}
                            </TableCell>
                            <TableCell className="max-w-[300px] truncate text-slate-700">
                              {l.description}
                              {l.status === 'reversed' && ' (đã đảo)'}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {l.dc === 'debit' ? formatVND(l.amount) : ''}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {l.dc === 'credit' ? formatVND(l.amount) : ''}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    <div className="flex items-center justify-end gap-6 border-t bg-slate-50 px-4 py-3 text-sm">
                      <span className="flex items-center gap-1.5 text-slate-500">
                        <Scale className="h-4 w-4" />
                        Tổng Nợ: <strong className="tabular-nums text-slate-900">{formatVND(detailTotals.debit)}</strong>
                      </span>
                      <span className="text-slate-500">
                        Tổng Có: <strong className="tabular-nums text-slate-900">{formatVND(detailTotals.credit)}</strong>
                      </span>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Reversal confirm */}
      <Dialog open={reversalEntry !== null} onOpenChange={(o) => !o && setReversalEntry(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Đảo bút toán {reversalEntry?.entry_no}?</DialogTitle>
            <DialogDescription>
              Hệ thống sẽ tạo một bút toán mới với các dòng Nợ/Có đảo dấu, và đánh dấu bút toán gốc là
              &quot;Đã đảo&quot;. Bút toán gốc được giữ nguyên để phục vụ kiểm toán - không thể xóa trực tiếp.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReversalEntry(null)}>
              Hủy
            </Button>
            <Button onClick={reverseEntry} disabled={reversing} className="bg-amber-600 hover:bg-amber-700">
              <Undo2 className="mr-2 h-4 w-4" /> Xác nhận đảo bút toán
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
