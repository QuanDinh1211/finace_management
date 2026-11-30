import { notFound } from 'next/navigation';
import BusinessWorkspace, { type BusinessSection } from '@/components/business/business-workspace';

const sections: BusinessSection[] = ['profile', 'partners', 'accounts', 'vouchers', 'receivables', 'trial', 'periods'];

export function generateStaticParams() {
  return sections.map(section => ({ section }));
}

export default function BusinessSectionPage({ params }: { params: { section: string } }) {
  if (!sections.includes(params.section as BusinessSection)) notFound();
  return <BusinessWorkspace section={params.section as BusinessSection} />;
}
