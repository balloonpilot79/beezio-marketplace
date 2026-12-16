import curatedFeed from '../public/data/local-specials.json' with { type: 'json' };
import { currentTownSpecials, specialTime, townSpecialPath } from '../src/utils/townSpecials.ts';
import { normalizeUsState } from '../src/utils/locationMatching.ts';
import { townPath } from './townSeo.ts';
import { reviewedDealPhoto } from '../src/utils/reviewedDealPhoto.ts';
import { cityData, currentEditorialDeals } from './reviewedTownEditorial.js';
import { visitorMarket, visitorMarkets, visitorOffersReviewBy } from './townVisitorOffers.ts';
import { DEFAULT_PUBLIC_SHARE_IMAGE, escapeHtml, SEARCH_ORIGIN } from './searchMetadata.ts';

type Area = { city: string; state: string };
type DealPhoto = NonNullable<ReturnType<typeof reviewedDealPhoto>>;
type LocalDeal = {
  id: string;
  merchant: string;
  offer: string;
  terms: string;
  url: string;
  sub?: string;
  art?: string;
  kind?: string;
  sharePath?: string;
  photo?: DealPhoto | null;
};

const citySlug = (value: string) => value.toLowerCase().normalize('NFKD').replace(/\p{M}|['’]/gu, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function townDirectoryIdentity(stateParam: string | undefined, city: string | undefined) {
  const state = stateParam?.length === 2 ? normalizeUsState(stateParam) : '';
  if (!state || !city) return;
  const market = city + '-' + state.toLowerCase();
  const path = townPath(market);
  if (!path) return;
  return { market, path, state, city: city.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ') };
}

const areas = new Map<string, Area>();
function addArea(city: string, state: string) {
  const slug = citySlug(city);
  const town = townDirectoryIdentity(state, slug);
  if (town) areas.set(town.market, { city, state: town.state });
}
for (const row of curatedFeed.offers) addArea(row.city, row.state);
for (const row of Object.values(cityData)) addArea(row.name, row.state || 'FL');
for (const city of Object.keys(visitorMarkets)) {
  const town = townDirectoryIdentity('TN', citySlug(city));
  if (town) addArea(town.city, town.state);
}

export function townDirectDeals(state: string | undefined, city: string | undefined, now = Date.now()) {
  const town = townDirectoryIdentity(state, city);
  if (!town) return;
  const area = areas.get(town.market) ?? town;
  const path = town.path + '/deals';
  const curated = currentTownSpecials(curatedFeed, area, now).map((deal): LocalDeal => ({
    id: deal.id, merchant: deal.merchant, offer: deal.title, terms: deal.description, art: deal.priceLabel,
    sub: [deal.availabilityLabel ?? ('Ends ' + specialTime(deal.ends - 1, deal.timezone)),
      deal.audience === 'resident-only' ? 'Resident eligibility required' : undefined].filter(Boolean).join(' · '),
    url: deal.sourceUrl, sharePath: townSpecialPath(deal.id, area),
    photo: reviewedDealPhoto({ id: deal.id, offer: deal.title }),
  }));
  const { localDeals } = currentEditorialDeals(town.market.slice(0, -3), town.state, now);
  const merged: LocalDeal[] = localDeals.map((deal: LocalDeal) => ({
    ...deal, sharePath: path + '#offer-' + deal.id, photo: reviewedDealPhoto(deal),
  }));
  const visitor = visitorMarket(area);
  if (visitor && now < visitorOffersReviewBy) {
    const [merchant, ...offer] = visitor.offer.split(': ');
    const id = 'visitor-' + visitor.photo;
    merged.push({
      id, merchant, offer: offer.join(': '), terms: visitor.terms, url: visitor.redeem,
      kind: 'Things to do', sharePath: path + '#offer-' + id,
      photo: { url: '/tourism/' + visitor.photo + '.webp', alt: visitor.alt, source: visitor.source,
        credit: visitor.credit, license: visitor.license },
    });
  }
  const deals = Array.from(new Map([...merged, ...curated].map(deal => [deal.id, deal])).values());
  return { path, townPath: town.path, area, deals };
}

export function townDirectDealSitemapUrls(now = Date.now()) {
  return [...areas.keys()].sort().flatMap(market => {
    const page = townDirectDeals(market.slice(-2), market.slice(0, -3), now);
    return page?.deals.length ? [SEARCH_ORIGIN + page.path] : [];
  });
}

export function townDirectDealSearchData(state: string, city: string, now = Date.now()) {
  const page = townDirectDeals(state, city, now);
  if (!page) return;
  const place = page.area.city + ', ' + page.area.state;
  const title = `Direct Deals in ${place} | Beezio`;
  const canonical = SEARCH_ORIGIN + page.path;
  const description = page.deals.length ?
    `See current local deals in ${place}, with prices, restrictions and direct links to the businesses.` :
    `No verified local deals in ${place} right now. Browse other Beezio offers.`;
  const cards = page.deals.map(deal => {
    const photo = deal.photo;
    const photoHtml = photo ? `<figure style="margin:0"><img src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.alt)}" width="640" height="360" loading="lazy" style="display:block;width:100%;height:auto;object-fit:cover">${photo.source ? `<figcaption><a href="${escapeHtml(photo.source)}">Photo: ${escapeHtml(photo.credit)}</a>${photo.license ? ` · <a href="${escapeHtml(photo.license)}">${escapeHtml(photo.licenseLabel || 'License')}</a>` : ''}</figcaption>` : ''}</figure>` : '';
    return `<article id="offer-${escapeHtml(deal.id)}" style="border:1px solid #ddd;border-radius:12px;padding:16px;overflow-wrap:anywhere">${photoHtml}<p><strong>${escapeHtml(deal.merchant)}</strong></p><h2>${escapeHtml(deal.offer)}</h2>${deal.art ? `<p><strong>${escapeHtml(deal.art)}</strong></p>` : ''}${deal.sub ? `<p>${escapeHtml(deal.sub)}</p>` : ''}<p>${escapeHtml(deal.terms)}</p><p><a href="${escapeHtml(deal.url)}">See official offer</a></p></article>`;
  }).join('');
  const firstPhoto = page.deals.find(deal => deal.photo)?.photo?.url;
  return {
    title, description, canonical, noindex: !page.deals.length,
    image: firstPhoto ? new URL(firstPhoto, SEARCH_ORIGIN).href : DEFAULT_PUBLIC_SHARE_IMAGE,
    content: `<p><a href="${page.townPath}">${escapeHtml(page.area.city)} directory</a></p><h1>Direct Deals in ${escapeHtml(place)}</h1><p>Redeem these offers with the business, not in Beezio checkout.</p>${cards ? `<div style="display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr))">${cards}</div>` : '<p>No verified local deals right now.</p>'}<p><a href="/deals">Browse all Beezio deals</a></p>`,
  };
}
