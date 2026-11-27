import type { ChartOfAccount } from '@/lib/types';

export type JournalLineInput = {
  account_id: string;
  dc: 'debit' | 'credit';
  amount: number;
  description?: string;
};

/**
 * GL codes used by the default Vietnamese chart of accounts:
 *  111 cash, 112 bank, 113 e-wallet, 114 savings, 115 foreign currency,
 *  118 investment money, 422 retained earnings, 5xx income, 6xx expense.
 */
export const GL = {
  CASH: '111',
  BANK: '112',
  E_WALLET: '113',
  SAVINGS: '114',
  FOREIGN_CURRENCY: '115',
  INVESTMENT: '118',
  RETAINED: '422',
} as const;

export function glByWalletType(accountType: string): string {
  switch (accountType) {
    case 'cash':
      return GL.CASH;
    case 'bank':
      return GL.BANK;
    case 'e_wallet':
      return GL.E_WALLET;
    case 'savings':
      return GL.SAVINGS;
    case 'foreign_currency':
      return GL.FOREIGN_CURRENCY;
    case 'investment':
      return GL.INVESTMENT;
    default:
      return GL.CASH;
  }
}

/**
 * Default GL mapping for transaction categories (matches the seeded
 * Vietnamese chart). Custom categories fall back to 515 / 619.
 */
const CATEGORY_GL: Record<string, string> = {
  'Lương': '511',
  'Thưởng': '511',
  'Kinh doanh': '512',
  'Lãi đầu tư': '513',
  'Lãi gửi': '514',
  'Ăn uống': '611',
  'Sinh hoạt': '612',
  'Đi lại': '613',
  'Mua sắm': '614',
  'Giáo dục': '615',
  'Giải trí': '616',
  'Y tế': '617',
  'Lãi vay': '618',
};

export function categoryGlCode(categoryName: string | null | undefined, direction: 'income' | 'expense'): string {
  const code = categoryName ? CATEGORY_GL[categoryName] : undefined;
  if (code) return code;
  return direction === 'income' ? '515' : '619';
}

/**
 * Resolve the GL account for a wallet. For bank-type wallets the default
 * chart only has one bank account (112); wallets map by their type.
 * Custom GL accounts created later can be attached per-wallet via
 * financial_accounts.note conventions - out of scope for phase 2.
 */
export function findWalletGl(coa: ChartOfAccount[], accountType: string): ChartOfAccount | null {
  const code = glByWalletType(accountType);
  return coa.find((a) => a.code === code && a.is_active) ?? null;
}

/**
 * Build the balanced journal lines for a transaction.
 * Returns null when the mapping cannot be resolved (caller shows an error).
 *
 * Rules:
 * - income:   Nợ wallet (tài sản tăng) / Có thu nhập
 * - expense:  Nợ chi phí / Có wallet (tài sản giảm)
 * - transfer: Nợ wallet đích / Có wallet nguồn - never income or expense
 * - adjustment: tăng/thiếu hụt hạch toán qua 422 (vốn chủ sở hữu)
 */
export function buildJournalLines(params: {
  txnType: 'income' | 'expense' | 'transfer' | 'adjustment';
  amount: number;
  sourceGl: ChartOfAccount | null;
  targetGl: ChartOfAccount | null;
  contraGl: ChartOfAccount | null; // income account for income, expense account for expense, 422 for adjustment
}): JournalLineInput[] | null {
  const { amount, sourceGl, targetGl, contraGl } = params;
  if (!amount || amount <= 0) return null;

  switch (params.txnType) {
    case 'income': {
      if (!targetGl || !contraGl) return null;
      return [
        { account_id: targetGl.id, dc: 'debit', amount },
        { account_id: contraGl.id, dc: 'credit', amount },
      ];
    }
    case 'expense': {
      if (!sourceGl || !contraGl) return null;
      return [
        { account_id: contraGl.id, dc: 'debit', amount },
        { account_id: sourceGl.id, dc: 'credit', amount },
      ];
    }
    case 'transfer': {
      if (!sourceGl || !targetGl) return null;
      return [
        { account_id: targetGl.id, dc: 'debit', amount },
        { account_id: sourceGl.id, dc: 'credit', amount },
      ];
    }
    case 'adjustment': {
      // Surplus recount: Nợ tài khoản 422 / Có wallet.
      // Shortfall recount: Nợ wallet / Có 422.
      if (!sourceGl || !targetGl) return null;
      return [
        { account_id: targetGl.id, dc: 'debit', amount },
        { account_id: sourceGl.id, dc: 'credit', amount },
      ];
    }
    default:
      return null;
  }
}
