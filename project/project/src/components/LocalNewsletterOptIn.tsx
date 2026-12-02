export default function LocalNewsletterOptIn({ checked, onChange }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return <label className="flex items-start gap-3 text-sm">
    <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={checked}
      onChange={event => onChange(event.target.checked)} />
    <span>Email me new deals and upcoming events near my ZIP code. I can unsubscribe anytime.</span>
  </label>;
}
