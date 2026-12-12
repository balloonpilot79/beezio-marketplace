import { useState, type ReactNode } from 'react';
import TownHomeProductRail from './TownHomeProductRail';
import B2BTownPlacements from './B2BTownPlacements';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { Link, useSearchParams } from 'react-router-dom';
import { localFrontDoorCategoryPath, localFrontDoorOptions, localFrontDoorScopePath } from '../utils/localFrontDoorRouting';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import { withRecruitCode } from '../utils/referralSharing';

export default function TownLinks({ area, directoryPath, share, productRail = false }: { area: DirectoryLocation | null; directoryPath?: string; share?: ReactNode; productRail?: boolean }) {
  const [params] = useSearchParams();
  const { user, hasRole } = useAuth();
  const canManage = Boolean(user && (hasRole('seller') || hasRole('admin')));
  const [moreOpen, setMoreOpen] = useState(false);
  const query = params.toString();
  const recruit = params.get('recruit') || params.get('influencer') || params.get('ic');
  const claim = withDirectoryLocation(canManage ? '/business/community' : withRecruitCode('/signup?intent=community', recruit), area);
  const sell = withDirectoryLocation(canManage ? '/store-builder' : withRecruitCode('/signup?intent=sell', recruit), area);
  const addProduct = withDirectoryLocation(canManage ? '/business/products/add' : withRecruitCode('/seller/signup', recruit), area);
  const path = (id: string) => localFrontDoorCategoryPath(id, area, query) || '/home?changeLocation=1';
  const nationwide = localFrontDoorScopePath('nationwide', area, query);
  return <>
    <section aria-label="Sell on Beezio" className="my-3 rounded-xl border border-amber-200 bg-amber-50 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-950">{area?.city ? `Got something to sell in ${area.city}?` : 'Got something to sell?'}</h2>
          <p className="text-sm text-slate-700">List your own products free. Sell locally or ship to a wider market.</p>
        </div>
        <Link className="discovery-button discovery-gold" to={addProduct}>{canManage ? 'Add a product' : 'Sell Here'}</Link>
      </div>
      <p className="mt-2 text-sm text-slate-700">
        Earn on qualifying product promotions or referrals. <Link className="font-semibold underline" to="/earn">See ways to earn</Link>
      </p>
    </section>
    <nav className="town-quick-links" aria-label="Explore the town">
    <div className="town-main-links">
      <Link className="discovery-button discovery-gold" to={path('shop')}>Shop local</Link>
      <Link className="discovery-button" to={directoryPath || path('directory')}>Business directory</Link>
      <Link className={productRail ? "discovery-button town-nationwide-link" : "discovery-button"} to={nationwide}>Shop nationwide</Link>
    </div>
    {productRail && <TownHomeProductRail area={area} marketplacePath={nationwide + "&sort=newest"} />}
    <details className="town-more-links" onToggle={event => setMoreOpen(event.currentTarget.open)}>
      <summary>More around town</summary>
      <div>
        {localFrontDoorOptions.filter(([id]) => id !== 'shop' && id !== 'directory').map(([id,label]) =>
          <Link key={id} to={path(id)}>{label}</Link>)}
        {area?.state && <Link to={localFrontDoorScopePath('state', area, query)}>Shop statewide</Link>}
        <Link to={withDirectoryLocation("/local-plan", area)}>Find businesses &amp; plan an event</Link>
        {!area?.city && <>
          <Link to={claim}>{canManage ? 'Manage your directory page' : 'List or add your business free'}</Link>
          <Link to={sell}>{canManage ? 'Customize your online store' : 'Open a free store'}</Link>
        </>}
        <Link to="/earn">Earn by promoting</Link>
      </div>
      {share && <div className="town-share-footer">{share}</div>}
      {moreOpen && area?.city && <B2BTownPlacements key={area.state + area.city} location={area} />}
    </details>
  </nav>
  {area?.city && <section aria-label="For local businesses" className="my-3 rounded-xl border border-amber-200 bg-amber-50 p-3 sm:p-4">
    <h2 className="text-base font-bold text-slate-950">Get your business in front of local shoppers.</h2>
    <p className="mt-1 text-sm text-slate-700">Help people in {area.city} find your business, shop your products, or discover your next special.</p>
    <div className="mt-3 flex flex-wrap gap-2">
      <Link className="discovery-button discovery-gold" to={claim}>{canManage ? 'Manage your directory page' : 'List your business free'}</Link>
      <Link className="discovery-button" to={sell}>{canManage ? 'Customize your online store' : 'Open a free store'}</Link>
      <Link className="discovery-button" to={withDirectoryLocation('/business/promotions', area)}>Explore local promotions</Link>
    </div>
  </section>}
  </>;
}
