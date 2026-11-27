'use client';
import EntityPage, { type EntityConfig } from '@/components/finance/entity-page';
import LoanDisbursement from '@/components/finance/loan-disbursement';
import LoanCashflow from '@/components/finance/loan-cashflow';
const config: EntityConfig = { title: 'Công nợ', table: 'loans', description: 'Theo dõi các khoản vay và cho vay.', columns: ['name', 'direction', 'counterparty', 'principal', 'status'], fields: [
  { key: 'name', label: 'Tên khoản vay', required: true },
  { key: 'direction', label: 'Loại', kind: 'select', required: true, default: 'borrowed', options: { borrowed: 'Đi vay', lent: 'Cho vay' } },
  { key: 'counterparty', label: 'Đối tác', required: true },
  { key: 'principal', label: 'Số tiền gốc', kind: 'money', required: true, min: 1 },
  { key: 'interest_rate', label: 'Lãi suất (%)', kind: 'number', default: '0', min: 0 },
  { key: 'rate_period', label: 'Kỳ lãi', kind: 'select', default: 'yearly', options: { yearly: 'Năm', monthly: 'Tháng' } },
  { key: 'start_date', label: 'Ngày bắt đầu', kind: 'date', required: true, default: '$today' },
  { key: 'maturity_date', label: 'Ngày đáo hạn', kind: 'date' },
  { key: 'repayment_method', label: 'Cách trả', kind: 'select', default: 'lump_sum', options: { lump_sum: 'Trả một lần', equal_installments: 'Trả góp đều', equal_principal: 'Gốc đều', interest_only: 'Chỉ trả lãi' } },
  { key: 'payment_interval', label: 'Chu kỳ trả', kind: 'select', default: 'monthly', options: { weekly: 'Tuần', monthly: 'Tháng', quarterly: 'Quý', yearly: 'Năm', on_demand: 'Theo yêu cầu' } },
  { key: 'status', label: 'Trạng thái', kind: 'select', default: 'active', options: { active: 'Đang theo dõi', settled: 'Đã tất toán', defaulted: 'Quá hạn' } },
  { key: 'note', label: 'Ghi chú', kind: 'textarea' },
], validate: v => v.maturity_date && v.maturity_date < v.start_date ? 'Ngày đáo hạn phải sau ngày bắt đầu' : null, renderAction: row => {
  const loan = { id: row.id, name: String(row.name), direction: String(row.direction), principal: Number(row.principal), start_date: String(row.start_date) };
  return <><LoanDisbursement loan={loan} /><LoanCashflow loan={loan} /></>;
} };
export default function LoansPage() { return <EntityPage config={config} />; }
