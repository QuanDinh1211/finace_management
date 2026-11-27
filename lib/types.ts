export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Currency = {
  code: string;
  name: string;
  symbol: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
};

export type UserSettings = {
  id: string;
  display_name: string | null;
  locale: string;
  timezone: string;
  base_currency: string;
  theme: 'light' | 'dark' | 'system';
  created_at: string;
  updated_at: string;
};

export type AccountType =
  | 'cash'
  | 'bank'
  | 'e_wallet'
  | 'savings'
  | 'foreign_currency'
  | 'investment'
  | 'other';

export type FinancialAccount = {
  id: string;
  user_id: string;
  name: string;
  account_type: AccountType;
  institution: string | null;
  account_number: string | null;
  currency: string;
  opening_balance: number;
  opened_date: string;
  is_active: boolean;
  is_archived: boolean;
  note: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TransactionCategory = {
  id: string;
  user_id: string;
  name: string;
  direction: 'income' | 'expense' | 'transfer' | 'adjustment' | 'investment';
  color: string;
  icon: string | null;
  is_system: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ChartOfAccount = {
  id: string;
  user_id: string;
  code: string;
  name: string;
  group_type: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  normal_side: 'debit' | 'credit';
  is_leaf: boolean;
  is_active: boolean;
  is_system: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TxnType = 'income' | 'expense' | 'transfer' | 'adjustment' | 'investment';

export type Transaction = {
  id: string;
  user_id: string;
  code: string;
  txn_date: string;
  posting_date: string;
  txn_type: TxnType;
  source_account_id: string | null;
  target_account_id: string | null;
  category_id: string | null;
  amount: number;
  currency: string;
  counterparty: string | null;
  description: string;
  note: string | null;
  status: 'draft' | 'posted' | 'voided' | 'reversed';
  reversed_by_txn: string | null;
  recurring_id: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type JournalEntry = {
  id: string;
  user_id: string;
  entry_no: string;
  entry_date: string;
  description: string;
  transaction_id: string | null;
  status: 'draft' | 'posted' | 'reversed';
  reversed_by_entry: string | null;
  created_at: string;
  updated_at: string;
};

export type JournalLine = {
  id: string;
  user_id: string;
  entry_id: string;
  line_no: number;
  account_id: string;
  dc: 'debit' | 'credit';
  amount: number;
  description: string | null;
  created_at: string;
};

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash: 'Tiền mặt',
  bank: 'Tài khoản ngân hàng',
  e_wallet: 'Ví điện tử',
  savings: 'Tiền gửi tiết kiệm',
  foreign_currency: 'Tài khoản ngoại tệ',
  investment: 'Tài khoản đầu tư',
  other: 'Khác',
};

export const TXN_TYPE_LABELS: Record<TxnType, string> = {
  income: 'Thu nhập',
  expense: 'Chi phí',
  transfer: 'Chuyển tiền',
  adjustment: 'Điều chỉnh số dư',
  investment: 'Đầu tư',
};
