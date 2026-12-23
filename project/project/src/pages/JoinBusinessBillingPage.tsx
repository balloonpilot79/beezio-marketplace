import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import BusinessPublicProfileEditor from '../components/BusinessPublicProfileEditor';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { supabase } from '../lib/supabase';
import { normalizeUsState } from '../utils/locationMatching';
import { setPostAuthPath } from '../utils/storefrontScope';
import { businessBillingRequest, businessTypes, cents, isBusinessType, isBusinessCheckoutId, isVerifiedBusinessEnrollment, plansForBusiness, trustedPayPalApproval,
  b2bSignupPath, type BillingPlan, type BillingSettings, type BoostProduct, type BusinessType, type Entitlement } from '../utils/businessBillingClient';

const input = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2';
const primary = 'bz-button bz-button-gold';
const outline = 'bz-button bz-button-outline';
const planPerks: Record<string, string[]> = {
  free_directory: ['Basic town directory listing: name, address, phone, and category.'],
  free_seller: ['Set your asking price and keep it. Buyer price includes Beezio margin, payment processing, and any seller-set affiliate bounty.'],
  verified_pro: ['Clickable website and booking links', 'Photo gallery and quote-request button', '1 Weekly Boost per paid month', 'Unlimited included Daily Deals'],
  category_sponsor: ['Everything in Verified Pro', 'Top 3 Recommended Local Pro placement in your town and trade, subject to verified availability', '2 Weekly Boosts per paid month'],
  pro_retailer: ['0% Beezio platform fee; processing and any seller-set affiliate bounty still apply', '2 Weekly Boosts per paid month', 'Priority town directory placement', 'Unlimited included Daily Deals'],
  enterprise_retailer: ['0% Beezio platform fee; processing and any seller-set affiliate bounty still apply', 'Unlimited SKUs in up to 5 towns', '2 Monthly Featured Storefront slots per paid month', 'Unlimited included Daily Deals'],
  re_agent: ['Up to 15 active properties', 'Agent badge after verification', '2 Weekly Boosts per paid month', 'Unlimited included Daily Deals'],
  re_brokerage: ['Unlimited office listings', 'Agent roster page', '2 Monthly Town Spotlight banners per paid month', 'Unlimited included Daily Deals'],
  auto_independent: ['Up to 35 active vehicles', 'CSV and supported inventory-feed sync', '4 Weekly Vehicle Boosts per paid month', 'Unlimited included Daily Deals'],
  auto_franchise: ['Unlimited vehicles', 'Top-of-town Automotive placement, subject to verified availability', '4 Monthly Featured Vehicle slots per paid month', 'Unlimited included Daily Deals'],
};

function displayedPerks(plan: BillingPlan) {
  const bullets = (plan.perks as { bullets?: unknown } | null)?.bullets;
  if (Array.isArray(bullets) && bullets.length && bullets.length <= 20 &&
      bullets.every(bullet => typeof bullet === 'string' && bullet.length <= 240)) return bullets as string[];
  return planPerks[plan.plan_slug] || [];
}

