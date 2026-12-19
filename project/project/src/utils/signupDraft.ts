export const SIGNUP_DRAFT_KEY = 'beezio_signup_draft_v1';
const editable = ['email','fullName','storeName','phone'] as const;
export function safeSignupDraft(data: unknown) {
  const raw = data && typeof data === 'object' ? data as Record<string,unknown> : {};
  const form = raw.formData && typeof raw.formData === 'object' ? raw.formData as Record<string,unknown> : {};
  return {
    formData: Object.fromEntries(editable.flatMap(key=>typeof form[key]==='string'?[[key,form[key]]]:[])),
    ...Object.fromEntries(['acceptedTerms','acceptedIndependentContractor','acceptedTaxDelivery'].flatMap(key=>typeof raw[key]==='boolean'?[[key,raw[key]]]:[])),
  };
}
export function clearLegacySignupPassword(storage?: Pick<Storage,'getItem'|'setItem'|'removeItem'>) {
  try {
    const s=storage??window.localStorage;
    const raw=s.getItem(SIGNUP_DRAFT_KEY);
    if (!raw) return;
    const parsed=JSON.parse(raw);
    if (parsed?.formData && Object.hasOwn(parsed.formData,'password')) s.setItem(SIGNUP_DRAFT_KEY,JSON.stringify(safeSignupDraft(parsed)));
  } catch { /* Signup remains usable when browser storage is unavailable. */ }
}
