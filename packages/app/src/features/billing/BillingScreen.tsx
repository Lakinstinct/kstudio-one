import { CreditCard, FileText, Receipt, Sparkles } from 'lucide-react';
import { Card, Chip, PageHeader, SectionLabel } from '@kstudio/ui';

/** Billing placeholder: UI/UX only. No payment fields, no network, nothing is charged. */
const SECTIONS = [
  { icon: Sparkles, title: 'Plan', text: 'See what you use and pick a plan.', hue: '#5856D6' },
  { icon: CreditCard, title: 'Payment method', text: 'Add or change how you pay.', hue: '#1BA8C4' },
  { icon: Receipt, title: 'Invoices', text: 'Download receipts for your records.', hue: '#2FB36B' },
  { icon: FileText, title: 'Billing details', text: 'Name and address on your receipts.', hue: '#F59E0B' },
] as const;

export function BillingScreen() {
  return (
    <div data-testid="billing-screen">
      <PageHeader title="Billing" subtitle="Plans, payment and invoices." />
      <Card className="mb-5 flex flex-col items-center gap-3 px-6 py-10 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-card" style={{ color: '#5856D6', backgroundColor: 'color-mix(in srgb, #5856D6 16%, transparent)' }}>
          <CreditCard size={28} />
        </span>
        <Chip tone="orange">Coming soon</Chip>
        <b className="text-headline">Billing is not open yet</b>
        <p className="max-w-md text-body text-label-2">
          KStudio One is free to use today. Nothing on this page charges you or asks for card details.
        </p>
      </Card>
      <SectionLabel>What will be here</SectionLabel>
      <Card className="divide-y divide-separator" aria-disabled="true">
        {SECTIONS.map(({ icon: Icon, title, text, hue }) => (
          <div key={title} className="flex items-center gap-3 px-4 py-3 opacity-70">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-card" style={{ color: hue, backgroundColor: `color-mix(in srgb, ${hue} 16%, transparent)` }}>
              <Icon size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <b className="block text-body">{title}</b>
              <span className="text-footnote text-label-2">{text}</span>
            </div>
            <Chip>Soon</Chip>
          </div>
        ))}
      </Card>
    </div>
  );
}
