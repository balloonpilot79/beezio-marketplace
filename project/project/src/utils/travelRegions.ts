import { stateLabel } from '../../shared/usStateNames';
export const travelRegions = {
  Northeast: ['CT','ME','MA','NH','RI','VT','NJ','NY','PA'],
  Midwest: ['IL','IN','MI','OH','WI','IA','KS','MN','MO','NE','ND','SD'],
  South: ['DE','FL','GA','MD','NC','SC','VA','DC','WV','AL','KY','MS','TN','AR','LA','OK','TX'],
  West: ['AZ','CO','ID','MT','NV','NM','UT','WY','AK','CA','HI','OR','WA'],
} as const;
export type TravelRegion = keyof typeof travelRegions;
export const travelRegion = (state: string) => (Object.keys(travelRegions) as TravelRegion[]).find(region => (travelRegions[region] as readonly string[]).includes(state.toUpperCase()));
export type DestinationOffer = { id: string; merchant: string; title: string; destination: {city: string;state: string} };
export function filterDestinations<T extends DestinationOffer>(list: T[], region: string, query: string): T[] {
  const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter(deal => (!region||travelRegion(deal.destination.state)===region) && terms.every(term=>[deal.merchant,deal.title,deal.destination.city,deal.destination.state,stateLabel(deal.destination.state),travelRegion(deal.destination.state)].join(' ').toLowerCase().includes(term)));
}
export function regionalDestinationList<T extends DestinationOffer>(nearby: T[], nationwide: T[], homeState: string): T[] {
  const region=travelRegion(homeState);
  return [...new Map([...nearby,...(region ? nationwide.filter(deal=>travelRegion(deal.destination.state)===region) : [])].map(deal=>[deal.id,deal])).values()];
}
