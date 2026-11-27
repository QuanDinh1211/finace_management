'use client';
import EntityPage, { type EntityConfig } from '@/components/finance/entity-page';
const config: EntityConfig = { title: 'Ngân sách', table: 'budgets', description: 'Tạo hạn mức cho từng khoảng thời gian.', columns: ['name', 'period_type', 'start_date', 'end_date', 'total_amount'], fields: [
  { key: 'name', label: 'Tên ngân sách', required: true },
  { key: 'period_type', label: 'Chu kỳ', kind: 'select', required: true, default: 'monthly', options: { monthly: 'Tháng', yearly: 'Năm' } },
  { key: 'start_date', label: 'Từ ngày', kind: 'date', required: true, default: '$today' },
  { key: 'end_date', label: 'Đến ngày', kind: 'date', required: true, default: '$today' },
  { key: 'total_amount', label: 'Hạn mức', kind: 'money', required: true, min: 0 },
], validate: v => v.end_date < v.start_date ? 'Ngày kết thúc phải sau ngày bắt đầu' : null, child: { title: 'Hạn mức theo danh mục', table: 'budget_items', parentKey: 'budget_id', categoryOptions: true, columns: ['category_id', 'amount'], fields: [
  { key: 'category_id', label: 'Danh mục chi', kind: 'select', required: true },
  { key: 'amount', label: 'Hạn mức', kind: 'money', required: true, min: 0 },
] } };
export default function BudgetsPage() { return <EntityPage config={config} />; }
