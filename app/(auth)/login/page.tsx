'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/db/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Wallet, Loader2, ShieldCheck, BarChart3, Landmark } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const [loading, setLoading] = useState<'login' | 'signup' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    const db = createClient();
    db.auth.getSession().then(({ data }) => {
      if (data.session) router.replace('/dashboard');
    });
  }, [router]);

  async function handleAuth(e: React.FormEvent<HTMLFormElement>, mode: 'login' | 'signup') {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(mode);

    const fd = new FormData(e.currentTarget);
    const email = String(fd.get('email') ?? '').trim();
    const password = String(fd.get('password') ?? '');

    const db = createClient();
    const { error: authError } =
      mode === 'login'
        ? await db.auth.signInWithPassword({ email, password })
        : await db.auth.signUp({ email, password });

    setLoading(null);

    if (authError) {
      const msg = authError.message;
      setError(
        msg.includes('already registered')
          ? 'Email này đã được đăng ký. Vui lòng đăng nhập.'
          : msg.includes('Invalid login')
            ? 'Email hoặc mật khẩu không đúng.'
            : msg.includes('password')
              ? 'Mật khẩu phải có ít nhất 6 ký tự.'
              : `Đã xảy ra lỗi: ${msg}`
      );
      return;
    }

    if (mode === 'signup') {
      // Email confirmation is off: a session is created immediately and the
      // onboarding trigger has seeded the chart of accounts + categories.
      setInfo('Tạo tài khoản thành công! Đang chuyển đến tổng quan...');
      router.replace('/dashboard');
      router.refresh();
    } else {
      router.replace('/dashboard');
      router.refresh();
    }
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Brand panel */}
      <div className="hidden w-1/2 flex-col justify-between bg-slate-900 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-emerald-500 p-2">
            <Wallet className="h-6 w-6 text-white" />
          </div>
          <span className="text-xl font-semibold">Tài Chính Pro</span>
        </div>
        <div className="space-y-8">
          <h1 className="text-4xl font-bold leading-tight">
            Hệ thống quản lý tài chính cá nhân chuyên nghiệp
          </h1>
          <p className="text-lg text-slate-300">
            Kế toán kép chuẩn mực, báo cáo chính xác đến từng đồng.
          </p>
          <div className="space-y-5">
            {[
              { icon: Landmark, text: 'Quản lý tài khoản ngân hàng, ví điện tử, tiền mặt' },
              { icon: BarChart3, text: 'Dashboard và báo cáo tài chính theo thời gian thực' },
              { icon: ShieldCheck, text: 'Sổ cái kép an toàn, mọi thay đổi đều được kiểm soát' },
            ].map((item, i) => (
              <div key={i} className="flex items-start gap-3">
                <div className="mt-0.5 rounded-md bg-slate-800 p-2">
                  <item.icon className="h-4 w-4 text-emerald-400" />
                </div>
                <span className="text-slate-200">{item.text}</span>
              </div>
            ))}
          </div>
        </div>
        <p className="text-sm text-slate-400">Đơn vị tiền tệ: VND · Múi giờ: Asia/Ho_Chi_Minh</p>
      </div>

      {/* Auth form */}
      <div className="flex flex-1 items-center justify-center p-6">
        <Card className="w-full max-w-md border-none shadow-lg">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 rounded-lg bg-emerald-500 p-2 lg:hidden">
              <Wallet className="h-6 w-6 text-white" />
            </div>
            <CardTitle className="text-2xl">Chào mừng trở lại</CardTitle>
            <CardDescription>Đăng nhập hoặc tạo tài khoản để bắt đầu</CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="login">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="login">Đăng nhập</TabsTrigger>
                <TabsTrigger value="signup">Đăng ký</TabsTrigger>
              </TabsList>

              {(['login', 'signup'] as const).map((mode) => (
                <TabsContent key={mode} value={mode}>
                  <form onSubmit={(e) => handleAuth(e, mode)} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor={`${mode}-email`}>Email</Label>
                      <Input
                        id={`${mode}-email`}
                        name="email"
                        type="email"
                        required
                        placeholder="ban@example.com"
                        autoComplete="email"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`${mode}-password`}>Mật khẩu</Label>
                      <Input
                        id={`${mode}-password`}
                        name="password"
                        type="password"
                        required
                        minLength={6}
                        placeholder="Ít nhất 6 ký tự"
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      />
                    </div>
                    {error && (
                      <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
                    )}
                    {info && (
                      <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                        {info}
                      </p>
                    )}
                    <Button type="submit" className="w-full" disabled={loading !== null}>
                      {loading === mode && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      {mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
                    </Button>
                  </form>
                </TabsContent>
              ))}
            </Tabs>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
