import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { hasBusinessAccountAccess, getNormalizedAccountRoles } from '../utils/accountRoles';
import ProductForm from '../components/ProductForm';
import { supabase } from '../lib/supabase';

const SellerProductFormPage: React.FC<{ localListing?: boolean }> = ({ localListing = false }) => {
  const navigate = useNavigate();
  const { user, loading, profile, userRoles } = useAuth();
  const [params] = useSearchParams();
  const [catalog, setCatalog] = useState<{ owner: string; access: 'allowed' | 'locked' | 'unknown' }>();
  useEffect(() => {
    if (!user?.id) return;
    const owner = user.id;
    let active = true;
    void (async () => {
      const result = await supabase.rpc('directory_catalog_can_publish');
      if (active) setCatalog({ owner, access: result.error ? 'unknown' : result.data === true ? 'allowed' : 'locked' });
    })().catch(() => { if (active) setCatalog({ owner, access: 'unknown' }); });
    return () => { active = false; };
  }, [user?.id]);
  const restaurantPickup = import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true' &&
    params.get('offer') === 'restaurant-pickup';

  const serviceOffer = import.meta.env.VITE_BEEZIO_SERVICE_BOOKINGS === 'true' && params.get('offer') === 'service';
  const directDealOffer = params.get('offer') === 'direct-deal';
  if (localListing) {
    if (loading) return <p className="p-8" role="status">Loading account…</p>;
    const roles = getNormalizedAccountRoles(userRoles, profile?.primary_role, profile?.role);
    if (!user || (!hasBusinessAccountAccess(roles) && !roles.includes('admin'))) {
      return <section className="mx-auto max-w-xl space-y-4 p-8">
        <h1 className="text-2xl font-bold">Sell an item locally</h1>
        <p>List an item for local pickup using Beezio’s seller and affiliate tools. No store setup is required.</p>
        <div className="flex flex-wrap gap-4">
          <Link className="bz-button bz-button-gold" to="/signup?intent=local">Create a local seller account</Link>
          {!user && <Link className="bz-button" to="/auth/login?next=%2Fsell-local">Sign in</Link>}
        </div>
      </section>;
    }
  }
  if (user && catalog?.owner !== user.id) return <p className="p-8" role="status">Checking catalog access…</p>;
  if (user && catalog?.access !== 'allowed') return <section className="mx-auto max-w-2xl space-y-4 p-8">
    <h1 className="text-2xl font-bold">{catalog?.access === 'locked' ? 'Product publishing isn’t ready for this account' : 'Could not check catalog access'}</h1>
    <p>{catalog?.access === 'locked'
      ? 'You don’t need a paid plan to open a standard marketplace store. If you’re already signed in, refresh and try again.'
      : 'Refresh this page to try again. Existing listings and orders are not affected.'}</p>
    <Link className="bz-button" to="/business?tab=products">Back to products</Link>
  </section>;
  return (
    <div className="min-h-screen bg-[#faf9f5] py-4 sm:py-6">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <button
          onClick={() => navigate('/business?tab=products')}
          className="mb-4 flex min-h-11 items-center font-semibold text-slate-700 hover:text-gray-900"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to products
        </button>

        {!localListing && !restaurantPickup && !serviceOffer && !directDealOffer && <div className="mb-4 rounded-xl bg-[#102c48] p-4 text-white">
          <h2 className="text-xl font-bold text-[#ffd02c]">Your products. Your town. Your store.</h2>
          <p className="mt-2 text-sm">Add clear photos, a price, available stock, and pickup or shipping options. Published eligible products appear in the marketplace. Set your local business location so shoppers nearby can discover you.</p>
          <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold"><Link className="text-[#ffd02c] underline" to="/business/community">Manage local business listing</Link><Link className="text-[#ffd02c] underline" to="/store-builder">Customize your store</Link></div>
        </div>}
        {localListing && <div className="mb-4 rounded-xl border border-amber-300 bg-white p-4">
          <h1 className="text-xl font-bold">Sell an item locally</h1>
          <p className="mt-2 text-sm text-slate-700">Post a physical item for local pickup. Buyers pay through Beezio, and you arrange the pickup after payment.</p>
        </div>}
        {!localListing && restaurantPickup && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-white p-4">
            <h1 className="text-xl font-bold">Add a restaurant special</h1>
            <p className="mt-2 text-sm text-slate-700">
              Describe what’s included, when the special is available, and how customers redeem it. Each paid meal gets a one-time QR voucher.
              Set an affiliate commission if you want affiliates to share the offer.
            </p>
          </div>
        )}
        {!localListing && serviceOffer && <div className="mb-4 rounded-xl border border-amber-300 bg-white p-4">
          <h1 className="text-xl font-bold">Add a service tier</h1>
          <p>Give the service a specific title and describe what’s included. After saving, add appointment times under Manage Services.</p>
        </div>}
        {!localListing && directDealOffer && <div className="mb-4 rounded-xl border border-amber-300 bg-white p-4">
          <h1 className="text-xl font-bold">Create a Direct Deal</h1>
          <p>Set the seller ask for your deal, then review the customer price before publishing.</p>
        </div>}
        <ProductForm
          localListing={localListing}
          directDealOffer={!localListing && directDealOffer}
          serviceOffer={!localListing && serviceOffer}
          key={localListing ? 'local' : serviceOffer ? 'service' : restaurantPickup ? 'restaurant-pickup' : directDealOffer ? 'direct-deal' : 'product'}
          restaurantPickup={!localListing && restaurantPickup}
          onSuccess={() => navigate(!localListing && serviceOffer ? '/business/services' : '/business?section=seller&tab=products')}
          onCancel={() => navigate('/business?tab=products')}
        />
      </div>
    </div>
  );
};

export default SellerProductFormPage;
