'use client';
import EntityPage, { type EntityConfig } from '@/components/finance/entity-page';
const config: EntityConfig = { title: 'Đầu tư', table: 'investments', description: 'Danh mục đầu tư và giá tham chiếu. Giao dịch mua bán được quản lý riêng.', columns: ['name', 'investment_type', 'currency', 'current_price'], fields: [
  { key: 'name', label: 'Tên khoản đầu tư', required: true },
  { key: 'investment_type', label: 'Loại', kind: 'select', required: true, default: 'other', options: { stock: 'Cổ phiếu', gold: 'Vàng', real_estate: 'Bất động sản', deposit: 'Tiền gửi', fund: 'Quỹ', crypto: 'Tiền mã hóa', other: 'Khác' } },
  { key: 'currency', label: 'Tiền tệ', kind: 'select', default: 'VND', options: { VND: 'VND', USD: 'USD', EUR: 'EUR', JPY: 'JPY', SGD: 'SGD', CNY: 'CNY', KRW: 'KRW', THB: 'THB' } },
  { key: 'current_price', label: 'Giá tham chiếu', kind: 'number', min: 0 },
  { key: 'note', label: 'Ghi chú', kind: 'textarea' },
], child: { title: 'Giao dịch mua bán', table: 'investment_transactions', parentKey: 'investment_id', columns: ['txn_date', 'txn_type', 'quantity', 'price', 'fee'], fields: [
  { key: 'txn_type', label: 'Loại', kind: 'select', required: true, default: 'buy', options: { buy: 'Mua', sell: 'Bán' } },
  { key: 'txn_date', label: 'Ngày giao dịch', kind: 'date', required: true, default: '$today' },
  { key: 'quantity', label: 'Số lượng', kind: 'number', required: true, min: 0.0001 },
  { key: 'price', label: 'Đơn giá', kind: 'number', required: true, min: 0 },
  { key: 'fee', label: 'Phí', kind: 'money', required: true, default: '0', min: 0 },
] } };
export default function InvestmentsPage() { return <EntityPage config={config} />; }
