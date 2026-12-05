import type { DirectoryCategory } from './directoryPilot';

export const localDealLabels = {
  restaurants: 'Restaurant Specials', retail: 'Shop Local', services: 'Local Services',
  automotive: 'Automotive', vehicles: 'Vehicles', 'real-estate': 'Real Estate', 'things-to-do': 'Things to Do',
} as const satisfies Record<DirectoryCategory, string>;
export type LocalDealTag = keyof typeof localDealLabels;

export function readLocalDealTag(value?: string | null): LocalDealTag | undefined {
  return value && Object.prototype.hasOwnProperty.call(localDealLabels, value) ? value as LocalDealTag : undefined;
}

function words(value?: string | null) {
  return (value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[’']/g, '').replace(/[^a-z\d]+/g, ' ').trim();
}

const signals: Record<LocalDealTag, RegExp> = {
  restaurants: /\b(ice cream|pizza|burgers?|sandwich(?:es)?|tacos?|meal|brunch|dinner|lunch|coffee|pastr(?:y|ies)|cakes?|cupcakes?|bakery|restaurant|cafe|dining|food truck)\b/,
  retail: /\b(t shirts?|hoodies?|coffee mugs?|gift baskets?|retail|boutique|clothing|apparel|merchandise|grocery|furniture|jewelry|toys|bookstore|electronics|gifts?)\b/,
  services: /\b(lawn care|mowing|snow removal|snow plow(?:ing)?|tree (?:trim(?:ming)?|removal|service)|cleaning|handyman|plumbing|electrician|roofing|landscaping|home services|contractor|haircut|salon)\b/,
  automotive: /\b(oil changes?|brake (?:repair|service)|tire(?:s| rotation)?|mechanic|auto(?:motive)? repair|detailing|towing|body shop|car wash)\b/,
  vehicles: /\b(dealership|vehicle (?:sale|inventory)|used (?:car|truck|vehicle)|new (?:car|truck|vehicle)|cars? for sale|test drives?)\b/,
  'real-estate': /\b(real estate|realtor|realty|open house|home for sale|homes for sale|property listing|farmland|acreage)\b/,
  'things-to-do': /\b(escape rooms?|zip lin(?:e|ing)|parasailing|mini golf|museum|admission|amusement park|water park|tour tickets?|bowling|movie tickets?|concert tickets?|attractions?|adventure|recreation)\b/,
};

function inferred(text?: string | null): LocalDealTag | undefined {
  // Named merchandise is not a meal even if its name contains a food word.
  if (/\b(?:coffee mugs?|t shirts?|hoodies?)\b/.test(words(text))) return 'retail';
  const found = (Object.keys(signals) as LocalDealTag[]).filter(tag => signals[tag].test(words(text)));
  return found.length === 1 ? found[0] : undefined;
}

export function tagLocalDeal({ title, description, businessType, productCategory, fulfillmentKind }: {
  title: string; description?: string | null; businessType?: string | null;
  productCategory?: string | null; fulfillmentKind?: string;
}): LocalDealTag | undefined {
  if (fulfillmentKind === 'restaurant') return 'restaurants';
  const explicit = readLocalDealTag(words(productCategory).replace(/ /g, '-')) || inferred(productCategory);
  const offer = inferred(title);
  if (fulfillmentKind === 'service') return offer === 'automotive' || explicit === 'automotive' ? 'automotive' : 'services';
  return explicit || offer || inferred(businessType) || inferred(description);
}

type Town = { city?: string | null; state?: string | null; zip?: string | null };

export function inDealTown(offer: Town, area: Town) {
  if (!/^[a-z]{2}$/i.test(area.state || '') || offer.state?.trim().toUpperCase() !== area.state?.toUpperCase()) return false;
  const town = words(area.city);
  const actual = words(offer.city);
  if (!town) return false;
  // A known different city is not local, even if it shares a postal code.
  return actual ? town === actual : Boolean(/^[0-9]{5}$/.test(area.zip || '') && offer.zip === area.zip);
}

export function currentDeal(startsAt: string | null | undefined, endsAt: string | null | undefined, now: number) {
  return (!startsAt || Date.parse(startsAt) <= now) && (!endsAt || Date.parse(endsAt) > now);
}
