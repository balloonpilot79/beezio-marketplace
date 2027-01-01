import AccountInviterCard from '../components/AccountInviterCard';
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import EnhancedBuyerDashboard, { type BuyerDashboardTab } from '../components/EnhancedBuyerDashboard';
import StorefrontBuyerShell from '../components/storefront/StorefrontBuyerShell';
import { loadStorefrontBranding, readStoredStorefrontScope, setPostAuthPath, type StorefrontBranding } from '../utils/storefrontScope';

const fallbackBranding: StorefrontBranding = {
  kind: 'generic',
  name: 'Your Account',
  tagline: 'Orders, receipts, and support in one place.',
  logoUrl: null,
  backgroundImageUrl: null,
  homePath: '/',
};

const allowedTabs = new Set<BuyerDashboardTab>(['overview', 'orders', 'purchases', 'wishlist', 'recommendations', 'affiliates', 'watchlist', 'community', 'support', 'ambassador']);

const StorefrontBuyerAccountPage: React.FC = () => {
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [branding, setBranding] = useState<StorefrontBranding>(fallbackBranding);

  useEffect(() => {
    const scope = readStoredStorefrontScope();
    loadStorefrontBranding(scope).then((next) => setBranding(next));
  }, []);

  const activeTab = useMemo<BuyerDashboardTab>(() => {
    const raw = String(new URLSearchParams(location.search).get('tab') || 'overview').toLowerCase() as BuyerDashboardTab;
    return allowedTabs.has(raw) ? raw : 'overview';
  }, [location.search]);

  if (loading) return <p role="status" className="p-10 text-center">Loading your account…</p>;

  const returnPath = location.pathname + location.search;
  if (!user) {
    return (
      <StorefrontBuyerShell branding={branding}>
        <div className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
          <p className="text-sm font-semibold uppercase tracking-[0.24em] text-amber-700">Customer Account</p>
          <h1 className="mt-3 text-3xl font-bold text-slate-900">{activeTab === 'ambassador' ? 'Sign in for your referral tools' : 'Sign in to view your orders'}</h1>
          <p className="mt-4 text-base leading-7 text-slate-600">
            {activeTab === 'ambassador' ? 'Use your existing Beezio account, or create a free account, to get your personal invite link and view referral activity.' : 'Your customer account works across every storefront. Sign in once to review receipts, track orders, and contact sellers.'}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to={`/account/login?next=${encodeURIComponent(returnPath)}`}
              onClick={() => setPostAuthPath(returnPath)}
              className="rounded-xl bg-[#ffd02c] px-5 py-3 text-sm font-semibold text-[#102c48] hover:bg-amber-300"
            >
              Customer Login
            </Link>
            <Link
              to={`/account/signup?next=${encodeURIComponent(returnPath)}`}
              onClick={() => setPostAuthPath(returnPath)}
              className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Create Account
            </Link>
            <Link
              to={branding.homePath}
              className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Continue Shopping
            </Link>
          </div>
        </div>
      </StorefrontBuyerShell>
    );
  }

  return (
    <StorefrontBuyerShell branding={branding}>
      <div className="mx-auto max-w-7xl px-4">
        <AccountInviterCard />
        <Link to="/following" className="bz-text-link mt-4">My Feed and notifications</Link>
      </div>
      <EnhancedBuyerDashboard
        activeTabOverride={activeTab}
        onTabChange={(tab) => {
          const params = new URLSearchParams(location.search);
          params.set('tab', tab);
          navigate({ pathname: location.pathname, search: params.toString() });
        }}
        title="Customer Account"
        subtitle="Shop, manage your orders, and share your personal Beezio referral link."
      />
    </StorefrontBuyerShell>
  );
};

export default StorefrontBuyerAccountPage;
