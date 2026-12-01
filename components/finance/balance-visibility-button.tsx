'use client';

import { Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function BalanceVisibilityButton({ visible, onToggle }: {
  visible: boolean;
  onToggle: () => void;
}) {
  return <Button type="button" variant="outline" size="sm" onClick={onToggle}
    aria-label={visible ? 'Ẩn số dư' : 'Hiện số dư'} aria-pressed={visible}>
    {visible ? <EyeOff className="mr-2 h-4 w-4" /> : <Eye className="mr-2 h-4 w-4" />}
    {visible ? 'Ẩn số dư' : 'Hiện số dư'}
  </Button>;
}
