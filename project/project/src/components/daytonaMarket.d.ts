import type { DirectoryLocation } from '../utils/directoryLocation';

import type {LocalBusinessShareTarget} from './LocalBusinessShare';
import type { SpotlightCard } from '../utils/townPowerhouseSpotlight';
export function mountDaytona(host: HTMLElement, options?: { preview?: boolean; assetBase?: string; now?: number; town?: string; identity?: DirectoryLocation; platformDeals?: SpotlightCard[]; findTowns?: (value: string) => Promise<DirectoryLocation[]>; onEventShare?: (target:LocalBusinessShareTarget)=>void }): ShadowRoot;

export function currentNationalCoupons(now?: number): { id: string; merchant: string; offer: string; image?: string; sub: string; terms: string; url: string; until: string }[];

export function currentReviewedTown(city: string, state: string, now?: number): {
  key: string; path: string;
  localDeals: { id: string; merchant: string; offer: string; art: string; sub: string; terms: string; url: string }[];
  upcoming: { id: string; title: string; place: string; when: string; desc: string; url: string; until: string }[];
  townBusinesses: { id: string; name: string; where: string; desc: string; url: string; label?: string; pic?: string }[];
} | null;

export function mergePublishedTownEvents<T extends { id: string; title: string; starts?: string; until: string }>(
  reviewed: T[], published: T[], now?: number,
): T[];
