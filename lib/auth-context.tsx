'use client';

import { createContext, useContext } from 'react';
type User = { id: string; email: string };

type AuthContextType = { user: User };

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({
  user,
  children,
}: {
  user: User;
  children: React.ReactNode;
}) {
  return <AuthContext.Provider value={{ user }}>{children}</AuthContext.Provider>;
}

export function useAuthUser(): User {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuthUser must be used inside AuthProvider');
  return ctx.user;
}
