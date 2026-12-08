import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { addAffiliateProduct } from '../api/affiliateStore';
import { useAffiliate } from '../contexts/AffiliateContext';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useMarketplaceOffers } from '../hooks/useMarketplaceOffers';
import { matchesOfferArea } from '../../shared/marketplaceOffers';
import { useShoppingArea } from '../hooks/useShoppingArea';
import { readDirectoryLocation } from '../utils/directoryLocation';
import { formatMoneyDisplay } from '../utils/moneyDisplay';
import { resolveProductImageFromList } from '../utils/imageHelpers';
import { describeOfferFulfillment } from '../utils/marketplaceOffers';

type Scope = 'all' | 'local' | 'state' | 'nationwide';

export default function AffiliateProductsPage() {
  const { user, profile } = useAuth();
  const { offers, error, retry } = useMarketplaceOffers('affiliate', user?.id);
  const { isProductSelected, removeProduct, generateAffiliateLink } = useAffiliate();
  const [params, setParams] = useSearchParams();
  const location = useShoppingArea(params, profile);
  const [scope, setScope] = useState<Scope>('all');
  const activeScope = scope;
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const query = search.trim().toLowerCase();
  const visibleOffers = offers?.filter(offer =>
    (offer.commission?.value ?? 0) > 0 &&
    (activeScope === 'all' || matchesOfferArea(offer.fulfillment, location || {}, activeScope)) &&
    [offer.title, offer.seller, offer.category].some(value => value?.toLowerCase().includes(query))
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <Link to="/business?section=affiliate" className="bz-text-link">Back to Affiliate Tools</Link>
      <h1 className="mt-3 text-3xl font-bold">Find affiliate offers</h1>
      <p className="mt-2 text-slate-600">Find commission offers and share a tracked link. Check the pickup location, service area, or shipping before you share.</p>
      <form className="my-4 flex flex-wrap items-end gap-3" key={params.toString()} onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const area = new URLSearchParams({ city: String(fields.get('city')), state: String(fields.get('state')), zip: String(fields.get('zip')) });
        if (!readDirectoryLocation(area)) {
          setActionMessage('Enter a valid U.S. state.');
          return;
        }
        setParams(area);
        setScope('local');
        setActionMessage('');
      }}>
        <label className="grid text-sm font-medium">Buyer city
          <input name="city" className="min-h-11 rounded border px-2" defaultValue={location?.city} />
        </label>
        <label className="grid text-sm font-medium">State
          <input name="state" required maxLength={20} className="min-h-11 w-24 rounded border px-2" defaultValue={location?.state} />
        </label>
        <label className="grid text-sm font-medium">ZIP code
          <input name="zip" pattern="[0-9]{5}" inputMode="numeric" className="min-h-11 w-24 rounded border px-2" defaultValue={location?.zip} />
        </label>
        <button className="min-h-11 rounded bg-slate-900 px-4 font-semibold text-white">Set buyer area</button>
      </form>
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <label className="grid text-sm font-medium">Search
          <input className="min-h-11 rounded border px-2" value={search} onChange={event => setSearch(event.target.value)} placeholder="Offer or business" />
        </label>
        <label className="grid text-sm font-medium">Browse
          <select className="min-h-11 rounded border px-2" value={activeScope} onChange={event => setScope(event.target.value as Scope)}>
            <option value="all">All eligible offers</option>
            <option value="local" disabled={!location}>Local</option>
            <option value="state" disabled={!location}>Statewide</option>
            <option value="nationwide">Nationwide</option>
          </select>
        </label>
      </div>
      <p role="status" className="my-3 text-sm text-slate-700">{actionMessage}</p>
      {error ? <p role="alert">{error} <button className="underline" onClick={retry}>Try again</button></p> :
        !visibleOffers ? <p role="status">Loading affiliate offers…</p> :
        !visibleOffers.length ? <p>No affiliate offers match this search.</p> :
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleOffers.map(offer => {
            const image = resolveProductImageFromList(offer.images);
            const added = isProductSelected(offer.id);
            const commission = offer.commission;
            return (
              <li className="overflow-hidden rounded-xl border bg-white" key={offer.id}>
                {image && <img src={image} alt="" loading="lazy" className="h-44 w-full bg-slate-50 object-contain" />}
                <div className="space-y-2 p-4">
                  <p className="text-sm text-slate-600">{offer.seller}</p>
                  <h2 className="text-lg font-semibold"><Link className="underline" to={'/product/' + offer.id}>{offer.title}</Link></h2>
                  <p className="text-sm">{describeOfferFulfillment(offer.fulfillment)}</p>
                  <p>{formatMoneyDisplay(offer.price)}</p>
                  {commission && <p className="font-semibold text-emerald-800">{commission.type === 'flat'
                    ? `Earn ${formatMoneyDisplay(commission.value)} per item sold`
                    : `Earn ${commission.value}% commission`}</p>}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="min-h-11 rounded bg-slate-900 px-3 font-semibold text-white"
                      disabled={Boolean(busy)} onClick={async () => {
                        setBusy(offer.id);
                        setActionMessage('');
                        try {
                          if (added) await removeProduct(offer.id);
                          else await addAffiliateProduct(offer.id);
                          window.dispatchEvent(new Event('affiliate-products-changed'));
                          setActionMessage(added ? 'Offer removed from your store.' : 'Offer added to your store.');
                        } catch (error) {
                          setActionMessage(error instanceof Error ? error.message : 'Could not update your store.');
                        } finally {
                          setBusy('');
                        }
                      }}>{busy === offer.id ? 'Saving…' : added ? 'Remove from my store' : 'Add to my store'}</button>
                    <button type="button" className="min-h-11 rounded border px-3 font-semibold disabled:opacity-60" disabled={!added} onClick={async () => {
                      try {
                        const link = generateAffiliateLink(offer.id);
                        if (!link) throw new Error('Your affiliate link is unavailable.');
                        await navigator.clipboard.writeText(link);
                        setActionMessage('Tracked link copied for ' + offer.title + '.');
                      } catch {
                        setActionMessage('Could not copy your tracked link. Try again.');
                      }
                    }}>Copy tracked link</button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>}
    </main>
  );
}
