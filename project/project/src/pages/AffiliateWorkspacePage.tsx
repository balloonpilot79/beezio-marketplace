import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import EnhancedSellerDashboard from '../components/EnhancedSellerDashboard';
import AffiliateStoreCustomization from '../components/AffiliateStoreCustomization';
import { getNormalizedAccountRoles } from '../utils/accountRoles';
import { affiliateWorkspacePath, readAffiliateWorkspaceTab } from '../utils/businessNavigation';

const tabs = [
  ['overview', 'Overview'], ['products', 'My promoted products'],
  ['store-customization', 'My affiliate store'], ['single-product', 'Sharing tools'],
] as const;
const linkClass = 'inline-flex min-h-11 items-center justify-center rounded-lg border px-3 py-2 text-center text-sm font-semibold';

export default function AffiliateWorkspacePage() {
  const [params] = useSearchParams();
  const { user, profile, userRoles } = useAuth();
  const roles = getNormalizedAccountRoles(userRoles, profile?.primary_role, profile?.role);
  const tab = readAffiliateWorkspaceTab(params.get('tab'));
  const profileId = !profile?.__is_fallback && (profile?.id || user?.id);
  return <div className="mx-auto max-w-7xl space-y-4 px-3 py-6 sm:px-6">
    <header className="space-y-3 rounded-2xl border bg-white p-4 sm:p-6">
      <h1 className="text-2xl font-bold text-slate-950">Affiliate Tools</h1>
      <p className="max-w-xl text-sm text-slate-700">Choose commission offers, manage your free affiliate store, and see the sales you drive.</p>
      <div className="flex flex-wrap gap-2">
        <Link className={linkClass + ' bg-amber-400 text-slate-950'} to="/affiliate/products">Find affiliate offers</Link>
        {(roles.includes('seller') || roles.includes('admin')) && <Link className={linkClass} to="/business?section=seller">Switch to My Business</Link>}
        <Link className={linkClass} to="/account?tab=ambassador">Refer &amp; Earn</Link>
      </div>
      <nav aria-label="Affiliate workspace" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {tabs.map(([key, label]) => <Link key={key} to={affiliateWorkspacePath(key)} aria-current={tab === key ? 'page' : undefined}
          className={linkClass + (tab === key ? ' bg-slate-950 text-amber-300' : ' text-slate-800')}>{label}</Link>)}
      </nav>
    </header>
    {tab === 'store-customization' ? profileId ? <AffiliateStoreCustomization affiliateId={profileId} /> :
      <p role="status" className="p-4">Loading your affiliate store…</p> :
      <EnhancedSellerDashboard key={tab} mode="affiliate" initialTab={tab} activeTabOverride={tab} hideInternalTabs
        title={tabs.find(([key]) => key === tab)?.[1] || 'Affiliate overview'} />}
  </div>;
}
