'use client';
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/db/client';
import { formatVND } from '@/lib/format';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Flow = { month: string; income: number; expense: number };
type Balance = { code: string; name: string; group_type: string; balance: number };
export default function ReportsPage() {
  const [flows, setFlows] = useState<Flow[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => { const client = createClient(); void Promise.all([
    client.from('v_monthly_flow').select('month, income, expense').order('month', { ascending: false }).limit(12),
    client.from('v_gl_balances').select('code, name, group_type, balance').order('code'),
  ]).then(([flow, gl]) => { if (flow.error || gl.error) setError(flow.error?.message ?? gl.error?.message ?? 'Không tải được báo cáo'); else { setFlows(flow.data ?? []); setBalances(gl.data ?? []); } setLoading(false); }); }, []);
  const totals = useMemo(() => flows.reduce((a, x) => ({ income: a.income + Number(x.income), expense: a.expense + Number(x.expense) }), { income: 0, expense: 0 }), [flows]);
  if (loading) return <p className="text-sm text-slate-500">Đang tải báo cáo...</p>;
  if (error) return <p className="text-sm text-red-600">{error}</p>;
  return <div className="space-y-6"><div><h1 className="text-2xl font-bold">Báo cáo</h1><p className="text-sm text-slate-500">Dòng tiền 12 tháng gần nhất và số dư sổ cái.</p></div><div className="grid gap-4 sm:grid-cols-3">{[['Tổng thu', totals.income], ['Tổng chi', totals.expense], ['Chênh lệch', totals.income - totals.expense]].map(([label, value]) => <Card key={label}><CardContent className="p-5"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-xl font-semibold">{formatVND(value as number)}</p></CardContent></Card>)}</div><Card><CardHeader><CardTitle>Dòng tiền theo tháng</CardTitle></CardHeader><CardContent>{flows.length ? <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Tháng</TableHead><TableHead className="text-right">Thu</TableHead><TableHead className="text-right">Chi</TableHead><TableHead className="text-right">Chênh lệch</TableHead></TableRow></TableHeader><TableBody>{flows.map(x => <TableRow key={x.month}><TableCell>{x.month}</TableCell><TableCell className="text-right">{formatVND(x.income)}</TableCell><TableCell className="text-right">{formatVND(x.expense)}</TableCell><TableCell className="text-right">{formatVND(Number(x.income) - Number(x.expense))}</TableCell></TableRow>)}</TableBody></Table></div> : <p className="text-sm text-slate-500">Chưa có giao dịch để lập báo cáo.</p>}</CardContent></Card><Card><CardHeader><CardTitle>Số dư sổ cái</CardTitle></CardHeader><CardContent><div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Mã</TableHead><TableHead>Tài khoản</TableHead><TableHead>Nhóm</TableHead><TableHead className="text-right">Số dư</TableHead></TableRow></TableHeader><TableBody>{balances.filter(x => Number(x.balance) !== 0).map(x => <TableRow key={x.code}><TableCell>{x.code}</TableCell><TableCell>{x.name}</TableCell><TableCell>{x.group_type}</TableCell><TableCell className="text-right">{formatVND(x.balance)}</TableCell></TableRow>)}</TableBody></Table></div></CardContent></Card></div>;
}
