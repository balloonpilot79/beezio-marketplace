import React, { useRef } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Megaphone, Store, Wand2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContextMultiRole';
import StoreCustomization from '../components/StoreCustomization';
import { businessIndustries, getBusinessIndustry } from '../utils/businessSetup';

/**
 * One account, one member website: seller merchandise and marketplace picks
 * are simply two sources for the same storefront, not two store identities.
 * Dedicated admin brand storefronts remain independent.
 */
const StoreBuilderPage: React.FC = () => {
  const { user, profile, userRoles, loading } = useAuth();
  const location = useLocation();
  const qrRef = useRef<HTMLCanvasElement>(null);
  const selectedIndustry = getBusinessIndustry(new URLSearchParams(location.search).get('industry'));

  if (loading && !user) {
    return <div className="min-h-[50vh] flex items-center justify-center text-sm text-slate-600">Loading your website builder...</div>;
  }
  if (!user) {
    return <Navigate to={`/auth/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }

  const roles = new Set(
    [...(userRoles || []), profile?.primary_role, profile?.role]
      .filter(Boolean)
      .map((value) => String(value).toLowerCase())
  );
  const canPublishDirectory = roles.has('admin') || roles.has('seller');
  const canBuild = roles.has('admin') || roles.has('seller') || roles.has('affiliate') || roles.has('partner');
  if (!canBuild) return <Navigate to="/account" replace />;

  const ownerId = String(profile?.id || user.id);
  const previewHref = `/store/id/${encodeURIComponent(ownerId)}`;

  const storeUrl = new URL(previewHref, window.location.origin).href;

  function downloadQr() {
    if (!qrRef.current) return;
    const download = document.createElement('a');
    download.href = qrRef.current.toDataURL('image/png');
    download.download = 'beezio-store-qr.png';
    download.click();
  }

  return (
    <div className="min-h-screen bg-[#faf9f5] pb-16">
      <div className="mx-auto max-w-[1560px] px-3 pt-5 sm:px-6 lg:px-8">
        <Link to="/business" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700">
          <ArrowLeft className="h-4 w-4" /> Back to Business Center
        </Link>
        <div className="mt-3 rounded-2xl border border-amber-300 bg-white p-4 shadow-sm sm:p-6">
          <p className="text-xs font-bold uppercase tracking-widest text-amber-700">Your free Beezio business page</p>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-extrabold text-slate-950 sm:text-3xl">
            <Wand2 className="h-6 w-6 text-amber-600" /> Customize My Store
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Your own free storefront on Beezio. Customize your name, logo and photos, publish your local business page, then add real products with pickup or shipping.
          </p>
          {canPublishDirectory && <p className="mt-2 text-sm text-slate-700">
            Help people in your town find your business. <Link className="bz-text-link" to="/business/community">Manage your free directory page</Link>
          </p>}
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Link to="/business?section=seller&tab=products"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-amber-300 bg-white px-3 py-3 text-sm font-bold text-slate-800">
              <Store className="h-4 w-4" /> Manage Products in Business Center
            </Link>
            {import.meta.env.VITE_BEEZIO_SERVICE_BOOKINGS === 'true' && (
              <Link to="/business/services" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-amber-300 px-3 font-semibold">
                Manage Services
              </Link>
            )}
            {import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true' && (
              <Link to="/business/products/add?offer=restaurant-pickup"
                className="inline-flex min-h-12 items-center justify-center rounded-lg border border-amber-300 px-3 py-3 text-sm font-bold text-slate-800">
                Add a restaurant special
              </Link>
            )}
            {canPublishDirectory && <Link to="/business/promotions" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-amber-300 px-3 font-semibold">Schedule deals and featured placements</Link>}
            {canPublishDirectory && <Link to="/business/menu" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-amber-300 px-3 font-semibold">Manage digital menu</Link>}
            {canPublishDirectory && <Link to="/business/listings" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-amber-300 px-3 font-semibold">Manage real estate and vehicles</Link>}
            {canPublishDirectory && <Link to="/business/events" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-amber-300 px-3 font-semibold">Manage events</Link>}
            {canPublishDirectory && <Link to="/business/products/add" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-amber-300 px-3 font-semibold">Add your first product</Link>}
            <Link to={previewHref} target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-3 text-sm font-bold text-slate-800">
              <ExternalLink className="h-4 w-4" /> View My Store
            </Link>
          </div>
          {canPublishDirectory && <section className="mt-4 rounded-xl border p-4" id="business-type-tools">
            <h2 className="font-bold">Set up your type of business</h2>
            <p className="text-sm">Choose the tools you need. Your basic business page and storefront remain free.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">{[...businessIndustries].sort((a, b) => Number(b.id === selectedIndustry?.id) - Number(a.id === selectedIndustry?.id)).map(t => {
              const tools: readonly (readonly [string, string])[] = [...t.tools,
                ...(t.id === 'restaurant' && import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true' ? [['Sell a pickup offer', '/business/products/add?offer=restaurant-pickup'] as const] : []),
                ...(t.id === 'services' && import.meta.env.VITE_BEEZIO_SERVICE_BOOKINGS === 'true' ? [['Add bookable service', '/business/products/add?offer=service'] as const, ['Manage bookings', '/business/services'] as const] : []),
                ['Optional promotion tools', '/business/promotions']];
              return <article key={t.id} className={`rounded-lg border p-3 ${t.id === selectedIndustry?.id ? 'border-amber-500 bg-amber-50' : ''}`}>
                {t.id === selectedIndustry?.id && <p className="text-xs font-bold uppercase text-amber-800">Your selected business type</p>}
                <h3 className="font-semibold">{t.title}</h3><p className="text-sm">{t.description}</p>
                <div className="mt-2 flex flex-wrap gap-3">{tools.map(([label,url]) => <Link key={url} to={url} className="text-sm font-semibold underline">{label}</Link>)}</div>
              </article>;
            })}</div>
            <Link to="/pricing" className="mt-4 inline-block bz-text-link">How business pricing works</Link>
          </section>}
          {roles.has('admin')&&<Link className="mt-3 block underline" to="/admin/promotions">Admin promotion pricing</Link>}
          <details className="mt-4 rounded-lg border p-3">
            <summary className="cursor-pointer font-semibold">Storefront QR code</summary>
            <QRCodeCanvas ref={qrRef} value={storeUrl} size={320} marginSize={4}
              title="Scan to open your Beezio store" className="mt-2 h-40 w-40" />
            <button type="button" onClick={downloadQr} className="min-h-11 rounded-lg bg-amber-400 px-3 font-semibold">
              Download printable QR image
            </button>
          </details>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="max-w-2xl text-xs leading-5 text-slate-600">
              All products appear in the same store. Shoppers can see the original seller of each item; payouts still follow the correct seller and affiliate.
            </p>
            {canPublishDirectory && <a href="#business-directory" className="inline-flex min-h-11 items-center text-sm font-semibold text-indigo-700">Edit business directory</a>}
            <Link to="/business/invites" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-indigo-700">
              <Megaphone className="h-4 w-4" /> Referral sharing tools
            </Link>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-[1560px] px-2 pt-4 sm:px-6 lg:px-8">
        <StoreCustomization userId={ownerId} role="seller" allowBusinessDirectory={canPublishDirectory} />
      </div>
    </div>
  );
};

export default StoreBuilderPage;
