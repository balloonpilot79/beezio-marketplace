
import type { SpotlightCard } from '../utils/townPowerhouseSpotlight';
export function mountDaytona(host: HTMLElement, options?: { preview?: boolean; assetBase?: string; now?: number; town?: string; platformDeals?: SpotlightCard[] }): ShadowRoot;

export function currentNationalCoupons(now?: number): { id: string; merchant: string; offer: string; sub: string; terms: string; url: string; until: string }[];
