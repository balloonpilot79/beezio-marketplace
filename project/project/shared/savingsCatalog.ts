// One source catalog for every US town. No per-town copies, coupon images or database rows.
// A finder is a link to live source data, never a stored price or an asserted local offer.
export type SavingsCategory = 'Fuel' | 'Food' | 'Shopping' | 'Entertainment' | 'Things to do';
export type SavingsEntry = {
  id: string; merchant: string; title: string; category: SavingsCategory;
  kind: 'finder' | 'offer'; url: string; terms: string; checked: string;
  states?: readonly string[]; expires?: string; secondary?: { label: string; url: string }[];
};
export const CASEYS_STATES = ['AL','AR','FL','IA','IL','IN','KS','KY','MI','MN','MO','ND','NE','OH','OK','SD','TN','TX','WI'] as const;
// Official 2026 annual report state footprint; presence in a state does not prove presence in a town.
const checked = '2026-12-21';
export const savingsCatalog: readonly SavingsEntry[] = [
  { id:'fuel-prices', merchant:'GasBuddy', title:'Compare reported gas prices', category:'Fuel', kind:'finder',
    url:'https://www.gasbuddy.com/', terms:'Enter your city or ZIP and compare nearby reported prices. Confirm the price at the pump.', checked,
    secondary:[{label:'Pilot fuel prices',url:'https://pilotcompany.com/locations/search'},{label:'Love’s fuel prices',url:'https://www.loves.com/en/location'}] },
  { id:'caseys-pizza', merchant:'Casey’s', title:'40% off pizza on Saturdays', category:'Food', kind:'offer',
    url:'https://blog.caseys.com/articles/slice-into-game-day-40-off-pizzas-every-saturday',
    terms:'Use TOUCHDOWN on Saturdays through January 2, 2027, at eligible stores. Check the merchant for terms and availability.', states:CASEYS_STATES,
    expires:'2027-01-03T06:00:00Z', checked, secondary:[{label:'Find a Casey’s',url:'https://www.caseys.com/locations'}] },
  { id:'caseys-locator', merchant:'Casey’s', title:'Find pizza, store offers and fuel prices', category:'Food', kind:'finder',
    url:'https://www.caseys.com/locations', terms:'Choose a nearby Casey’s to see its menu and posted fuel prices, where available.', states:CASEYS_STATES, checked },
  { id:'dominos-deals', merchant:'Domino’s', title:'Find current pizza coupons', category:'Food', kind:'finder',
    url:'https://www.dominos.com/deals', terms:'Select a participating restaurant for current local prices, coupons and terms.', checked },
  { id:'target-weekly', merchant:'Target', title:'Browse the weekly ad', category:'Shopping', kind:'finder',
    url:'https://www.target.com/weeklyad', terms:'Choose your store by city or ZIP. Ads, prices and availability vary by store.', checked },
  { id:'amc-offers', merchant:'AMC Theatres', title:'Check movie ticket discounts', category:'Entertainment', kind:'finder',
    url:'https://www.amctheatres.com/offers', terms:'Check participating theatres, current promotions, membership requirements and exclusions.', checked },
  { id:'recreation', merchant:'Recreation.gov', title:'Explore parks, activities and experiences', category:'Things to do', kind:'finder',
    url:'https://www.recreation.gov/', terms:'Search by ZIP or destination for nearby public lands, activities and reservations. Some have fees.', checked },
  { id:'pilot-fuel', merchant:'Pilot / Flying J', title:'Check current fuel rewards', category:'Fuel', kind:'finder',
    url:'https://pilotcompany.com/auto-and-rv-rewards', terms:'See app offers and eligibility. Check nearby participating locations before traveling.', checked,
    secondary:[{label:'Find locations & prices',url:'https://pilotcompany.com/locations/search'}] },
  { id:'loves-fuel', merchant:'Love’s', title:'Check current fuel discounts', category:'Fuel', kind:'finder',
    url:'https://www.loves.com/gasdiscount', terms:'See current app discounts and eligibility at participating locations.', checked,
    secondary:[{label:'Find locations & prices',url:'https://www.loves.com/en/location'}] },
];
export function currentSavings(state?: string, now = Date.now(), allRegions = false) {
  return savingsCatalog.filter(entry => (!entry.expires || now < Date.parse(entry.expires)) &&
    (!entry.states || allRegions || entry.states.includes((state || '').toUpperCase())));
}
// Four categories, never four copies of the same merchant. Independent offers remain above these.
export function townSavings(state: string | undefined, localDealCount: number, now = Date.now()) {
  const available = currentSavings(state, now);
  const limit = Math.max(0, 4 - Math.max(0, Math.floor(localDealCount)));
  const selected = [
    available.find(x => x.id === 'fuel-prices'),
    available.find(x => x.id === 'caseys-pizza') || available.find(x => x.id === 'caseys-locator') || available.find(x => x.id === 'dominos-deals'),
    available.find(x => x.id === 'target-weekly'),
    available.find(x => x.id === 'amc-offers'),
  ].filter((x): x is SavingsEntry => Boolean(x));
  return selected.slice(0, limit);
}
