import {trackVisitorAction} from '../lib/visitorConversionAnalytics';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { townDirectDeals } from '../../shared/townDirectDeals';
import PublicLayout from '../components/layout/PublicLayout';
import { DealCardVisual } from '../components/LocalDealVisual';
import ActivityShareButton from '../components/ActivityShareButton';

export default function TownDirectDealsPage() {
  const { state, city, id } = useParams();
  const [params] = useSearchParams();
  const page = townDirectDeals(state, city);
  if (!page) return <PublicLayout><h1>Town not found</h1><Link to="/deals">Browse Beezio deals</Link></PublicLayout>;
  const { area } = page;
  const daytona = area.city.trim().toLowerCase() === 'daytona beach' && area.state === 'FL';
  const deals = id ? page.deals.filter(deal => deal.id === id) : daytona ? page.deals.filter(deal => deal.photo) : page.deals;
  const carry = params.size ? '?' + params : '';
  // Keep existing query semantics for links that explicitly ask for an in-app filter.
  const browse = new URLSearchParams(params);
  browse.set('city', area.city);
  browse.set('state', area.state);
  return <PublicLayout>
    <nav className="mb-4 flex flex-wrap gap-4" aria-label="Local shopping">
      <Link className="bz-text-link" to={page.townPath + (params.size ? '?' + params : '')}>{area.city} directory</Link>
      <Link className="bz-text-link" to={id ? page.path + carry : '/deals?' + browse}>Browse more deals</Link>
      <Link className="bz-text-link" to="/national-deals">National coupons</Link>
      <Link className="bz-text-link" to="/sell">Post a deal</Link>
    </nav>
    <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">{id ? deals[0]?.offer || 'Offer no longer listed' : `Direct Deals in ${area.city}, ${area.state}`}</h1>
    {id && <Link onClick={()=>trackVisitorAction('town_cta_click',{action_kind:'explore',item_kind:'deal'})} className="bz-button bz-button-gold mt-4 inline-flex" to={page.townPath + carry}>Explore {area.city} on Beezio</Link>}
    <p className="mt-3 text-slate-600">Redeem these offers with the business, not in Beezio checkout.</p>
    {deals.length ? <ul className={'mt-6 grid gap-4 ' + (id ? 'max-w-2xl' : 'sm:grid-cols-2 lg:grid-cols-3')}>
      {deals.map(deal => <li key={deal.id} id={'offer-' + deal.id} className="min-w-0">
        <article className="bz-panel bz-deal-card">
          {(!daytona || deal.photo) && <DealCardVisual photo={deal.photo ?? null} href={deal.url} title={deal.offer} label={deal.art || 'Local offer'} kind={deal.kind} />}
          <div className="p-4">
            <p className="text-sm font-semibold text-slate-700">{deal.merchant}</p>
            {!id && <h2 className="break-words text-lg font-bold"><Link className="bz-text-link" to={deal.sharePath + carry}>{deal.offer}</Link></h2>}
            {deal.art && <p className="font-semibold">{deal.art}</p>}
            {deal.sub && <p className="mt-1 text-sm">{deal.sub}</p>}
            <p className="my-2 break-words text-sm text-slate-600">{deal.terms}</p>
            <div className="flex flex-wrap items-center gap-3">
              <a onClick={()=>trackVisitorAction('local_offer_click',{action_kind:'official_offer',item_kind:'deal'})} className="bz-button bz-button-outline" href={deal.url} target="_blank" rel="noreferrer">See official offer</a>
              <ActivityShareButton compact path={deal.sharePath || page.path} title={deal.offer} />
            </div>
          </div>
        </article>
      </li>)}
    </ul> : <p className="mt-6">{id ? "This deal isn’t currently listed. See the latest local deals above." : "No verified local deals right now."}</p>}
  </PublicLayout>;
}
