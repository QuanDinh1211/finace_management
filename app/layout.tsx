import './globals.css';
import type { Metadata } from 'next';
import { Toaster } from '@/components/ui/toaster';

export const metadata: Metadata = {
  title: 'Tài Chính Pro - Quản lý tài chính cá nhân',
  description: 'Hệ thống quản lý tài chính cá nhân với kế toán kép chuẩn mực',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi">
      <body className="font-sans">{children}<Toaster /></body>
    </html>
  );
}
