import { townSavings } from './savingsCatalog.ts';
import { mergeCampaigns, campaignRegistry } from './corporateCampaigns.ts';
import { corporateCouponFeed, isCorporateCouponMerchant } from './corporateCouponPolicy.ts';
import { verifiedCouponAffiliateLink } from './couponAffiliateLinks.ts';
import { couponPlacement } from './couponPlacement.ts';
import { couponIllustration } from './couponIllustration.ts';
import curatedFeed from '../public/data/local-specials.json' with { type: 'json' };
import { currentTownSpecials, regionalAttractionSpecials, nationalTravelSpecials, specialTime } from '../src/utils/townSpecials.ts';
import { regionalDestinationList,travelRegion } from '../src/utils/travelRegions.ts';
import { normalizeUsState } from '../src/utils/locationMatching.ts';
import { validContentId } from './townContentPaths.ts';
import { townPath } from './townSeo.ts';
import { currentTownMenuValues, menuValues } from './townMenuValue.ts';
import { chainDealVisual, reviewedDealPhoto } from '../src/utils/reviewedDealPhoto.ts';
import { isAttractionPhotoHeld, moreAttractionOffersLabel } from '../src/utils/attractionPhotoReview';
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
  endsAt?: string;
  art?: string;
  kind?: string;
  publicCoupon?: boolean;
  sharePath?: string;
  photo?: DealPhoto | null;
  affiliate?: ReturnType<typeof verifiedCouponAffiliateLink>;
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
for (const row of menuValues) addArea(row.city,row.state);
for (const row of campaignRegistry.campaigns.flatMap(c=>c.locations)) addArea(row.city,row.state);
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
  const curated = currentTownSpecials(corporateCouponFeed(mergeCampaigns(curatedFeed)), area, now).map((deal): LocalDeal => ({
    id: deal.id, merchant: deal.merchant, offer: deal.title, terms: deal.description, art: deal.priceLabel, kind: deal.category, publicCoupon: Boolean(deal.category),
    endsAt: deal.endsAt,
    sub: [deal.availabilityLabel, deal.expiryKind==='review'&&deal.merchantEndsAt?'Ends '+specialTime(Date.parse(deal.merchantEndsAt)-1,deal.timezone):undefined, (deal.expiryKind==='review'?'Recheck by ':'Ends ') + specialTime(deal.ends - 1, deal.timezone),
      deal.audience === 'resident-only' ? 'Resident eligibility required' : undefined].filter(Boolean).join(' · '),
    url: deal.sourceUrl,
    photo: reviewedDealPhoto({ id: deal.id, offer: deal.title, merchant:deal.merchant,category:deal.category }),
  }));
  const { localDeals } = currentEditorialDeals(town.market.slice(0, -3), town.state, now);
  const merged: LocalDeal[] = localDeals.filter(deal=>isCorporateCouponMerchant(deal.merchant)).map((deal: LocalDeal) => ({
    ...deal, photo: reviewedDealPhoto(deal),
  }));
  const visitor = visitorMarket(area);
  if (visitor && now < visitorOffersReviewBy) {
    const [merchant, ...offer] = visitor.offer.split(': ');
    const id = 'visitor-' + visitor.photo;
    if (isCorporateCouponMerchant(merchant)) merged.push({
      id, merchant, offer: offer.join(': '), terms: visitor.terms, url: visitor.redeem,
      kind: 'Things to do',
      photo: { url: '/tourism/' + visitor.photo + '.webp', alt: visitor.alt, source: visitor.source,
        credit: visitor.credit, license: visitor.license },
    });
  }
  const menu = currentTownMenuValues(area, now).map((item):LocalDeal=>({
    id:item.id,merchant:item.merchant,offer:item.title,terms:item.terms,
    url:item.url,kind:'restaurant',publicCoupon:false,
    sub:(item.nearbyMiles===undefined?'':'Nearby in '+item.city+', '+item.state+' · ')+item.address+' · Advertised menu deal · Recheck by '+new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'America/Chicago'}).format(Date.parse(item.reviewBy)),
    photo:chainDealVisual(item.merchant,item.photoKey),
  }));
  const deals = Array.from(new Map([...merged, ...curated, ...menu].map(deal => [deal.id, deal])).values());
  const regionalAttractions = regionalAttractionSpecials(corporateCouponFeed(mergeCampaigns(curatedFeed)), area, now);
  const nationalAttractions=nationalTravelSpecials(corporateCouponFeed(mergeCampaigns(curatedFeed)),now).filter(deal=>deal.category==='attraction' && !(deal.destination.state===area.state && deal.destination.city.toLowerCase()===area.city.toLowerCase()));
  return { path, townPath: town.path, area, regionalAttractions, nationalAttractions, deals: deals.filter(deal => validContentId(deal.id)).map(deal => ({ ...deal, sharePath: path + '/' + deal.id, affiliate: couponPlacement(deal.kind) !== 'daily' ? verifiedCouponAffiliateLink(deal.id, now) : null })) };
}

