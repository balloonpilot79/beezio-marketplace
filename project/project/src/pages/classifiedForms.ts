import type { ListingKind } from '../../shared/classifiedListings';

export const inputClass = 'mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900';
export const buttonClass = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-3 py-2 font-semibold disabled:opacity-50';
export const cardClass = 'space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-slate-900';
export function readForm(form: HTMLFormElement) {
  const data = new FormData(form);
  return (name: string) => String(data.get(name) || '').trim();
}
export type Verification = {
  owner_id: string; kind: ListingKind; business_name: string; license_number: string; license_state: string;
  status: 'review' | 'verified' | 'rejected';
};
