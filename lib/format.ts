const VND_FORMATTER = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

const NUMBER_FORMATTER = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 0,
});

export function formatVND(amount: number | string | null | undefined): string {
  const n = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (n === null || n === undefined || Number.isNaN(n)) return '0 ₫';
  return VND_FORMATTER.format(n);
}

export function formatNumber(value: number | string | null | undefined): string {
  const n = typeof value === 'string' ? parseFloat(value) : value;
  if (n === null || n === undefined || Number.isNaN(n)) return '0';
  return NUMBER_FORMATTER.format(n);
}

export function formatDateVN(date: string | Date | null | undefined): string {
  if (!date) return '';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatPercent(ratio: number): string {
  return `${(ratio * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
}

export function parseAmountInput(raw: string): number | null {
  const cleaned = raw.replace(/[^\d-]/g, '');
  if (!cleaned || cleaned === '-') return null;
  const n = Number(cleaned);
  return Number.isNaN(n) ? null : n;
}

export function formatMoneyInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('vi-VN', { maximumFractionDigits: 0 });
}

export function txCode(type: string, seq: number, date: string): string {
  const prefix =
    type === 'income' ? 'PT' : type === 'expense' ? 'CT' : type === 'transfer' ? 'CK' : 'ĐC';
  return `${prefix}-${date.replace(/-/g, '').slice(2)}-${String(seq).padStart(4, '0')}`;
}