export function townDirectDealSitemapUrls(now = Date.now()) {
  return [...areas.keys()].sort().flatMap(market => {
    const page = townDirectDeals(market.slice(-2), market.slice(0, -3), now);
    return page?.deals.length ? [SEARCH_ORIGIN + page.path] : [];
  });
}

export function townIndividualDealSitemapUrls(now = Date.now()) {
  return [...areas.keys()].sort().flatMap(market => {
    const page = townDirectDeals(market.slice(-2), market.slice(0, -3), now);
    return page?.deals.map(deal => SEARCH_ORIGIN + deal.sharePath) ?? [];
  });
}

export function townDirectDealSearchData(state: string, city: string, now = Date.now(), id?: string) {
  const page = townDirectDeals(state, city, now);
  if (!page) return;
  const place = page.area.city + ', ' + page.area.state;
  const deal = id ? page.deals.find(row => row.id === id) : undefined;
  const visible = id ? (deal ? [deal] : []) : page.deals;
  const title = id ? (deal ? `${deal.offer} at ${deal.merchant} in ${place} | Beezio` : 'Offer no longer listed | Beezio')
    : `Coupons & Deals in ${place} | Beezio`;
  const canonical = SEARCH_ORIGIN + page.path + (id ? '/' + id : '');
  const description = deal ? [deal.terms, deal.sub].filter(Boolean).join(' ') : visible.length ?
    `Find current local coupons and deals in ${place}, with savings, dates, restrictions and direct links to the businesses.` :
    `No verified local deals in ${place} right now. Browse other Beezio offers.`;
  const renderCard = (deal: typeof visible[number]) => {
    const photo = deal.photo;
    const photoHtml = photo ? `<figure style="margin:0"><img src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.alt)}" width="640" height="360" loading="lazy" style="display:block;width:100%;height:auto;object-fit:${photo.brandMark||photo.brandSign?'contain':'cover'}">${photo.source ? `<figcaption style="font-size:11px;line-height:1.25;color:#475569;margin:0;padding:4px 6px;overflow-wrap:anywhere"><a href="${escapeHtml(photo.source)}">${photo.brandMark?'Logo':photo.brandSign?'Brand sign photo':'Photo'}: ${escapeHtml(photo.credit)}</a>${photo.license ? ` · <a href="${escapeHtml(photo.license)}">${escapeHtml(photo.licenseLabel || 'License')}</a>` : ''}</figcaption>` : ''}</figure>` : '';
    return `<article id="offer-${escapeHtml(deal.id)}" style="border:1px solid #ddd;border-radius:12px;padding:16px;overflow-wrap:anywhere">${photoHtml}${id ? '' : `<h2><a href="${escapeHtml(deal.sharePath)}">${escapeHtml(deal.offer)}</a></h2>`}<p><strong>${escapeHtml(deal.merchant)}</strong></p>${deal.art ? `<p><strong>${escapeHtml(deal.art)}</strong></p>` : ''}${deal.sub ? `<p>${escapeHtml(deal.sub)}</p>` : ''}<p>${escapeHtml(deal.terms)}</p><p><a href="${escapeHtml(deal.url)}">See official offer</a></p>${deal.affiliate ? `<p>Beezio may earn a commission if you book through this link. <a href="${escapeHtml(deal.affiliate.url)}" rel="sponsored noopener noreferrer">Compare booking options</a></p>` : ''}</article>`;
  };
  const renderHeldLinks=(rows:{id:string;title:string;merchant:string;url:string;details?:string;terms?:string}[])=>rows.length?`<details class="bz-source-list" data-attraction-source-list open><summary>${moreAttractionOffersLabel} (${rows.length})</summary><p>Current offers from their official sources. Venue photos are not yet approved.</p><ul>${rows.map(x=>`<li data-attraction-source="${escapeHtml(x.id)}"><a href="${escapeHtml(x.details||x.url)}">${escapeHtml(x.title+' · '+x.merchant)}</a>${x.terms?`<small>${escapeHtml(x.terms)}</small>`:''}${x.details?` · <a href="${escapeHtml(x.url)}">Official offer</a>`:''}</li>`).join('')}</ul></details>`:'';
  const renderOtherLinks=(rows:typeof visible)=>rows.length?`<details class="bz-source-list" open><summary>More official offers (${rows.length})</summary><ul>${rows.map(x=>`<li><a href="${escapeHtml(x.sharePath||x.url)}">${escapeHtml(x.offer+' · '+x.merchant)}</a><small>${escapeHtml([x.sub,x.terms].filter(Boolean).join(' · '))}</small> · <a href="${escapeHtml(x.url)}">Official offer</a></li>`).join('')}</ul></details>`:'';
  const cards = id ? visible.map(renderCard).join('') : [
    ['daily','Daily Deals'],['attractions','Attractions'],['lodging','Lodging']
  ].map(([key,label])=>{const rows=visible.filter(deal=>couponPlacement(deal.kind)===key);return rows.length?'<section data-coupon-placement="'+key+'"><h2>'+label+'</h2><div style="display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr))">'+rows.filter(deal=>!isAttractionPhotoHeld(deal.id)&&deal.photo).map(renderCard).join('')+'</div>'+renderHeldLinks(rows.filter(deal=>isAttractionPhotoHeld(deal.id)).map(deal=>({id:deal.id,title:deal.offer,merchant:deal.merchant,url:deal.url,details:deal.sharePath,terms:deal.sub})))+renderOtherLinks(rows.filter(deal=>!isAttractionPhotoHeld(deal.id)&&!deal.photo))+'</section>':''}).join('');
  const regionalRows=id?[]:regionalDestinationList(page.regionalAttractions,page.nationalAttractions,page.area.state);
  const regionalCards = regionalRows.filter(item=>!isAttractionPhotoHeld(item.id)).map(item=>{const photo=reviewedDealPhoto({id:item.id,offer:item.title});return `<article>${photo?`<figure><img src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.alt)}" width="640" height="360" loading="lazy" style="width:100%;height:auto;max-width:640px"><figcaption style="font-size:11px;line-height:1.25;color:#475569;margin:0;padding:4px 6px;overflow-wrap:anywhere"><a href="${escapeHtml(photo.source||item.sourceUrl)}">Photo: ${escapeHtml(photo.credit||'')}</a>${photo.license?` · <a href="${escapeHtml(photo.license)}">${escapeHtml(photo.licenseLabel||'License')}</a>`:''}</figcaption></figure>`:''}<h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.merchant)} · Destination: ${escapeHtml(item.destination.city + ', ' + item.destination.state)}</p><p>${escapeHtml(item.description)}</p><p>${escapeHtml(item.availabilityLabel || '')}</p><p><a href="${escapeHtml(item.sourceUrl)}">View official offer</a></p></article>`}).join('')+renderHeldLinks(regionalRows.filter(item=>isAttractionPhotoHeld(item.id)).map(item=>({id:item.id,title:item.title,merchant:item.merchant,url:item.sourceUrl,terms:'Destination: '+item.destination.city+', '+item.destination.state+' · '+(item.availabilityLabel||'')})));
  const regionalSection=regionalCards?`<section data-coupon-placement="attractions"><h2>${escapeHtml(travelRegion(page.area.state)||'Regional')} and nearby attraction savings</h2><p>Plan a visit; destination offers are not necessarily located in ${escapeHtml(page.area.city)}.</p>${regionalCards}<p><a href="/national-deals#travel-deals">Explore all national destinations</a></p></section>`:'';
  const savings = id ? [] : townSavings(page.area.state,visible.length,now,page.area.city).filter(entry=>entry.kind!=='finder');
  const savingsSection = savings.length ? '<section><h2>National and regional chain offers</h2><p>These offers are redeemed directly with merchants. Choose your participating location; store participation is not verified.</p>'+savings.map(entry=>`<article><h3>${escapeHtml(entry.title)}</h3><p>${escapeHtml(entry.merchant)} · ${entry.placementScope==='national-check'?'Local branch not verified':'Directory chain evidence; local redemption not guaranteed'}</p><p>${escapeHtml(entry.terms)}</p><a href="${escapeHtml(entry.url)}">View offer source</a></article>`).join('')+'</section>':'';
  const firstPhoto = visible.find(deal => deal.photo)?.photo?.url;
  return {
    title, description, canonical, shareLabel:deal?'Local business: '+deal.merchant:undefined, noindex: !visible.length, missing: Boolean(id && !deal),
    image: firstPhoto ? new URL(firstPhoto, SEARCH_ORIGIN).href : DEFAULT_PUBLIC_SHARE_IMAGE,
    content: `<p><a href="${page.townPath}">${escapeHtml(page.area.city)} directory</a></p><h1>${escapeHtml(id ? (deal?.offer ?? 'Offer no longer listed') : 'Coupons & Deals in ' + place)}</h1>${id ? `<p><a href="${page.path}">Current offers in ${escapeHtml(page.area.city)}</a></p>` : ''}<p>Redeem these offers with the business, not in Beezio checkout.</p>${cards ? `<div>${cards}</div>` : '<p>No verified local deals right now.</p>'}${savingsSection}${regionalSection}<p><a href="/deals">Browse all Beezio deals</a></p>${id ? '' : `<aside><h2>Want your business promoted?</h2><p><a href="mailto:support@beezio.co?subject=${encodeURIComponent('Promote my business in ' + place)}">Message Beezio</a> and tell us about a real special.</p></aside>`}`,
  };
}
