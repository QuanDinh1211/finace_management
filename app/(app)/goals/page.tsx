'use client';
import EntityPage, { type EntityConfig } from '@/components/finance/entity-page';
const config: EntityConfig = { title: 'Mục tiêu', table: 'financial_goals', description: 'Lập kế hoạch cho những mục tiêu tài chính.', columns: ['name', 'goal_type', 'target_amount', 'target_date', 'status'], fields: [
  { key: 'name', label: 'Tên mục tiêu', required: true },
  { key: 'goal_type', label: 'Loại', kind: 'select', default: 'saving', options: { house: 'Nhà', car: 'Xe', saving: 'Tiết kiệm', emergency_fund: 'Quỹ dự phòng', investment: 'Đầu tư', other: 'Khác' } },
  { key: 'target_amount', label: 'Số tiền mục tiêu', kind: 'money', required: true, min: 1 },
  { key: 'start_date', label: 'Ngày bắt đầu', kind: 'date', default: '$today', required: true },
  { key: 'target_date', label: 'Ngày dự kiến', kind: 'date' },
  { key: 'recurring_amount', label: 'Mức góp định kỳ', kind: 'money', min: 0 },
  { key: 'recurring_interval', label: 'Chu kỳ góp', kind: 'select', options: { weekly: 'Tuần', monthly: 'Tháng', quarterly: 'Quý', yearly: 'Năm' } },
  { key: 'status', label: 'Trạng thái', kind: 'select', default: 'active', options: { active: 'Đang thực hiện', achieved: 'Đã đạt', abandoned: 'Đã dừng' } },
  { key: 'note', label: 'Ghi chú', kind: 'textarea' },
], validate: v => v.target_date && v.target_date < v.start_date ? 'Ngày dự kiến phải sau ngày bắt đầu' : null, child: { title: 'Khoản góp', table: 'goal_contributions', parentKey: 'goal_id', columns: ['contribution_date', 'amount'], fields: [
  { key: 'contribution_date', label: 'Ngày góp', kind: 'date', required: true, default: '$today' },
  { key: 'amount', label: 'Số tiền', kind: 'money', required: true, min: 1 },
] } };
export default function GoalsPage() { return <EntityPage config={config} />; }
