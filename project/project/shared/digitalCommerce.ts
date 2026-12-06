// Catalog and new checkout switch only. Paid entitlements are independent.
export const DIGITAL_COMMERCE_ENABLED: boolean = false;
export const DIGITAL_COMMERCE_PAUSED = 'New digital product sales are paused.';

export function isDigitalCommercePaused(product: { is_digital?: boolean | null } | null | undefined): boolean {
  return !DIGITAL_COMMERCE_ENABLED && product?.is_digital === true;
}
