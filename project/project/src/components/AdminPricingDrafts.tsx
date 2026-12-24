import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import IntroductoryPromotionPreview from './IntroductoryPromotionPreview';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { launchPromotionRates, launchListingKeys, legacyListingKeys, launchListingRate, launchListingRateCents, launchListingUnlimitedKeys } from '../utils/approvedLaunchRates';
import { draftPriceCents, draftScope, draftMarket, draftMarketTier, listingSlotQuote, pricingOfferOptions } from '../utils/pricingDrafts';

type Draft = { offer_key: string; scope_key: string; target_owner_id: string | null; market_tier: string | null; market_city: string | null; market_state: string | null; price_cents: number | null; term_days: number | null; valid_until: string | null; note: string; };
const input = 'mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2';

export default function AdminPricingDrafts() {
  const { user } = useAuth();
  const [rows, setRows] = useState<Draft[]>([]);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [offer, setOffer] = useState<string>(pricingOfferOptions[0][0]);
  const [price, setPrice] = useState((launchPromotionRates[0].cents/100).toFixed(2));
  const [days, setDays] = useState(String(launchPromotionRates[0].days));
  const [scope, setScope] = useState<'all' | 'individual' | 'town' | 'tier'>('all');
  const [tier, setTier] = useState('small');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [owner, setOwner] = useState('');
  const [expiry, setExpiry] = useState('');
  const [note, setNote] = useState('');
  const [sampleActive, setSampleActive] = useState('5');
  const listingRate = launchListingKeys.some(k=>k===offer);
  const unlimitedRate = launchListingUnlimitedKeys.some(k=>k===offer);
  let sample: ReturnType<typeof listingSlotQuote> | undefined;
  try { if (listingRate && sampleActive.trim()) {
    const proposed = draftPriceCents(price);
    sample = listingSlotQuote(Number(sampleActive),
      unlimitedRate ? launchListingRate.standardMonthlyCents : proposed,
      unlimitedRate ? proposed : launchListingRate.unlimitedMonthlyCents);
  } } catch { /* No quote for invalid inputs. */ }

  async function refresh() {
    const { data, error } = await supabase.from('business_pricing_drafts').select('offer_key,scope_key,target_owner_id,market_tier,market_city,market_state,price_cents,term_days,valid_until,note').order('offer_key');
    if (error) { setReady(false); setNotice('Draft storage is not installed or authorized yet. No pricing was changed.'); return; }
    setRows((data || []) as Draft[]); setReady(true);
  }
  useEffect(() => { void refresh(); }, []);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!ready || !user || busy) return;
    setBusy(true); setNotice('');
    try {
      const price_cents = draftPriceCents(price);
      if (scope === 'individual' && !owner.trim()) throw new Error('Enter a business owner account ID.');
      const target = scope === 'tier' ? draftMarketTier(tier) : scope === 'town' ? {...draftMarket(city, state), market_tier:null} : { ...draftScope(scope === 'individual' ? owner : '', expiry), market_city: null, market_state: null, market_tier:null };
      const term_days = listingRate || days.trim() === '' ? null : Number(days);
      if (term_days !== null && (!Number.isInteger(term_days) || term_days < 1 || term_days > 366)) throw new Error('Duration must be 1–366 days.');
      const { error } = await supabase.from('business_pricing_drafts').upsert({
        offer_key: offer, ...target, price_cents, term_days, note: note.trim(), updated_by: user.id
      }, { onConflict: 'offer_key,scope_key' });
      if (error) throw new Error('Draft was not saved. Check the owner ID and admin access.');
      await refresh(); setNotice('Private proposal saved. No live pricing or payment settings changed.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Draft save failed.'); }
    finally { setBusy(false); }
  }
  function edit(row: Draft) {
    setOffer(row.offer_key); setPrice(row.price_cents === null ? '' : (row.price_cents / 100).toFixed(2));
    setDays(row.term_days === null ? '' : String(row.term_days)); setScope(row.target_owner_id ? 'individual' : row.market_city ? 'town' : row.market_tier ? 'tier' : 'all');
    setTier(row.market_tier || 'small');
    setCity(row.market_city || ''); setState(row.market_state || '');
    setOwner(row.target_owner_id || ''); setExpiry(row.valid_until || ''); setNote(row.note);
  }
  function selectOffer(key: string) {
    const saved = rows.find(row => row.offer_key === key && row.scope_key === 'all');
    if (saved) { edit(saved); return; }
    const launch = launchPromotionRates.find(rate => rate.key === key);
    setOffer(key);
    const listingCents = launchListingRateCents(key);
    setPrice(launch ? (launch.cents/100).toFixed(2) : listingCents !== undefined ? (listingCents/100).toFixed(2) : '');
    setDays(launch ? String(launch.days) : '');
    setScope('all'); setOwner(''); setExpiry(''); setCity(''); setState(''); setNote('');
  }
  return <section className="bz-panel space-y-4 p-5">
    <header><p className="text-xs font-bold uppercase text-amber-800">Private planning only</p><h2 className="text-2xl font-bold">Pricing &amp; sample offer drafts</h2><p className="mt-2 text-sm">Set future rates higher or lower, leave a price undecided, or propose a $0 waiver. The approved launch rate is flat nationwide for each option. Future market-specific proposals and individual fee waivers are optional exceptions, not active prices. Individual offers require a business account ID and expiration. Saving a draft never activates a charge or changes an existing subscription.</p></header>
    <IntroductoryPromotionPreview privateReview />
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={save}>
      <label>Offer or plan<select className={input} value={offer} onChange={e=>selectOffer(e.target.value)}>{pricingOfferOptions.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      <label>Proposed price (USD)<input className={input} inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value)} placeholder="0 = waived" /></label>
      {listingRate ? <p className="self-end text-sm">Billing period: monthly. Five active slots always free.</p> : <label>Duration in days (optional)<input className={input} type="number" min="1" max="366" step="1" value={days} onChange={e=>setDays(e.target.value)} placeholder="Not set" /></label>}
      <label>Applies to<select className={input} value={scope} onChange={e=>setScope(e.target.value as 'all'|'individual'|'town'|'tier')}><option value="all">Standard rate for new offers</option><option value="tier">Market size</option><option value="town">Specific town or market</option><option value="individual">One business sample offer</option></select></label>
      {scope==='tier' && <label>Market size<select className={input} value={tier} onChange={e=>setTier(e.target.value)}><option value="small">Small town</option><option value="medium">Mid-sized market</option><option value="large">Large city</option></select></label>}
      {scope==='town' && <><label>Town or city<input required className={input} value={city} onChange={e=>setCity(e.target.value)} placeholder="Ottumwa" /></label><label>State<input required className={input} value={state} onChange={e=>setState(e.target.value)} placeholder="IA" /></label></>}
      {scope==='individual' && <><label>Verified business owner ID<input required className={input} value={owner} onChange={e=>setOwner(e.target.value)} placeholder="Account UUID" /></label><label>Offer expiration<input required className={input} type="date" value={expiry} onChange={e=>setExpiry(e.target.value)} /></label></>}
      {listingRate && <div className="rounded-lg border bg-amber-50 p-3 sm:col-span-2">
        <h3 className="font-bold">Five reusable active listing slots</h3>
        <p className="text-sm">Choose a flat monthly plan. Remove a listing to free its slot. The selected draft price applies to its capacity tier; the other tier in this example uses the approved nationwide rate. This is not a live bill.</p>
        <label>Example active listing count<input className={input} type="number" min="0" step="1" value={sampleActive} onChange={e=>setSampleActive(e.target.value)} /></label>
        {sample && <p className="mt-2 text-sm font-semibold">{sample.freeUsed} free · {sample.freeAvailable} free slots available · {sample.tier==='free'?'Free tier':sample.tier==='up_to_25'?'Up to 25 active listings':'Unlimited active listings'} · {sample.amountCents===null?'Price undecided':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(sample.amountCents/100)+'/month'} example total</p>}
      </div>}
      <label className="sm:col-span-2">Private note<textarea className={input} maxLength={500} value={note} onChange={e=>setNote(e.target.value)} placeholder="Example: introductory sample, pending owner approval" /></label>
      <button className="bz-button bz-button-gold" disabled={busy||!ready} type="submit">{busy?'Saving…':'Save private draft'}</button>
    </form>
    <p role="status" className="text-sm">{notice}</p>
    {rows.length>0 && <ul className="space-y-2">{rows.map(row=><li key={row.offer_key+row.scope_key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"><div><strong>{pricingOfferOptions.find(([id])=>id===row.offer_key)?.[1] ?? (legacyListingKeys.some(k=>k===row.offer_key) ? 'Historical per-slot draft: '+row.offer_key.replace(/_/g,' ') : row.offer_key)}</strong><p className="text-sm">{row.price_cents===null?'Undecided':row.price_cents===0?'Waived':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(row.price_cents/100)} · {row.target_owner_id?'Individual sample':row.market_city?row.market_city+', '+row.market_state:row.market_tier?row.market_tier+' market':'Standard draft'}{row.term_days?' · '+row.term_days+' days':''}{row.valid_until?' · expires '+row.valid_until:''}</p></div>{legacyListingKeys.some(k=>k===row.offer_key) ? <span className="text-xs text-slate-600">Superseded; not active</span> : <button type="button" className="bz-button bz-button-outline" onClick={()=>edit(row)}>Edit draft</button>}</li>)}</ul>}
    <p className="text-xs text-slate-600">Activation is a separate step: approved quote, eligibility, capacity and matching PayPal amount must be verified before an offer can be sold. Existing billing controls below are unchanged.</p>
  </section>;
}
