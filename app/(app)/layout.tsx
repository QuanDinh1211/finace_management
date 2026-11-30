'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/db/client';
import { AuthProvider } from '@/lib/auth-context';
import { Loader2, LogOut, Building2, ReceiptText, Users, ListTree, HandCoins, BarChart3, LockKeyhole } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
const NAV_ITEMS = [
  { href: '/business/vouchers', label: 'Chứng từ', icon: ReceiptText },
  { href: '/business/partners', label: 'Khách hàng & NCC', icon: Users },
  { href: '/business/receivables', label: 'Công nợ', icon: HandCoins },
  { href: '/business/accounts', label: 'Hệ thống tài khoản', icon: ListTree },
  { href: '/business/trial', label: 'Báo cáo phát sinh', icon: BarChart3 },
  { href: '/business/periods', label: 'Khóa sổ', icon: LockKeyhole },
  { href: '/business/profile', label: 'Doanh nghiệp', icon: Building2 },
];

export default function AppLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<null | { id: string; email: string }>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const db = createClient();
    db.auth.getSession().then(({ data }) => {
      if (!data.session) {
        router.replace('/login');
      } else {
        setUser(data.session.user);
        setChecking(false);
      }
    });

    const { data: sub } = db.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') router.replace('/login');
      if (session) { setUser(session.user); setChecking(false); }
    });
    return () => sub.subscription.unsubscribe();
  }, [router]);

  async function signOut() {
    const db = createClient();
    await db.auth.signOut();
    router.replace('/login');
  }

  if (checking || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
      </div>
    );
  }

  const initials = (user.email ?? 'U').slice(0, 2).toUpperCase();

  return (
    <AuthProvider user={user}>
      <div className="flex min-h-screen bg-slate-50">
        {/* Sidebar */}
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r bg-white md:flex">
          <div className="flex h-16 items-center gap-2.5 border-b px-5">
            <div className="rounded-lg bg-emerald-500 p-1.5">
              <Building2 className="h-4 w-4 text-white" />
            </div>
            <span className="font-semibold text-slate-900">Kế toán Doanh nghiệp</span>
          </div>
          <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href || pathname.startsWith(item.href + '/');
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                    active
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  )}
                >
                  <item.icon className={cn('h-4 w-4', active ? 'text-emerald-600' : 'text-slate-400')} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="border-t p-3 text-xs text-slate-400">Kỳ tài chính: {new Date().getFullYear()}</div>
        </aside>

        {/* Main */}
        <div className="flex min-h-screen flex-1 flex-col md:pl-60">
          <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b bg-white/95 px-4 backdrop-blur md:px-8">
            <div className="flex items-center gap-2 md:hidden">
              <div className="rounded-md bg-emerald-500 p-1.5">
                <Building2 className="h-4 w-4 text-white" />
              </div>
              <span className="font-semibold">Kế toán DN</span>
            </div>
            <div className="hidden text-sm text-slate-500 md:block">
              {NAV_ITEMS.find((i) => pathname === i.href || pathname.startsWith(i.href + '/'))?.label ?? ''}
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-2 rounded-full outline-none ring-emerald-500 focus:ring-2">
                  <Avatar className="h-8 w-8">
                    <AvatarFallback className="bg-emerald-100 text-xs font-semibold text-emerald-700">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="truncate">{user.email}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/business/profile">Doanh nghiệp</Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={signOut} className="text-red-600">
                  <LogOut className="mr-2 h-4 w-4" /> Đăng xuất
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </header>

          {/* Mobile nav */}
          <nav className="flex gap-1 overflow-x-auto border-b bg-white px-2 py-2 md:hidden">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium',
                    active ? 'bg-emerald-50 text-emerald-700' : 'text-slate-600'
                  )}
                >
                  <item.icon className="h-3.5 w-3.5" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <main className="flex-1 p-4 md:p-8">{children}</main>
        </div>
      </div>
    </AuthProvider>
  );
}
