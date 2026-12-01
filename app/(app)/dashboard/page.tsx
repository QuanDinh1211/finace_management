'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/db/client';
import { formatVND, formatPercent } from '@/lib/format';
import type { FinancialAccount } from '@/lib/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import BalanceVisibilityButton from '@/components/finance/balance-visibility-button';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as ReTooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  Legend,
} from 'recharts';
import {
  Wallet,
  CreditCard,
  TrendingUp,
  TrendingDown,
  ArrowDownUp,
  PieChart as PieIcon,
  Landmark,
  ArrowRight,
} from 'lucide-react';

const CHART_COLORS = ['#059669', '#0ea5e9', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6', '#f97316', '#64748b'];

type MonthlyFlow = { month: string; income: number; expense: number };

export default function DashboardPage() {
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [balances, setBalances] = useState<Map<string, number>>(new Map());
  const [monthly, setMonthly] = useState<MonthlyFlow[]>([]);
  const [expenseByGl, setExpenseByGl] = useState<{ name: string; value: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [balancesVisible, setBalancesVisible] = useState(false);

  useEffect(() => {
    const db = createClient();

    (async () => {
      const [accountsRes, monthlyRes, glRes, accountBalRes] = await Promise.all([
        db.from('financial_accounts').select('*').order('created_at'),
        db.from('v_monthly_flow').select('*').order('month'),
        db.from('v_gl_balances').select('code, name, group_type, balance'),
        db.from('v_account_balances').select('id, balance'),
      ]);

      if (accountsRes.data) setAccounts(accountsRes.data);
      if (monthlyRes.data) setMonthly(monthlyRes.data);

      if (accountBalRes.data) setBalances(new Map(accountBalRes.data.map((r: any) => [r.id, Number(r.balance)])));

      // Expense structure from GL expense accounts (6xx) with movement
      if (glRes.data) {
        const expenses = glRes.data
          .filter((r: any) => r.group_type === 'expense' && Number(r.balance) !== 0)
          .map((r: any) => ({ name: r.name, value: Number(r.balance) }));
        setExpenseByGl(expenses);
      }

      setLoading(false);
    })();
  }, []);

  const stats = useMemo(() => {
    const totalAsset = Array.from(balances.values())
      .filter((v) => v > 0)
      .reduce((s, v) => s + v, 0);
    const thisMonth = new Date().toISOString().slice(0, 7);
    const cur = monthly.find((m) => m.month === thisMonth);
    const income = cur?.income ?? 0;
    const expense = cur?.expense ?? 0;
    return {
      totalAsset,
      income,
      expense,
      netFlow: income - expense,
      savingRate: income > 0 ? (income - expense) / income : 0,
    };
  }, [balances, monthly]);

  const chartData = useMemo(
    () =>
      monthly.slice(-6).map((m) => ({
        month: m.month.slice(5) + '/' + m.month.slice(2, 4),
        'Thu nhập': m.income,
        'Chi phí': m.expense,
      })),
    [monthly]
  );

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tổng quan tài chính</h1>
          <p className="text-sm text-slate-500">
            Tháng {new Date().getMonth() + 1}/{new Date().getFullYear()} · Đơn vị: VND
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <BalanceVisibilityButton visible={balancesVisible} onToggle={() => setBalancesVisible(value => !value)} />
          <Button asChild className="bg-emerald-600 hover:bg-emerald-700">
            <Link href="/transactions">
              Thêm giao dịch <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        </div>
      </div>

      {/* Metric cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          icon={<Wallet className="h-5 w-5" />}
          label="Tổng tiền các tài khoản"
          value={balancesVisible ? formatVND(stats.totalAsset) : '••••••'}
          tone="emerald"
        />
        <MetricCard
          icon={<TrendingUp className="h-5 w-5" />}
          label="Thu nhập tháng này"
          value={formatVND(stats.income)}
          tone="sky"
        />
        <MetricCard
          icon={<TrendingDown className="h-5 w-5" />}
          label="Chi phí tháng này"
          value={formatVND(stats.expense)}
          tone="rose"
        />
        <MetricCard
          icon={<ArrowDownUp className="h-5 w-5" />}
          label="Dòng tiền thuần"
          value={formatVND(stats.netFlow)}
          tone={stats.netFlow >= 0 ? 'emerald' : 'rose'}
          hint={`Tỷ lệ tiết kiệm: ${formatPercent(stats.savingRate)}`}
        />
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Thu nhập - Chi phí 6 tháng</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            {chartData.length === 0 ? (
              <EmptyChart text="Chưa có dữ liệu kế toán. Thêm giao dịch đầu tiên để xem biểu đồ." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${(v / 1e6).toLocaleString('vi-VN')}tr`} />
                  <ReTooltip formatter={(v) => formatVND(Number(v))} />
                  <Legend />
                  <Bar dataKey="Thu nhập" fill="#059669" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Chi phí" fill="#ef4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <PieIcon className="h-4 w-4 text-slate-400" /> Cơ cấu chi tiêu
            </CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            {expenseByGl.length === 0 ? (
              <EmptyChart text="Chưa có chi phí nào được ghi nhận." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={expenseByGl}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={55}
                    outerRadius={90}
                    paddingAngle={2}
                  >
                    {expenseByGl.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <ReTooltip formatter={(v) => formatVND(Number(v))} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Accounts overview */}
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <Landmark className="h-4 w-4 text-slate-400" /> Tài khoản của tôi
          </CardTitle>
          <Button asChild variant="outline" size="sm">
            <Link href="/accounts">Quản lý tài khoản</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {accounts.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <CreditCard className="h-10 w-10 text-slate-300" />
              <p className="text-sm text-slate-500">
                Chưa có tài khoản nào. Thêm tài khoản đầu tiên để bắt đầu theo dõi.
              </p>
              <Button asChild className="bg-emerald-600 hover:bg-emerald-700">
                <Link href="/accounts">Thêm tài khoản</Link>
              </Button>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {accounts.slice(0, 6).map((acc) => (
                <div
                  key={acc.id}
                  className="rounded-lg border bg-slate-50/50 p-4 transition-shadow hover:shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-700">{acc.name}</span>
                    <CreditCard className="h-4 w-4 text-slate-400" />
                  </div>
                  <p className="mt-2 text-xl font-semibold tabular-nums text-slate-900">
                    {balancesVisible ? formatVND(balances.get(acc.id) ?? 0) : '••••••'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
  tone,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tone: 'emerald' | 'sky' | 'rose';
  hint?: string;
}) {
  const tones = {
    emerald: 'bg-emerald-50 text-emerald-600',
    sky: 'bg-sky-50 text-sky-600',
    rose: 'bg-rose-50 text-rose-600',
  };
  return (
    <Card>
      <CardContent className="flex items-start gap-4 p-5">
        <div className={`rounded-lg p-2.5 ${tones[tone]}`}>{icon}</div>
        <div className="min-w-0">
          <p className="text-xs text-slate-500">{label}</p>
          <p className="mt-1 truncate text-xl font-bold tabular-nums text-slate-900">{value}</p>
          {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

function EmptyChart({ text }: { text: string }) {
  return (
    <div className="flex h-full items-center justify-center text-sm text-slate-400">{text}</div>
  );
}
