import type { DirectoryCategory } from '../../shared/directoryPilot';

export const vendorKinds = {
  dresses: ['Dresses & formalwear', ['retail', 'services'], /\b(formal\s?wear|dress\s?shop|prom dress|bridal|tuxedo|suit rental)\b/],
  alterations: ['Alterations', ['services', 'retail'], /\b(alterations?|tailor(?:ing)?|seamstress|dressmaker)\b/],
  beauty: ['Hair, makeup & nails', ['services', 'retail'], /\b(hair|salons?|barber|makeup|beauty|nails?)\b/],
  flowers: ['Florists', ['retail', 'services'], /\b(florists?|floral|flowers?|corsages?|boutonnieres?)\b/],
  photos: ['Photographers & video', ['services', 'retail'], /\b(photography|photographers?|photo booths?|videography|videographers?)\b/],
  rides: ['Transportation', ['services', 'automotive'], /\b(limo(?:usine)?s?|party bus|chauffeur|transportation)\b/],
  venue: ['Venues', ['services', 'things-to-do', 'restaurants'], /\b(venue|event center|event space|banquet hall|ballroom|wedding chapel|convention center)\b/],
  catering: ['Catering', ['restaurants', 'services'], /\b(cater(?:er|ers|ing)|banquet)\b/],
  cakes: ['Cakes & bakeries', ['restaurants', 'retail'], /\b(cakes?|baker(?:y|ies)|cupcakes?)\b/],
  music: ['DJs & entertainment', ['services', 'things-to-do'], /\b(dj|entertainment|bounce house|magician|karaoke)\b/],
  rentals: ['Party rentals & décor', ['retail', 'services', 'things-to-do'], /\b(party supplies|event rentals?|party rentals?|tent rentals?|balloons?|party decor|event decor)\b/],
  jewelry: ['Jewelry', ['retail'], /\b(jewel(?:er|ers|ry)|wedding rings?)\b/],
  repair: ['Car repair & detailing', ['automotive', 'services'], /\b(auto repair|mechanic|collision|detailing|tire shop|oil change)\b/],
  home: ['Home services', ['services'], /\b(electrician|plumbing|plumber|hvac|roofing|mowing|landscap(?:ing|er)|handyman|home inspect(?:or|ion)|moving company)\b/],
} as const satisfies Record<string, readonly [string, readonly DirectoryCategory[], RegExp]>;

export type VendorKind = keyof typeof vendorKinds;
export type PlanningCategory = VendorKind | DirectoryCategory;
export const planTemplates = {
  prom: { title:'Prom', kinds:['dresses','alterations','flowers','beauty','photos','rides'], tasks:['Confirm date and budget','Choose an outfit','Schedule fittings','Plan transportation','Confirm appointments'] },
  wedding: { title:'Wedding', kinds:['venue','catering','dresses','alterations','flowers','photos','music','cakes','rentals','beauty','jewelry','rides'], tasks:['Set a date and budget','Estimate guest count','Shortlist venues','Compare vendor quotes','Confirm details with vendors'] },
  birthday: { title:'Birthday', kinds:['cakes','venue','catering','music','rentals','photos'], tasks:['Choose a date and theme','Make the guest list','Pick a location','Arrange food and cake','Confirm entertainment'] },
  event: { title:'Other event', kinds:['venue','catering','rentals','music','photos','flowers'], tasks:['Name the event','Choose a date and budget','Make the guest list','Confirm vendors'] },
} as const satisfies Record<string, {title:string; kinds:readonly VendorKind[]; tasks:readonly string[]}>;
export type PlanKind = keyof typeof planTemplates;

const primaryRules: [RegExp, VendorKind][] = [
  [/\b(prom dress(?:es)?|wedding dress(?:es)?|formal\s?wear|tux(?:edo)?s?|bridal gowns?)\b/, 'dresses'],
  [/\b(alterations?|tailor(?:ing)?)\b/, 'alterations'],
  [/\b(florists?|flowers?|corsages?|boutonnieres?)\b/, 'flowers'],
  [/\b(photographers?|photography|videographers?)\b/, 'photos'],
  [/\b(venues?|ballrooms?)\b/, 'venue'],
  [/\b(caterers?|catering)\b/, 'catering'],
  [/\b(cakes?|bakeries?|bakery)\b/, 'cakes'],
  [/\b(djs?|party entertainment)\b/, 'music'],
  [/\b(party rentals?|party supplies|balloons)\b/, 'rentals'],
  [/\b(hair|makeup|nails?)\b/, 'beauty'],
  [/\b(limo(?:usine)?s?|party bus)\b/, 'rides'],
  [/\b(car repair|auto repair|mechanic|detailing)\b/, 'repair'],
  [/\b(mow(?:ing)?|landscaping|plumb(?:ing|er)|electrician|roofing|hvac)\b/, 'home'],
];
const complements: Partial<Record<VendorKind, readonly VendorKind[]>> = {
 dresses:['alterations','beauty','flowers','photos'], flowers:['venue','photos','rentals'],
 venue:['catering','photos','music','rentals'], catering:['venue','cakes','rentals'],
 cakes:['venue','catering','rentals'], photos:['venue','flowers','music'],
 repair:[], home:[],
};
export function normalizePlanning(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
export function listingSearch(query: string): '/real-estate' | '/vehicles' | undefined {
  const value=normalizePlanning(query);
  if (/^(?:(?:local|new|used) )?(?:cars?|vehicles?|trucks?|car dealerships?|dealerships?|suvs?)(?: for sale| near me)?$/.test(value)) return '/vehicles';
  if (/^(?:(?:local|new) )?(?:homes?|houses?|properties|property|realtors?|real estate|land|farmland|acreages?)(?: for sale| near me)?$/.test(value)) return '/real-estate';
}
export function inferPlanning(query: string) {
  const value = normalizePlanning(query);
  const plan: PlanKind | undefined = /\bprom\b/.test(value) ? 'prom' : /\b(weddings?|bridal)\b/.test(value) ? 'wedding'
    : /\bbirthdays?\b/.test(value) ? 'birthday' : /\b(event planner|plan an event)\b/.test(value) ? 'event' : undefined;
  const primary = primaryRules.find(([pattern]) => pattern.test(value))?.[1];
  return { plan, primary, related: primary ? (plan ? planTemplates[plan].kinds.filter(key => key !== primary) : complements[primary] || []) : [] };
}
export function vendorKind(value: string | null): VendorKind | undefined {
  return value && Object.hasOwn(vendorKinds, value) ? value as VendorKind : undefined;
}
export function planKind(value: string | null): PlanKind | undefined {
  return value && Object.hasOwn(planTemplates, value) ? value as PlanKind : undefined;
}
export function matchVendor(value: string, type: VendorKind) {
  return vendorKinds[type][2].test(normalizePlanning(value));
}