export default function JoinBusinessBillingPage() {
  const { user, loading: authLoading } = useAuth();
  const [params, setParams] = useSearchParams();
  const fromType = params.get('business') || '';
  const requestedPlan = params.get('plan') || '';
  const [businessType, setBusinessType] = useState<BusinessType>(isBusinessType(fromType) ? fromType : 'retail');
  const [planSlug, setPlanSlug] = useState(requestedPlan);
  const [catalog, setCatalog] = useState<{ plans: BillingPlan[]; products: BoostProduct[]; settings: BillingSettings }>();
  const [billingAvailable, setBillingAvailable] = useState(false);
  const [registryReady, setRegistryReady] = useState(false);
  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [error, setError] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [reload, setReload] = useState(0);
  const requestIds = useRef(new Map<string, string>());
  const locks = useRef(false);
  const processedReturn = useRef('');

  // New paid enrollment awaits the owner’s approved price catalog. Existing entitlements remain intact.
  const choices = plansForBusiness(catalog?.plans || [], businessType).filter(plan => plan.price_cents === 0);
  const selected = choices.find(plan => plan.plan_slug === planSlug) || choices[0];
  const paidPlan = catalog?.plans.find(plan => plan.plan_slug === entitlement?.plan_slug);
  const active = isVerifiedBusinessEnrollment(entitlement, paidPlan);
  const currentPaid = active && Boolean(paidPlan?.price_cents);
  const checkoutId = params.get('b2b_checkout') || '';
  const paypalReturn = params.get('paypal') || '';
  const resume = '/join-business?' + new URLSearchParams({ business: businessType, ...(selected ? { plan: selected.plan_slug } : {}) });
  const signIn = '/auth/login?' + new URLSearchParams({ audience: 'business', next: resume });

  useEffect(() => {
    let dead = false;
    void Promise.all([
      supabase.from('subscription_plans').select('plan_slug,business_type,display_name,price_cents,currency,affiliate_commission_bps,zero_platform_fee,weekly_boost_credits,monthly_boost_credits,perks'),
      supabase.from('boost_products').select('product_slug,display_name,price_cents,currency,duration_days,affiliate_commission_bps,kind'),
      supabase.from('platform_settings').select('billing_enabled,paid_boosts_enabled,paid_subscriptions_enabled,paid_daily_deals_enabled,referral_commissions_enabled').eq('id', 1).single(),
    ]).then(([plans, products, settings]) => {
      if (dead) return;
      if (plans.error || products.error || settings.error || !settings.data) {
        setCatalogError('The business plan catalog is not available yet. No payment has been started.'); return;
      }
      setCatalog({ plans: (plans.data || []) as BillingPlan[], products: (products.data || []) as BoostProduct[], settings: settings.data as BillingSettings });
    }).catch(() => { if (!dead) setCatalogError('Could not load the business plan catalog.'); });
    return () => { dead = true; };
  }, []);

  useEffect(() => {
    setEntitlement(null);
    setBillingAvailable(false);
    setRegistryReady(false);
    if (!user?.id) return;
    const controller = new AbortController();
    businessBillingRequest('status', {}, controller.signal)
      .then(result => { if (!controller.signal.aborted) { setEntitlement(result.entitlement || null); setBillingAvailable(true); setRegistryReady(result.registryReady === true); } })
      .catch(() => { if (!controller.signal.aborted) setError('Could not verify your business billing status. No new payment was started.'); });
    return () => controller.abort();
  }, [user?.id, reload]);

  useEffect(() => {
    if (!user?.id || !paypalReturn || !isBusinessCheckoutId(checkoutId)) return;
    const key = checkoutId + ':' + paypalReturn;
    if (processedReturn.current === key) return;
    processedReturn.current = key;
    if (paypalReturn === 'subscription') {
      setNotice('PayPal approval returned. Benefits activate after Beezio verifies the payment. Refresh status to check.'); return;
    }
    if (paypalReturn === 'cancelled') {
      setNotice('PayPal checkout was canceled. No new payment was requested.'); return;
    }
    if (paypalReturn !== 'approved') return;
    setBusy('capture');
    void businessBillingRequest('capture', { checkoutId }).then(result => {
      setNotice(result.paid ? 'Payment verified. Check your promotion status.' : 'Waiting for PayPal payment verification.');
      setReload(x => x + 1);
      const next = new URLSearchParams(params);
      for (const name of ['b2b_checkout', 'paypal', 'token', 'PayerID']) next.delete(name);
      setParams(next, { replace: true });
    }).catch(reason => { setError(reason instanceof Error ? reason.message : 'Could not verify checkout.'); }).finally(() => setBusy(''));
  }, [user?.id, checkoutId, paypalReturn, params, setParams]);

  function requestId(action: string, fields: Record<string, unknown>) {
    const key = JSON.stringify([action, fields]);
    let id = requestIds.current.get(key);
    if (!id) { id = crypto.randomUUID(); requestIds.current.set(key, id); }
    return id;
  }

  async function run(action: 'join' | 'purchase', payload: Record<string, unknown>) {
    if (locks.current || busy) return;
    locks.current = true;
    setBusy(action); setError(''); setNotice('');
    try {
      const result = await businessBillingRequest(action, { ...payload, requestId: requestId(action, payload) });
      if (result.checkoutUrl) window.location.assign(trustedPayPalApproval(result.checkoutUrl));
      else {
        setEntitlement(result.entitlement ?? entitlement);
        setNotice(action === 'join' ? 'Your enrollment was received. Check status below before relying on paid benefits.' : 'Check status below for your promotion.');
        setReload(x => x + 1);
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not continue.'); }
    finally { locks.current = false; setBusy(''); }
  }

  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || selected.price_cents !== 0 || !user?.id || !billingAvailable) return;
    const f = new FormData(event.currentTarget);
    const state = normalizeUsState(String(f.get('state') || ''));
    if (!state) { setError('Enter a valid US state.'); return; }
    void run('join', { businessType, planSlug: selected.plan_slug, state, businessName: String(f.get('businessName') || '').trim(),
      city: String(f.get('city') || '').trim(), phone: String(f.get('phone') || '').trim(), email: String(f.get('email') || '').trim(),
      address: String(f.get('address') || '').trim(), trade: String(f.get('trade') || '').trim() });
  }

  async function redeem(kind: 'weekly' | 'monthly' | 'daily_deal', target: string | null, startsAt?: string) {
    if (locks.current || busy) return;
    locks.current = true;
    setBusy('redeem'); setError(''); setNotice('');
    try {
      const { error: failure } = await supabase.rpc('b2b_redeem_credit', { p_kind: kind, p_target: target, p_starts_at: startsAt || null });
      if (failure) throw new Error(failure.message);
      setNotice(kind === 'daily_deal' ? 'Your included Daily Deal was scheduled.' : 'Your included boost credit was applied.'); setReload(x => x + 1);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The credit could not be applied.'); }
    finally { locks.current = false; setBusy(''); }
  }

  const allowPaid = Boolean(registryReady && catalog?.settings.billing_enabled && catalog.settings.paid_subscriptions_enabled);
  const includedDaily = Boolean(currentPaid && entitlement?.free_daily_deals);
  const products: BoostProduct[] = []; // No new optional paid purchases until approved prices are published.
  return <PublicLayout contentClassName="max-w-5xl space-y-6">
    <header><p className="font-semibold text-amber-800">Beezio for businesses</p><h1 className="text-3xl font-bold sm:text-5xl">Join your local marketplace</h1>
      <p className="mt-3">Start with a free account. New flat launch prices are approved; purchasing is not open yet. Existing subscriptions and included credits remain available.</p></header>
    {catalogError && <p role="alert">{catalogError}</p>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-amber-50 p-3">{notice}</p>}
    <p><Link to="/sell#business-types" className="bz-text-link">Choose setup tools for your business type</Link> · <Link to="/pricing" className="bz-text-link">How pricing works</Link></p>
    <form className="space-y-4" onSubmit={join}>
      <label className="block max-w-sm font-semibold">Business type
        <select className={input} value={businessType} onChange={event => {
          if (isBusinessType(event.target.value)) { setBusinessType(event.target.value); setPlanSlug(''); }
        }}>{Object.entries(businessTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      </label>
      <fieldset>
        <legend className="mb-2 text-xl font-bold">Choose a plan</legend>
        {!catalog && !catalogError && <p role="status">Loading plans…</p>}
        {catalog && !choices.length && <p>No plans are available for this business type yet.</p>}
        <div className="grid gap-3 sm:grid-cols-3">{choices.map(plan => <label className="bz-panel block border p-4 has-[:checked]:border-amber-500" key={plan.plan_slug}>
          <input type="radio" name="plan" checked={selected?.plan_slug === plan.plan_slug} onChange={() => setPlanSlug(plan.plan_slug)} />
          <span className="ml-2 font-semibold">{plan.display_name}</span>
          <strong className="mt-2 block text-xl">{cents(plan.price_cents)} / month</strong>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{displayedPerks(plan).map(perk => <li key={perk}>{perk}</li>)}</ul>
        </label>)}</div>
      </fieldset>
      {authLoading ? <p role="status">Checking your account…</p> : !user ? <div className="bz-panel space-y-3 p-4">
        <p>Create or sign in to a verified Beezio account before you submit business details or continue to PayPal.</p>
        <div className="flex flex-wrap gap-2"><Link className={primary} to={b2bSignupPath(resume)} onClick={() => setPostAuthPath(resume)}>Create a free business account</Link>
          <Link className={outline} to={signIn}>Sign in to continue</Link></div>
      </div> : <>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>Business name<input className={input} required name="businessName" maxLength={100} autoComplete="organization" /></label>
          <label>Town<input className={input} required name="city" maxLength={80} autoComplete="address-level2" /></label>
          <label>State<input className={input} required name="state" maxLength={30} placeholder="IA" autoComplete="address-level1" /></label>
          <label>Business phone<input className={input} required name="phone" type="tel" maxLength={25} autoComplete="tel" /></label>
          <label>Public business address (optional)<input className={input} name="address" maxLength={180} autoComplete="street-address" /></label>
          <label>Public trade or category (optional)<input className={input} name="trade" maxLength={80} placeholder="e.g. Tree trimming" /></label>
          <label>Business email<input className={input} required name="email" type="email" maxLength={254} value={user.email || ""} readOnly autoComplete="email" /></label>
        </div>
        <button className={primary} disabled={Boolean(busy) || !billingAvailable || !selected || (selected.price_cents > 0 && !allowPaid)}>
          {busy === 'join' ? 'Submitting…' : selected?.price_cents ? 'Continue to PayPal' : 'Activate free plan'}
        </button>
        {Boolean(selected?.price_cents) && !allowPaid && <p>Paid upgrades are not available for checkout right now.</p>}
      </>}
    </form>
    {user && <section className="bz-panel space-y-3 p-4" aria-labelledby="billing-status">
      <h2 id="billing-status" className="text-xl font-bold">Your business status</h2>
      {entitlement ? <p>Plan: <strong>{paidPlan?.display_name || entitlement.plan_slug}</strong>. Status: <strong>{active ? 'Active' : entitlement.status === 'active' ? 'Awaiting renewal verification' : entitlement.status}</strong>.</p>
        : <p>No verified enrollment is shown.</p>}
      <button type="button" className={outline} disabled={Boolean(busy)} onClick={() => setReload(x => x + 1)}>Refresh business status</button>
      {currentPaid && <p>Included credits: {entitlement?.weekly_boost_credits || 0} weekly, {entitlement?.monthly_boost_credits || 0} monthly.</p>}
      {currentPaid && entitlement?.free_daily_deals && <p>Daily Deals are included in your active paid plan.</p>}
    </section>}
    {user && entitlement && <BusinessPublicProfileEditor key={user.id} ownerId={user.id}
      activePaidPlan={currentPaid ? entitlement.plan_slug : undefined} />}
    {user && active && (products.length > 0 || includedDaily || Boolean(entitlement?.weekly_boost_credits || entitlement?.monthly_boost_credits)) && <section className="space-y-3" aria-labelledby="business-promotions">
      <h2 id="business-promotions" className="text-xl font-bold">Promote your business</h2>
      <PromotionForm ownerId={user.id} products={products} busy={Boolean(busy)} purchaseAvailable={Boolean(registryReady && catalog?.settings.billing_enabled)}
        weekly={currentPaid ? entitlement?.weekly_boost_credits || 0 : 0} monthly={currentPaid ? entitlement?.monthly_boost_credits || 0 : 0}
        dailyIncluded={includedDaily}
        purchase={(productSlug, targetId, startsAt, timezone) => run('purchase', { productSlug, targetId, startsAt, timezone })}
        redeem={redeem} />
    </section>}
    <p className="text-sm text-slate-600">Paid benefits are based on confirmed payments and verified eligibility. Existing subscriptions can still be managed through their existing dashboard.</p>
    <Link to="/business/claims" className="bz-text-link">Existing directory subscriptions</Link>
  </PublicLayout>;
}

function PromotionForm({ ownerId, products, busy, purchaseAvailable, weekly, monthly, dailyIncluded, purchase, redeem }: {
  ownerId: string; products: BoostProduct[]; busy: boolean; purchaseAvailable: boolean; weekly: number; monthly: number; dailyIncluded: boolean;
  purchase: (product: string, targetId?: string, startsAt?: string, timezone?: string) => void;
  redeem: (kind: 'weekly' | 'monthly' | 'daily_deal', target: string | null, startsAt?: string) => void;
}) {
  const [target, setTarget] = useState('');
  const [date, setDate] = useState('');
  const [targets, setTargets] = useState<{ id: string; title: string }[]>([]);
  const [targetError, setTargetError] = useState(false);
  useEffect(() => {
    let dead = false;
    setTarget(''); setTargets([]); setTargetError(false);
    void Promise.all([
      supabase.from('products').select('id,title').eq('seller_id', ownerId).eq('is_active', true).order('title').limit(100),
      supabase.from('classified_listings').select('id,title').eq('owner_id', ownerId).eq('availability', 'available').eq('moderation', 'approved').order('title').limit(100),
    ]).then(([products, listings]) => {
      if (!dead) {
        setTargetError(Boolean(products.error || listings.error));
        setTargets([...(products.data || []), ...(listings.data || [])]);
      }
    }).catch(() => { if (!dead) setTargetError(true); });
    return () => { dead = true; };
  }, [ownerId]);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const startsAt = date && !Number.isNaN(Date.parse(date)) ? new Date(date).toISOString() : undefined;
  return <>
    <label className="block max-w-lg">Where to apply the promotion
      <select className={input} value={target} onChange={event => setTarget(event.target.value)}>
        <option value="">My business profile</option>
        {targets.map(item => <option value={item.id} key={item.id}>{item.title}</option>)}
      </select></label>
    {targetError && <p className="text-sm">Some listings were unavailable to select. You can still choose your business profile.</p>}
    <label className="block max-w-lg">Requested start time ({timezone})<input type="datetime-local" className={input} value={date} onChange={event => setDate(event.target.value)} /></label>
    {products.length > 0 && !purchaseAvailable && <p>Paid promotion checkout is not available right now.</p>}
    {purchaseAvailable && products.length > 0 && <ul className="grid gap-3 sm:grid-cols-3">{products.map(product => <li key={product.product_slug} className="bz-panel p-3">
      <strong>{product.display_name}</strong><p>{cents(product.price_cents)} one-time</p>
      <button type="button" className={primary} disabled={busy} onClick={() => purchase(product.product_slug, target || undefined, startsAt, timezone)}>Buy {product.display_name}</button>
    </li>)}</ul>}
    {(weekly > 0 || monthly > 0 || dailyIncluded) && <div className="flex flex-wrap gap-2">
      {weekly > 0 && <button className={outline} type="button" disabled={busy} onClick={() => redeem('weekly', target || null, startsAt)}>Apply included weekly boost credit</button>}
      {dailyIncluded && <button className={outline} type="button" disabled={busy} onClick={() => redeem('daily_deal', target || null, startsAt)}>Schedule included Daily Deal</button>}
      {monthly > 0 && <button className={outline} type="button" disabled={busy} onClick={() => redeem('monthly', target || null, startsAt)}>Apply included monthly boost credit</button>}
    </div>}
  </>;
}
