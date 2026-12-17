import { legacyNationalCouponTarget } from './utils/nationalDealLinks';
import { BeezioHomeEntry, EntryHeader } from './pages/FrontDoorPage';
import SignupWelcomeGuide from './components/SignupWelcomeGuide';
import StorefrontShoppingPage from './components/storefront/StorefrontShoppingPage';
import { hasStoredStorefrontScope } from './utils/storefrontScope';
import React, { useState, useEffect, Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, Navigate, useParams, useLocation, useNavigate } from 'react-router-dom';
import { BarChart3, ChevronDown, CreditCard, ExternalLink, HelpCircle, Package, ShoppingCart, Store, Users, Zap } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContextMultiRole';
import { CartProvider } from './contexts/CartContext';
import { AffiliateProvider } from './contexts/AffiliateContext';
import { GlobalProvider } from './contexts/GlobalContext';
import Footer from './components/Footer';
import { businessPath, legacyDashboardTarget, showBusinessNavigation } from './utils/businessNavigation';
import FollowingActivityTracker from './components/FollowingActivityTracker';
import GlobalHeaderBar from './components/GlobalHeaderBar';
import ScrollToTop from './components/ScrollToTop';
import CustomDomainHandler from './components/CustomDomainHandler';
import { initializeReferralTracking } from './utils/referralTracking';
import { canAccessCJImport } from './utils/cjImportAccess';
import { getNormalizedAccountRoles, hasBusinessAccountAccess, isBuyerOnlyAccount } from './utils/accountRoles';

const AuthModal = lazy(() => import('./components/AuthModal'));
const SimpleSignupModal = lazy(() => import('./components/SimpleSignupModal'));
const PaymentForm = lazy(() => import('./components/PaymentForm'));
const ContactSupport = lazy(() => import('./pages/ContactSupport'));
const UniversalInbox = lazy(() => import('./components/UniversalInbox'));
const B2BLocalBusinessPage = lazy(() => import('./pages/B2BLocalBusinessPage'));
const JoinBusinessBillingPage = lazy(() => import('./pages/JoinBusinessBillingPage'));
const BusinessAffiliateEarningsPage = lazy(() => import('./pages/BusinessAffiliateEarningsPage'));
const AdminBusinessBillingPage = lazy(() => import('./pages/AdminBusinessBillingPage'));
const ClassifiedMarketplace = lazy(() => import('./pages/ClassifiedMarketplace').then(module => ({ default: module.ClassifiedMarketplace })));
const ClassifiedDetail = lazy(() => import('./pages/ClassifiedMarketplace').then(module => ({ default: module.ClassifiedDetail })));
const ManageClassifiedListings = lazy(() => import('./pages/ManageClassifiedListings'));
const AdminClassifiedListings = lazy(() => import('./pages/AdminClassifiedListings'));
const BusinessPromotions = lazy(() => import('./components/BusinessPromotions'));
const AdminPromotionRates = lazy(() => import('./components/AdminPromotionRates'));
const ManageMenu = lazy(() => import('./components/BusinessMenu'));
const EventsPage = lazy(() => import('./components/BusinessEvents').then(m => ({default:m.EventsPage})));
const ManageEventsPage = lazy(() => import('./components/BusinessEvents').then(m => ({default:m.ManageEventsPage})));
const FrontDoorPage = lazy(() => import('./pages/FrontDoorPage'));
const SiteIndexPage = lazy(() => import('./pages/SiteIndexPage'));
const HomePageBZO = lazy(() => import('./pages/HomePageBZO'));
const Dashboard = lazy(() => import('./components/Dashboard'));
const ProductForm = lazy(() => import('./components/ProductForm'));
const AddProductPage = lazy(() => import('./pages/AddProductPage'));
const BusinessLandingPage = lazy(() => import('./pages/BusinessLandingPage'));
const JoinPage = lazy(() => import('./pages/JoinPage'));
const InfluencerNetworkPage = lazy(() => import('./pages/InfluencerNetworkPage'));
const AffiliateProductsPage = lazy(() => import('./pages/AffiliateProductsPage'));
const StoreBuilderPage = lazy(() => import('./pages/StoreBuilderPage'));
const SharedProductCollectionPage = lazy(() => import('./pages/SharedProductCollectionPage'));
const PromoteProductToolsPage = lazy(() => import('./pages/PromoteProductToolsPage'));
const InfluencerToolsPage = lazy(() => import('./pages/InfluencerToolsPage'));
const AffiliateWorkspacePage = lazy(() => import('./pages/AffiliateWorkspacePage'));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage'));
const CheckoutSuccessPage = lazy(() => import('./pages/CheckoutSuccessPage'));
const CheckoutCancelPage = lazy(() => import('./pages/CheckoutCancelPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const ChangePasswordPage = lazy(() => import('./pages/ChangePasswordPage'));
const AdminStorefrontCleanup = lazy(() => import('./pages/AdminStorefrontCleanup'));
const AdminMarketplaceReports = lazy(() => import('./pages/AdminMarketplaceReports'));
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage'));
const AffiliateRedirectPage = lazy(() => import('./pages/AffiliateRedirectPage'));
const InfluencerRedirectPage = lazy(() => import('./pages/InfluencerRedirectPage'));
const InfluencerRecruitPromoPage = lazy(() => import('./pages/InfluencerRecruitPromoPage'));
const AffiliateShareHubPage = lazy(() => import('./pages/AffiliateShareHubPage'));
const AffiliateSingleProductPromoPage = lazy(() => import('./pages/AffiliateSingleProductPromoPage'));
const MarketplacePage = lazy(() => import('./pages/MarketplacePageDual'));
const SignUpPage = lazy(() => import('./pages/SignUpPage'));
const SellerStorePage = lazy(() => import('./pages/SellerStorePage'));
const AffiliateStorePage = lazy(() => import('./pages/AffiliateStorePage'));
const CustomPageView = lazy(() => import('./pages/CustomPageView'));
const SellerAboutPage = lazy(() => import('./pages/SellerAboutPage'));
const AffiliateAboutPage = lazy(() => import('./pages/AffiliateAboutPage'));
const CartPage = lazy(() => import('./pages/CartPage'));
const WriteReview = lazy(() => import('./pages/WriteReview'));
const RedeemRestaurantSpecialPage = lazy(() => import('./pages/RedeemRestaurantSpecialPage'));
const LocalServicesPage = lazy(() => import('./pages/LocalServicesPage'));
const ManageServicesPage = lazy(() => import('./pages/ManageServicesPage'));
const ServiceJobPage = lazy(() => import('./pages/ServiceJobPage'));
const paidServicesEnabled = import.meta.env.VITE_BEEZIO_SERVICE_BOOKINGS === 'true';
const OrderConfirmationPage = lazy(() => import('./pages/OrderConfirmationPage'));
const EarningsDashboard = lazy(() => import('./components/EarningsDashboard'));
const PlatformAdminDashboard = lazy(() => import('./components/PlatformAdminDashboard'));
const PlatformSettings = lazy(() => import('./components/PlatformSettings'));
const OrderManagement = lazy(() => import('./components/OrderManagement'));
const ContactPage = lazy(() => import('./pages/ContactPage'));
const DebugServiceWorkerPage = lazy(() => import('./pages/DebugServiceWorkerPage'));
const TermsOfService = lazy(() => import('./pages/legal/TermsOfService'));
const SellerTerms = lazy(() => import('./pages/legal/SellerTerms'));
const PartnerTerms = lazy(() => import('./pages/legal/PartnerTerms'));
const InfluencerTerms = lazy(() => import('./pages/legal/InfluencerTerms'));
const PaymentsRolesPayouts = lazy(() => import('./pages/legal/PaymentsRolesPayouts'));
const RefundPolicy = lazy(() => import('./pages/legal/RefundPolicy'));
const DisputePolicy = lazy(() => import('./pages/legal/DisputePolicy'));
const PayoutPolicy = lazy(() => import('./pages/legal/PayoutPolicy'));
const PrivacyPolicy = lazy(() => import('./pages/legal/PrivacyPolicy'));
const FAQPage = lazy(() => import('./pages/FAQPage'));
const HelpCenterPage = lazy(() => import('./pages/HelpCenterPage'));
const CustomDomainFAQPage = lazy(() => import('./pages/CustomDomainFAQPage'));
const StorefrontSetupFAQPage = lazy(() => import('./pages/StorefrontSetupFAQPage'));
const ReturnsPage = lazy(() => import('./pages/ReturnsPage'));
const ShippingPage = lazy(() => import('./pages/ShippingPage'));
const SellerProductFormPage = lazy(() => import('./pages/SellerProductFormPage'));
const ProfileCompletion = lazy(() => import('./components/ProfileCompletion'));
const AffiliateGuide = lazy(() => import('./pages/AffiliateGuide'));
const BusinessLaunchAdminPage = lazy(() => import('./pages/BusinessLaunchAdminPage'));
const TownHomepageAdminPage = lazy(() => import('./pages/TownHomepageAdminPage'));
const FollowingDashboardPage = lazy(() => import('./pages/FollowingDashboardPage'));
const BusinessCommunityPage = lazy(() => import('./pages/BusinessCommunityPage'));
const CuratedEventPage = lazy(() => import('./pages/CuratedEventPage'));
const CuratedOfferPage = lazy(() => import('./pages/CuratedOfferPage'));
const TownDirectoryPage = lazy(() => import('./pages/TownDirectoryPage'));
const LocalPlanningPage = lazy(() => import('./pages/LocalPlanningPage'));
const DirectoryClaimPage = lazy(() => import('./pages/DirectoryClaimPage'));
const DirectoryClaimsDashboard = lazy(() => import('./pages/DirectoryClaimsDashboard'));
const AdminDirectoryClaims = lazy(() => import('./pages/AdminDirectoryClaims'));
const BusinessAnnouncementPage = lazy(() => import('./pages/BusinessAnnouncementPage'));
const FollowedBusinessesPage = lazy(() => import('./pages/FollowedBusinessesPage'));
const LocalNewsletterPage = lazy(() => import('./pages/LocalNewsletterPage'));
const BusinessActivityPage = lazy(() => import('./pages/BusinessActivityPage'));
const NationalDealsPage = lazy(() => import('./pages/NationalDealsPage'));
const DirectDealsPage = lazy(() => import('./pages/DirectDealsPage'));

function LegacyNationalCouponRoute() {
  const location = useLocation();
  const target = legacyNationalCouponTarget(location.search, location.hash);
  if (target) return <Navigate to={target} replace />;
  return <DirectDealsPage />;
}
const TownDirectDealsPage = lazy(() => import('./pages/TownDirectDealsPage'));
const TownReviewedEventsPage = lazy(() => import('./pages/TownReviewedEventsPage'));
const StoresPage = lazy(() => import('./pages/StoresPage'));
const ThingsToDoPage = lazy(() => import('./pages/ThingsToDoPage'));
const AboutPage = lazy(() => import('./pages/AboutPage'));
const AmbassadorPage = lazy(() => import('./pages/AmbassadorPage'));
const AuthPage = lazy(() => import('./pages/AuthPage'));
const AuthConfirmPage = lazy(() => import('./pages/AuthConfirmPage'));
const StorefrontAuthPage = lazy(() => import('./pages/StorefrontAuthPage'));
const StorefrontBuyerAccountPage = lazy(() => import('./pages/StorefrontBuyerAccountPage'));
const AccountHubPage = lazy(() => import('./pages/AccountHubPage'));
const BulkProductUploadPage = lazy(() => import('./pages/BulkProductUploadPage'));
const AdminProductHubPage = lazy(() => import('./pages/AdminProductHubPage'));
const AdminPayoutsQueuePage = lazy(() => import('./pages/AdminPayoutsQueuePage'));
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage'));
const AdminRecruitingAgentsPage = lazy(() => import('./pages/AdminRecruitingAgentsPage'));
const SupportOperationsPage = lazy(() => import('./pages/SupportOperationsPage'));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage'));
const PayPalConnectCallbackPage = lazy(() => import('./pages/PayPalConnectCallbackPage'));
const MessagingSmokeTestPage = lazy(() => import('./pages/MessagingSmokeTestPage'));
const StoreSlugRoute = lazy(() => import('./pages/StoreSlugRoute'));
const StoreSlugCustomPageRoute = lazy(() => import('./pages/StoreSlugCustomPageRoute'));
const InsuranceMarketplacePage = lazy(() => import('./pages/InsuranceMarketplacePage'));
const InsuranceListingPage = lazy(() => import('./pages/InsuranceListingPage'));
const InsuranceAgentSetupPage = lazy(() => import('./pages/InsuranceAgentSetupPage'));


// Protect admin route
const ADMIN_EMAIL = "jason@beezio.co";
const SUPPORT_EMAIL = 'support@beezio.co';
const isSupportOperatorEmail = (value: string | null | undefined) => {
  const email = String(value || '').trim().toLowerCase();
  return email === SUPPORT_EMAIL || email.endsWith('.support@beezio.co');
};

const AdminRoute = ({ children }: { children: React.ReactNode }) => {
  const { profile, hasRole, user, loading } = useAuth();
  const location = useLocation();
  const isAdminByRole = profile?.role === 'admin' || profile?.primary_role === 'admin' || hasRole('admin');
  const isAdminByEmailFallback = profile?.email === ADMIN_EMAIL || user?.email === ADMIN_EMAIL;
  const isAdminByAllowlist = canAccessCJImport(user?.email || profile?.email || '');
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-slate-800 mx-auto"></div>
          <p className="text-gray-600 mt-3">Loading admin access…</p>
        </div>
      </div>
    );
  }
  if (!user) return <Navigate to={'/auth/login?next=' + encodeURIComponent(location.pathname + location.search)} replace />;
  if (!isAdminByRole && !isAdminByEmailFallback && !isAdminByAllowlist) {
    return <div className="max-w-xl mx-auto mt-20 text-center text-red-600 text-lg font-bold">Access denied. Admin only.</div>;
  }
  return <>{children}</>;
};

const SupportRoute = ({ children }: { children: React.ReactNode }) => {
  const { profile, hasRole, user, loading } = useAuth();
  const profileEmail = String(profile?.email || '').trim().toLowerCase();
  const userEmail = String(user?.email || '').trim().toLowerCase();
  const normalizedRole = String(profile?.primary_role || profile?.role || '').trim().toLowerCase();
  const isAdminUser =
    normalizedRole === 'admin' ||
    hasRole('admin') ||
    profileEmail === ADMIN_EMAIL ||
    userEmail === ADMIN_EMAIL ||
    canAccessCJImport(userEmail || profileEmail);
  const isSupportUser = isSupportOperatorEmail(profileEmail) || isSupportOperatorEmail(userEmail);

  if (loading) {
    return <RouteFallback />;
  }

  if (!user) {
    return <Navigate to="/signup" replace />;
  }

  if (!isAdminUser && !isSupportUser) {
    return <div className="max-w-xl mx-auto mt-20 text-center text-red-600 text-lg font-bold">Access denied. Support operations only.</div>;
  }

  return <>{children}</>;
};

const InsuranceAgentRoute = ({ children }: { children: React.ReactNode }) => {
  const { profile, hasRole, user, loading } = useAuth();
  const normalizedRole = String(profile?.primary_role || profile?.role || '').toLowerCase();
  const isAdminUser =
    normalizedRole === 'admin' ||
    hasRole('admin') ||
    profile?.email === ADMIN_EMAIL ||
    user?.email === ADMIN_EMAIL ||
    canAccessCJImport(user?.email || profile?.email || '');

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-slate-800 mx-auto"></div>
          <p className="text-gray-600 mt-3">Loading insurance workspace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/signup" replace />;
  }

  if (!isAdminUser) {
    return <InsuranceComingSoon />;
  }

  return <>{children}</>;
};

const InsuranceComingSoon = () => (
  <div className="min-h-screen bg-slate-50">
    <div className="mx-auto flex max-w-4xl flex-col items-center justify-center px-6 py-24 text-center">
      <div className="rounded-full border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold uppercase tracking-[0.24em] text-amber-800">
        Coming Soon
      </div>
      <h1 className="mt-6 text-4xl font-black tracking-tight text-slate-900">Insurance affiliate marketing is coming soon</h1>
      <p className="mt-4 max-w-2xl text-lg text-slate-600">
        Beezio is launching with product selling, partner storefronts, influencer earnings, PayPal checkout, sales tax collection, and manual fulfillment first.
      </p>
      <p className="mt-3 max-w-2xl text-base text-slate-500">
        Insurance affiliate marketing is coming soon, plus a lot more ways to earn.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link to="/marketplace" className="rounded-lg bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800">
          Browse marketplace
        </Link>
        <Link to="/affiliates" className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-white">
          Become an affiliate
        </Link>
      </div>
    </div>
  </div>
);

const InsurancePublicRoute = ({ children }: { children: React.ReactNode }) => {
  const { profile, hasRole, user, loading } = useAuth();
  const normalizedRole = String(profile?.primary_role || profile?.role || '').toLowerCase();
  const isAdminUser =
    normalizedRole === 'admin' ||
    hasRole('admin') ||
    profile?.email === ADMIN_EMAIL ||
    user?.email === ADMIN_EMAIL ||
    canAccessCJImport(user?.email || profile?.email || '');

  if (loading) return <RouteFallback />;
  if (!isAdminUser) return <InsuranceComingSoon />;
  return <>{children}</>;
};

const LegacyAffiliateStoreRedirect = () => {
  const { affiliateId } = useParams<{ affiliateId: string }>();
  return <Navigate to={`/partner/${affiliateId || ''}`} replace />;
};

const LegacyAffiliateAboutRedirect = () => {
  const { affiliateId } = useParams<{ affiliateId: string }>();
  return <Navigate to={`/partner/${affiliateId || ''}/about`} replace />;
};

const LegacyPartnerHomeRedirect = () => {
  const { affiliateId = '' } = useParams<{ affiliateId: string }>();
  const member = String(affiliateId).trim();
  // Keep shared legacy affiliate store links alive, but use one storefront UI.
  const path = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(member)
    ? `/store/id/${encodeURIComponent(member)}`
    : `/store/${encodeURIComponent(member)}`;
  return <Navigate to={path} replace />;
};

const LegacyReferralRedirect = () => {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: '/referrals', search, hash }} replace />;
};

const LegacyAffiliateProductRedirect = () => {
  const { affiliateId, productId } = useParams<{ affiliateId: string; productId: string }>();
  return <Navigate to={`/partner/${affiliateId || ''}/product/${productId || ''}`} replace />;
};

const RouteFallback = () => (
  <div className="min-h-screen bg-slate-50 flex items-center justify-center">
    <div className="text-center">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-slate-800 mx-auto"></div>
      <p className="mt-3 text-sm font-medium text-gray-600">Loading...</p>
    </div>
  </div>
);

const BusinessRoute = ({ children, affiliateOnly = false }: { children: React.ReactNode; affiliateOnly?: boolean }) => {
  const { user, profile, userRoles, loading } = useAuth();
  const location = useLocation();

  if (loading) return <RouteFallback />;
  if (!user) return <Navigate to={'/auth/login?next=' + encodeURIComponent(location.pathname + location.search)} replace />;

  const roles = getNormalizedAccountRoles(userRoles, profile?.primary_role, profile?.role);
  const isAdmin = roles.includes('admin') || canAccessCJImport(user.email || profile?.email || '');

  if (affiliateOnly && !roles.includes('affiliate')) {
    return <Navigate to={isAdmin || hasBusinessAccountAccess(roles) ? '/business' : '/account'} replace />;
  }

  if (!isAdmin && !hasBusinessAccountAccess(roles)) {
    return <Navigate to="/account" replace />;
  }

  return <>{children}</>;
};

const LegacyDashboardRedirect = () => {
  const { user, profile, userRoles, loading } = useAuth();
  const location = useLocation();

  if (loading) return <RouteFallback />;

  if (!user) {
    const next = location.pathname + location.search;
    return <Navigate to={'/auth/login?next=' + encodeURIComponent(next)} replace />;
  }

  const roles = getNormalizedAccountRoles(userRoles, profile?.primary_role, profile?.role);
  const isAdmin = roles.includes('admin') || canAccessCJImport(user.email || profile?.email || '');
  return <Navigate to={legacyDashboardTarget(location.pathname, location.search, hasBusinessAccountAccess(roles), isAdmin)} replace />;
};

// Store settings now live inside the unified dashboard.
const StoreSettingsRoute = () => <Navigate to="/business?tab=store-customization" replace />;

// Beautiful Home Page Component (DEPRECATED - using HomePageBZO)
// Removed to avoid build errors - see HomePageBZO.tsx for active homepage

const LegacySearchRedirect = () => {
  const location = useLocation();
  return <Navigate to={`/marketplace${location.search}${location.hash}`} replace />;
};

const AppWorking: React.FC = () => {
  const [authModal, setAuthModal] = useState<{ isOpen: boolean; mode: 'login' | 'register'; audience: 'buyer' | 'business' }>({ isOpen: false, mode: 'login', audience: 'business' });
  const [showSimpleSignup, setShowSimpleSignup] = useState(false);
  const [paymentModal, setPaymentModal] = useState<{ isOpen: boolean; product: any }>({ isOpen: false, product: null });

  // Initialize referral tracking on app load
  useEffect(() => {
    initializeReferralTracking();
  }, []);

  useEffect(() => {
    const handler = (e: any) => {
      setAuthModal({
        isOpen: true,
        mode: e.detail?.mode === 'register' ? 'register' : 'login',
        audience: e.detail?.audience === 'buyer' ? 'buyer' : 'business',
      });
    };
    window.addEventListener('open-auth-modal', handler);
    return () => window.removeEventListener('open-auth-modal', handler);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined' || typeof navigator === 'undefined') return;

    const clipboardAny = (navigator as any).clipboard;
    if (!clipboardAny || typeof clipboardAny.writeText !== 'function') return;
    if (clipboardAny.__beezioPatchedWriteText) return;

    const originalWriteText = clipboardAny.writeText.bind(clipboardAny);

    clipboardAny.writeText = async (value: string) => {
      const text = String(value ?? '');
      try {
        return await originalWriteText(text);
      } catch (firstError) {
        try {
          const textarea = document.createElement('textarea');
          textarea.value = text;
          textarea.setAttribute('readonly', 'true');
          textarea.style.position = 'fixed';
          textarea.style.top = '-1000px';
          textarea.style.left = '-1000px';
          document.body.appendChild(textarea);
          textarea.focus();
          textarea.select();
          const copied = document.execCommand('copy');
          document.body.removeChild(textarea);
          if (copied) return;
        } catch {
          // ignore and rethrow original
        }
        throw firstError;
      }
    };

    clipboardAny.__beezioPatchedWriteText = true;
  }, []);

  const handlePaymentSuccess = (paymentIntent: any) => {
    console.log('Payment successful:', paymentIntent);
    setPaymentModal({ isOpen: false, product: null });
  };

  const handlePaymentError = (error: string) => {
    console.error('Payment error:', error);
  };

  const isStorefrontPath = (pathname: string) => {
    const clean = String(pathname || '/');
    if (clean === '/' || clean === '') return false;
    // Shopper accounts remain part of the main app and need the shared mobile
    // header and bottom quick-navigation bar.
    if (clean.startsWith('/account')) return false;

    // Explicit storefront namespaces
    if (clean.startsWith('/store/')) return true;
    if (clean.startsWith('/partner/')) return true;

    // Slug-based storefront routes live at the root (/:storeSlug, /:storeSlug/product/:id, /:storeSlug/:pageSlug)
    const firstSeg = clean.split('?')[0].split('#')[0].split('/').filter(Boolean)[0] || '';
    if (!firstSeg) return false;

    const reserved = new Set([
      'home',
      'revolutionary',
      'marketplace',
      'products',
      'stores',
      'real-estate',
      'vehicles',
      'affiliates',
      'referrals',
      'support',
      'services',
      'restaurant-specials',
      'deals',
      'events',
      'following',
      'business-updates',
      'newsletter',
      'about',
      'search',
      'product',
      'affiliate',
      'af',
      'i',
      'how-it-works',
      'auth',
      'onboarding',
      'start-earning',
      'sellers',
      'seller',
      'dashboard',
      'business',
      'add-product',
      'admin',
      'signup',
      'join',
      'join-business',
      'local-business',
      'get-started',
      'cart',
      'checkout',
      'reset-password',
      'change-password',
      'orders',
      'order-confirmation',
      'contact-support',
      'inbox',
      'messages',
      'local-plan',
      'messaging-smoke',
      'write-review',
      'contact',
      'privacy',
      'terms',
      'debug-sw',
      'legal',
      'returns',
      'shipping',
      'faq',
      'help-center',
      'affiliate-guide',
      'store',
      'partner',
      'store-builder',
      'sell', 'earn', 'directory', 'promote', 'promoters',
      'paypal',
      'insurance',
    ]);

    return !reserved.has(firstSeg);
  };

  const StorefrontChromeGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { user, profile, userRoles, hasRole, loading: authLoading } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const [isMobileDashboardSubNavOpen, setIsMobileDashboardSubNavOpen] = useState(false);
    const isPrintView = location.pathname === '/business/invites' && new URLSearchParams(location.search).has('print');
    const ownDiscoveryHeader = /^(?:\/|\/home\/?|\/(?:marketplace|products)\/?|\/directory\/[^/]+\/[^/]+\/?)$/.test(location.pathname);
    const compactHeader = ownDiscoveryHeader || /^\/(sell|earn)\/?$/.test(location.pathname);
    const compactTownFooter = ownDiscoveryHeader && !/^\/(?:marketplace|products)\/?$/.test(location.pathname);
    const hidePlatformChrome = isPrintView || isStorefrontPath(location.pathname) || (hasStoredStorefrontScope() && (location.pathname === '/cart' || location.pathname.startsWith('/checkout')));
    const hideGlobalAuthModal =
      location.pathname === '/auth/login' ||
      location.pathname === '/auth/signup' ||
      location.pathname === '/account/login' ||
      location.pathname === '/account/signup';
    const params = new URLSearchParams(location.search);
    const sectionParam = String(params.get('section') || '').toLowerCase();
    const tabParam = String(params.get('tab') || '').toLowerCase();
    const dashboardPathSection =
      location.pathname.startsWith('/dashboard/') || location.pathname.startsWith('/business/')
        ? String(location.pathname.split('/')[2] || '').toLowerCase()
        : '';
    const requestedDashboardSection = sectionParam || dashboardPathSection;
    const isAdminDashboardUser = Boolean(
      user &&
        (String(profile?.primary_role || profile?.role || '').toLowerCase() === 'admin' ||
          userRoles.map((role) => String(role || '').toLowerCase()).includes('admin') ||
          hasRole?.('admin') ||
          canAccessCJImport(user.email || profile?.email || ''))
    );
    const activeDashboardSection =
      requestedDashboardSection === 'buyer'
        ? 'buyer'
        : requestedDashboardSection === 'admin' && isAdminDashboardUser
        ? 'admin'
        : requestedDashboardSection === 'affiliate' || requestedDashboardSection === 'influencer'
        ? requestedDashboardSection
        : 'seller';
    const customerAccountPath = `/account${tabParam ? `?tab=${encodeURIComponent(tabParam)}` : ''}`;
    const normalizedAccountRoles = getNormalizedAccountRoles(userRoles, profile?.primary_role, profile?.role);
    const buyerOnlyDashboard = Boolean(user && isBuyerOnlyAccount(normalizedAccountRoles));
    const dashboardCanBrowseAffiliateOffers = normalizedAccountRoles.includes('affiliate');
    const isDashboardPath = location.pathname.startsWith('/dashboard') || location.pathname.startsWith('/business');
    const isProductEditorRoute =
      location.pathname === '/dashboard/products/add' ||
      location.pathname === '/business/products/add' ||
      location.pathname === '/seller/products/new' ||
      location.pathname.startsWith('/dashboard/products/edit/') ||
      location.pathname.startsWith('/business/products/edit/');
    const isFallbackBusinessHydration =
      Boolean(user) &&
      Boolean((profile as any)?.__is_fallback) &&
      requestedDashboardSection !== 'buyer';

    const shouldRedirectBuyerDashboard =
      isDashboardPath &&
      !authLoading &&
      !isFallbackBusinessHydration &&
      (activeDashboardSection === 'buyer' || buyerOnlyDashboard);

    const businessDashboardSubNav = [
      { id: 'products', label: 'Products', icon: Package, description: 'Manage products your business sells' },
      { id: 'orders', label: 'Orders', icon: ShoppingCart, description: 'Review sales, shipping, and fulfillment status' },
      { id: 'store-customization', label: 'Your Website', icon: Store, description: 'Design your free website, branding, collections, and custom pages' },
      { id: 'single-product', label: 'Single Product', icon: ExternalLink, description: 'Create focused single-item promotions' },
      { id: 'influencer-promo', label: 'Influencer Promo', icon: Users, description: 'Create influencer recruiting promotional pages' },
      { id: 'financials', label: 'Financials', icon: CreditCard, description: 'Seller, affiliate, and influencer sales data and payout visibility' },
      { id: 'analytics', label: 'Analytics', icon: Zap, description: 'See traffic, sales, and conversion activity' },
      { id: 'support', label: 'Support', icon: HelpCircle, description: 'Get platform help' },

    ];
    const dashboardSubNav =
      activeDashboardSection === 'buyer'
        ? [
            { id: 'overview', label: 'Overview', icon: BarChart3, description: 'Buyer dashboard summary' },
            { id: 'orders', label: 'Orders', icon: ShoppingCart, description: 'Review purchases and receipts' },
            { id: 'purchases', label: 'Purchases', icon: Package, description: 'Access purchased items' },
            { id: 'wishlist', label: 'Wishlist', icon: Store, description: 'Saved products' },
            { id: 'support', label: 'Support', icon: HelpCircle, description: 'Get order support' },
          ]
        : activeDashboardSection === 'seller' || activeDashboardSection === 'affiliate' || activeDashboardSection === 'influencer' || activeDashboardSection === 'admin'
        ? businessDashboardSubNav
        : [];

    const dashboardSectionLabel =
      requestedDashboardSection === 'affiliate'
        ? 'Affiliate Dashboard'
        : requestedDashboardSection === 'influencer'
        ? 'Influencer Dashboard'
        : requestedDashboardSection === 'admin'
        ? 'Admin Dashboard'
        : requestedDashboardSection === 'buyer'
        ? 'Buyer Dashboard'
        : location.pathname.startsWith('/business')
        ? 'Business Center'
        : 'Seller Dashboard';

    const showPersistentDashboardSubNav = showBusinessNavigation(location.pathname, Boolean(user), hidePlatformChrome, isProductEditorRoute) && dashboardSubNav.length > 0;
    const activeDashboardTabId =
      tabParam === 'fulfillment'
        ? 'orders'
        : tabParam === 'overview'
        ? 'products'
        : tabParam === 'earnings' || tabParam === 'payouts'
        ? 'financials'
        : tabParam === 'integrations'
        ? 'products'
        : activeDashboardSection === 'admin'
        ? 'admin'
        : tabParam || 'products';
    const defaultDashboardTabId = activeDashboardSection === 'buyer' ? 'overview' : 'products';
    const activeDashboardTab =
      dashboardSubNav.find((tab) => tab.id === activeDashboardTabId) ||
      dashboardSubNav.find((tab) => tab.id === defaultDashboardTabId);
    const dashboardBasePath = location.pathname.startsWith('/business') ? '/business' : '/dashboard';

    useEffect(() => {
      setIsMobileDashboardSubNavOpen(false);
    }, [location.pathname, location.search]);

    const handlePersistentDashboardNavClick = (tabId: string) => {
      if (tabId === 'admin') { navigate('/admin/platform'); return; }
      if (tabId === 'store-customization') {
        navigate('/store-builder');
        return;
      }
      navigate(activeDashboardSection === 'buyer' ? '/account?tab=' + encodeURIComponent(tabId) : businessPath(requestedDashboardSection, tabId));
    };

    return (
      <div className={hidePlatformChrome ? 'min-h-screen' : 'min-h-screen bg-bzo-gradient'}>
        {!hidePlatformChrome && !ownDiscoveryHeader && (
          compactHeader ? <EntryHeader /> : <GlobalHeaderBar />
        )}

        {showPersistentDashboardSubNav && (
          <div className="mt-[6.375rem] border-b border-slate-200 bg-[#faf9f5] xl:sticky xl:top-[6.375rem] xl:z-40">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
              <div className="xl:hidden py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-600">{dashboardSectionLabel}</div>
                    <div className="truncate text-sm font-bold text-slate-950">{activeDashboardTab?.label || 'Products'}</div>
                  </div>
                  <div className="flex shrink-0 flex-wrap justify-end gap-2">
                    <Link to="/store-builder" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#101820] px-3 text-xs font-bold text-[#ffcb05]">Customize My Store</Link>
                    {dashboardCanBrowseAffiliateOffers && <Link to="/affiliate/dashboard" className="inline-flex min-h-11 items-center justify-center rounded-lg border border-amber-400 bg-white px-3 text-xs font-bold text-[#101820]">Affiliate Tools</Link>}
                    {activeDashboardSection === 'seller' && (isAdminDashboardUser || normalizedAccountRoles.includes('seller')) && <Link to="/business/products/add" className="inline-flex min-h-11 items-center justify-center rounded-lg border border-amber-400 bg-white px-3 text-xs font-bold text-[#101820]">+ Product</Link>}
                  </div>
                </div>
                <nav aria-label="Business sections" className="mt-3 grid grid-cols-4 gap-1">
                  {dashboardSubNav.filter((tab) => ['products', 'orders', 'store-customization', 'financials'].includes(tab.id)).map((tab) => {
                    const Icon = tab.icon;
                    const label = tab.id === 'financials' ? 'Earnings' : tab.id === 'store-customization' ? 'Customize' : tab.label;
                    return <button key={tab.id} type="button" aria-current={activeDashboardTabId === tab.id ? 'page' : undefined} onClick={() => handlePersistentDashboardNavClick(tab.id)} className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-[11px] font-semibold ${activeDashboardTabId === tab.id ? 'bg-[#101820] text-[#ffcb05]' : 'bg-white text-slate-700'}`}><Icon className="h-4 w-4" aria-hidden="true" />{label}</button>;
                  })}
                </nav>
                <nav aria-label="Website and promotion quick links" className="mt-2 grid grid-cols-2 gap-2">
                  <Link to="/store-builder" className="flex min-h-14 items-center justify-center rounded-lg bg-[#101820] px-2 py-2 text-center text-xs font-bold text-[#ffcb05]">Customize My Store</Link>
                  <Link to="/account?tab=ambassador" className="flex min-h-14 items-center justify-center rounded-lg border border-amber-300 bg-white px-2 py-2 text-center text-xs font-bold text-slate-900">Refer &amp; Earn</Link>
                </nav>
                <button type="button" onClick={() => setIsMobileDashboardSubNavOpen((current) => !current)} className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 text-xs font-semibold text-slate-700" aria-expanded={isMobileDashboardSubNavOpen} aria-controls="business-more-sections">More business tools<ChevronDown className={`h-4 w-4 ${isMobileDashboardSubNavOpen ? 'rotate-180' : ''}`} /></button>
                {isMobileDashboardSubNavOpen && (
                  <nav id="business-more-sections" aria-label="More business tools" className="mt-2 grid grid-cols-2 gap-2">
                    {dashboardSubNav.filter((tab) => !['products', 'orders', 'store-customization', 'financials'].includes(tab.id)).map((tab) => <button key={tab.id} type="button" onClick={() => handlePersistentDashboardNavClick(tab.id)} className="min-h-11 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700">{tab.label}</button>)}
                  </nav>
                )}
              </div>

              <div className="hidden xl:flex items-center gap-3 overflow-x-auto py-2">
                <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
                {dashboardSubNav.map((tab) => {
                  const Icon = tab.icon;
                  const isActive =
                    activeDashboardTabId === tab.id || (!activeDashboardTabId && tab.id === defaultDashboardTabId);

                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handlePersistentDashboardNavClick(tab.id)}
                      className={`inline-flex items-center gap-2 whitespace-nowrap rounded-md border px-3 py-2 text-sm font-semibold transition-colors ${
                        isActive
                          ? 'border-[#101820] bg-[#101820] text-[#ffcb05]'
                          : 'border-transparent text-[#2e2300] hover:border-[#d6ab00] hover:bg-[#ffef9f]'
                      }`}
                      title={tab.description}
                    >
                      <Icon className="h-4 w-4" />
                      {tab.label}
                    </button>
                  );
                })}
                </nav>
                <div className="flex shrink-0 items-center gap-2 border-l border-[#d6ab00] pl-3">
                  {dashboardCanBrowseAffiliateOffers && <Link to="/affiliate/dashboard" className="inline-flex items-center whitespace-nowrap rounded-md border bg-white px-3 py-2 text-sm font-semibold text-slate-950">Affiliate Tools</Link>}
                  {activeDashboardSection === 'seller' && (isAdminDashboardUser || normalizedAccountRoles.includes('seller')) && <Link
                    to={dashboardBasePath + '/products/add'}
                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-[#101820] px-3 py-2 text-sm font-semibold text-[#ffcb05] hover:bg-[#26313f]"
                  >
                    Add product
                  </Link>}
                  <Link to="/store-builder" className="inline-flex items-center gap-2 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800">Customize My Store</Link>
                  <Link
                    to="/marketplace"
                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-semibold text-[#101820] hover:bg-[#ffef9f]"
                  >
                    Shop public Marketplace
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}

        {shouldRedirectBuyerDashboard ? (
          <Navigate to={customerAccountPath} replace />
        ) : null}

        <main className={hidePlatformChrome ? '' : showPersistentDashboardSubNav ? 'pb-16 pt-0 xl:pb-0' : (compactHeader ? '' : 'pb-20 pt-[6.375rem] xl:pb-0')}>
          {children}
        </main>

        {!hidePlatformChrome && (
          <Footer compact={compactTownFooter} />
        )}

        {/* Auth Modal */}
        {!hideGlobalAuthModal && authModal.isOpen && (
          <Suspense fallback={<p role="status" className="sr-only">Loading sign in…</p>}>
            <AuthModal
              isOpen
              mode={authModal.mode}
              audience={authModal.audience}
              onClose={() => setAuthModal(prev => ({ ...prev, isOpen: false }))}
            />
          </Suspense>
        )}

        {/* Simple Signup Modal */}
        {showSimpleSignup && (
          <Suspense fallback={<p role="status" className="sr-only">Loading signup…</p>}>
            <SimpleSignupModal
              isOpen
              onClose={() => setShowSimpleSignup(false)}
              onSuccess={() => setShowSimpleSignup(false)}
            />
          </Suspense>
        )}

        {/* Payment Modal */}
        {paymentModal.isOpen && paymentModal.product && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-lg shadow-xl w-full max-w-6xl max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between p-6 border-b">
                <h2 className="text-2xl font-bold text-gray-900">Checkout</h2>
                <button
                  onClick={() => setPaymentModal({ isOpen: false, product: null })}
                  className="p-2 hover:bg-gray-100 rounded-full transition-colors"
                >
                  ×
                </button>
              </div>
              <Suspense fallback={<p role="status" className="p-6">Loading checkout…</p>}>
                <PaymentForm
                  product={paymentModal.product}
                  onSuccess={handlePaymentSuccess}
                  onError={handlePaymentError}
                />
              </Suspense>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <GlobalProvider>
      <AuthProvider>
        <CartProvider>
          <AffiliateProvider>
            <Router>
              <ScrollToTop />
              <CustomDomainHandler>
              <SignupWelcomeGuide />
              <FollowingActivityTracker />
              <StorefrontChromeGate>
                <Suspense fallback={<RouteFallback />}>
                  <Routes>
                    <Route path="/" element={<BeezioHomeEntry townHome={<HomePageBZO />} />} />
                    <Route path="/home" element={<HomePageBZO />} />
<Route path="/events" element={<EventsPage />} />
                    <Route path="/events/local/:id" element={<CuratedEventPage />} />
                    <Route path="/events/:id" element={<BusinessActivityPage kind="events" />} />
<Route path="/business/promotions" element={<BusinessRoute><BusinessPromotions /></BusinessRoute>} />
<Route path="/business/menu" element={<BusinessRoute><ManageMenu /></BusinessRoute>} />
<Route path="/business/events" element={<BusinessRoute><ManageEventsPage /></BusinessRoute>} />
                    <Route path="/business/listings" element={<BusinessRoute><ManageClassifiedListings /></BusinessRoute>} />
                    <Route path="/local-plan" element={<LocalPlanningPage />} />
                    <Route path="/real-estate" element={<ClassifiedMarketplace kind="property" />} />
                    <Route path="/real-estate/:id" element={<ClassifiedDetail kind="property" />} />
                    <Route path="/vehicles" element={<ClassifiedMarketplace kind="vehicle" />} />
                    <Route path="/vehicles/:id" element={<ClassifiedDetail kind="vehicle" />} />
                    <Route path="/revolutionary" element={<Navigate to="/how-it-works" replace />} />
                    <Route path="/marketplace" element={<MarketplacePage />} />
                    <Route path="/picks" element={<SharedProductCollectionPage />} />
                    <Route path="/digital-products" element={<Navigate to="/marketplace" replace />} />
                    <Route path="/digital-world" element={<Navigate to="/marketplace" replace />} />
                    <Route path="/products" element={<MarketplacePage />} />
                    <Route path="/insurance" element={<InsurancePublicRoute><InsuranceMarketplacePage /></InsurancePublicRoute>} />
                    <Route path="/insurance/agent/setup" element={<InsuranceAgentRoute><InsuranceAgentSetupPage /></InsuranceAgentRoute>} />
                    <Route path="/insurance/:slug" element={<InsurancePublicRoute><InsuranceListingPage /></InsurancePublicRoute>} />
                    <Route path="/stores" element={<StoresPage />} />
                    <Route path="/site-index" element={<SiteIndexPage />} />
                    <Route path="/things-to-do" element={<ThingsToDoPage />} />
                    <Route path="/directory" element={<Navigate to="/stores" replace />} />
                    <Route path="/referrals" element={<AmbassadorPage />} />
                    <Route path="/sell" element={<FrontDoorPage />} />
                    <Route path="/earn" element={<FrontDoorPage />} />
                    <Route path="/affiliates/dashboard" element={<Navigate to="/affiliate/dashboard" replace />} />
                    <Route path="/deals" element={<LegacyNationalCouponRoute />} />
                    <Route path="/national-deals" element={<NationalDealsPage />} />
                    <Route path="/deals/local/:id" element={<CuratedOfferPage />} />
                    <Route path="/deals/:id" element={<BusinessActivityPage kind="deals" />} />
                    <Route path="/following" element={<FollowedBusinessesPage />} />
                    <Route path="/business/claim" element={<DirectoryClaimPage />} />
                    <Route path="/directory/:state/:city" element={<TownDirectoryPage />} />
                    <Route path="/directory/:state/:city/deals" element={<TownDirectDealsPage />} />
                    <Route path="/directory/:state/:city/deals/:id" element={<TownDirectDealsPage />} />
                    <Route path="/directory/:state/:city/events" element={<TownReviewedEventsPage />} />
                    <Route path="/directory/:state/:city/events/:id" element={<TownReviewedEventsPage />} />
                    <Route path="/directory/:state/:city/:businessSlug" element={<DirectoryClaimPage />} />
                    <Route path="/local-business/:id" element={<B2BLocalBusinessPage />} />
                    <Route path="/join-business" element={<JoinBusinessBillingPage />} />
                    <Route path="/business/claims" element={<DirectoryClaimsDashboard />} />
                    <Route path="/admin/directory-claims" element={<AdminRoute><AdminDirectoryClaims /></AdminRoute>} />
                    <Route path="/business/community" element={<BusinessRoute><BusinessCommunityPage /></BusinessRoute>} />
                    <Route path="/business/audience" element={<BusinessRoute><FollowingDashboardPage /></BusinessRoute>} />
                    <Route path="/admin/audience" element={<AdminRoute><FollowingDashboardPage admin /></AdminRoute>} />
                    <Route path="/business-updates/:id" element={<BusinessAnnouncementPage />} />
                    <Route path="/about" element={<AboutPage />} />
                    <Route path="/ambassadors" element={<LegacyReferralRedirect />} />
                    <Route path="/earn-by-referring" element={<AmbassadorPage sideIncome />} />
                    <Route path="/search" element={<LegacySearchRedirect />} />
                    <Route path="/product/:productId" element={<ProductDetailPage />} />
                    <Route path="/:storeSlug/product/:productId" element={<ProductDetailPage />} />
                    <Route path="/store/:storeSlug/product/:productId" element={<ProductDetailPage />} />
                    <Route path="/seller/:storeSlug/product/:productId" element={<ProductDetailPage />} />
                    <Route path="/affiliate/:affiliateId/product/:productId" element={<LegacyAffiliateProductRedirect />} />
                    <Route path="/partner/:storeSlug/product/:productId" element={<ProductDetailPage />} />
                    <Route path="/af/:code" element={<AffiliateRedirectPage />} />
                    <Route path="/i/:code" element={<InfluencerRedirectPage />} />
                    <Route path="/promo/join/:code" element={<InfluencerRecruitPromoPage />} />
                    <Route path="/promo/beezio/:code" element={<InfluencerRecruitPromoPage />} />
                    <Route path="/how-it-works" element={<BusinessLandingPage audience="overview" />} />
                    <Route path="/join" element={<JoinPage />} />
                    <Route path="/influencers" element={<InfluencerNetworkPage />} />
                    <Route path="/auth" element={<Navigate to="/auth/login" replace />} />
                    <Route path="/auth/login" element={<AuthPage mode="login" />} />
                    <Route path="/auth/register" element={<AuthPage mode="register" />} />
                    <Route path="/auth/signup" element={<AuthPage mode="register" />} />
                    <Route path="/account" element={<AccountHubPage />} />
                    <Route path="/account/newsletter" element={<LocalNewsletterPage account />} />
                    <Route path="/newsletter" element={<LocalNewsletterPage />} />
                    <Route path="/account/buyer" element={<StorefrontBuyerAccountPage />} />
                    <Route path="/account/login" element={<StorefrontAuthPage mode="login" />} />
                    <Route path="/account/register" element={<StorefrontAuthPage mode="register" />} />
                    <Route path="/account/signup" element={<StorefrontAuthPage mode="register" />} />
                    <Route path="/onboarding" element={<OnboardingPage />} />
                    <Route path="/paypal/connect/callback" element={<PayPalConnectCallbackPage />} />
                    <Route path="/start-earning" element={<BusinessLandingPage audience="influencer" />} />
                    <Route path="/sellers" element={<BusinessLandingPage audience="seller" />} />
                    <Route path="/seller/signup" element={<SignUpPage defaultIntent="sell" />} />
                    <Route path="/affiliates" element={<BusinessLandingPage audience="affiliate" />} />
                    <Route path="/affiliate" element={<BusinessAffiliateEarningsPage />} />
                    <Route path="/affiliate/signup" element={<SignUpPage defaultIntent="earn" />} />
                    <Route path="/affiliate-signup" element={<SignUpPage defaultIntent="earn" />} />
                    <Route path="/affiliate/products" element={<BusinessRoute affiliateOnly><AffiliateProductsPage /></BusinessRoute>} />
                    <Route path="/affiliate/sign-in" element={<Navigate to="/auth/login?audience=business&next=%2Faffiliate%2Fdashboard" replace />} />
                    <Route path="/affiliate/dashboard" element={<BusinessRoute affiliateOnly><AffiliateWorkspacePage /></BusinessRoute>} />
                    <Route path="/store-builder" element={<BusinessRoute><StoreBuilderPage /></BusinessRoute>} />
                    <Route path="/business/promote" element={<BusinessRoute><PromoteProductToolsPage /></BusinessRoute>} />
                    <Route path="/business/invites" element={<BusinessRoute><InfluencerToolsPage /></BusinessRoute>} />
                    <Route path="/business" element={<BusinessRoute><Dashboard mode="business" /></BusinessRoute>} />
                    {paidServicesEnabled && <Route path="/business/services" element={<BusinessRoute><ManageServicesPage /></BusinessRoute>} />}
                    {paidServicesEnabled && <Route path="/admin/services" element={<AdminRoute><ManageServicesPage /></AdminRoute>} />}
                    {paidServicesEnabled && <Route path="/services" element={<LocalServicesPage />} />}
                    {import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true' && <Route path="/restaurant-specials" element={<LocalServicesPage restaurant />} />}
                    {import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true' &&
                      <Route path="/sell-local" element={<SellerProductFormPage localListing />} />}
                    <Route path="/business/products/add" element={<BusinessRoute><SellerProductFormPage /></BusinessRoute>} />
                    <Route path="/business/products/edit/:id" element={<BusinessRoute><ProductForm editMode={true} /></BusinessRoute>} />
                    <Route path="/business/:section" element={<BusinessRoute><Dashboard mode="business" /></BusinessRoute>} />
                    <Route path="/dashboard" element={<LegacyDashboardRedirect />} />
                    <Route path="/dashboard/buyer" element={<Navigate to="/account" replace />} />
                    <Route path="/dashboard/seller" element={<Navigate to="/business?section=seller" replace />} />
                    <Route path="/dashboard/affiliate" element={<Navigate to="/business?section=affiliate" replace />} />
                    <Route path="/dashboard/influencer" element={<Navigate to="/business?section=influencer" replace />} />
                    <Route path="/dashboard/:section" element={<LegacyDashboardRedirect />} />
                    <Route path="/dashboard/store-settings" element={<StoreSettingsRoute />} />
                    <Route path="/add-product" element={<BusinessRoute><SellerProductFormPage /></BusinessRoute>} />
                    <Route path="/add-product-old" element={<AddProductPage />} />
                    <Route path="/dashboard-preview" element={<Navigate to="/sellers" replace />} />
                    <Route path="/affiliate-dashboard-preview" element={<Navigate to="/affiliates" replace />} />
                    <Route path="/buyer-dashboard-preview" element={<Navigate to="/join" replace />} />
                    {/* Public store URLs (slug-based) */}
                    <Route path="/store/:storeSlug" element={<StoreSlugRoute />} />
                    <Route path="/store/:storeSlug/about" element={<StoreSlugRoute mode="about" />} />
                    <Route path="/seller/:storeSlug" element={<StoreSlugRoute />} />
                    <Route path="/seller/:storeSlug/about" element={<StoreSlugRoute mode="about" />} />

                    {/* Legacy ID-based store URLs (avoid colliding with slug routing) */}
                    <Route path="/store/id/:sellerId" element={<SellerStorePage />} />
                    <Route path="/store/id/:sellerId/about" element={<SellerAboutPage />} />
                    <Route path="/affiliate/:affiliateId" element={<LegacyAffiliateStoreRedirect />} />
                    <Route path="/affiliate/:affiliateId/about" element={<LegacyAffiliateAboutRedirect />} />
                    <Route path="/partner/:affiliateId" element={<LegacyPartnerHomeRedirect />} />
                    <Route path="/partner/:affiliateId/about" element={<AffiliateAboutPage />} />
                    <Route path="/affiliate/share" element={<AffiliateShareHubPage />} />
                    <Route path="/promo/product/:productId" element={<AffiliateSingleProductPromoPage />} />
                    <Route path="/affiliate/promo/:productId" element={<AffiliateSingleProductPromoPage />} />
                    <Route path="/:ownerType/:username/:pageSlug" element={<CustomPageView />} />
                    <Route path="/dashboard/products/add" element={<Navigate to="/business/products/add" replace />} />
                    <Route path="/dashboard/products/edit/:id" element={<BusinessRoute><ProductForm editMode={true} /></BusinessRoute>} />
                    <Route path="/seller/products" element={<Navigate to="/business?tab=products" replace />} />
                    <Route path="/dashboard/integrations" element={<Navigate to="/business?tab=products" replace />} />
                    <Route path="/seller/products/new" element={<BusinessRoute><SellerProductFormPage /></BusinessRoute>} />
                    <Route path="/seller/orders" element={<Navigate to="/business?tab=orders" replace />} />
                    <Route path="/buyer/orders" element={<Navigate to="/account?tab=orders" replace />} />
                    <Route path="/profile" element={<ProfileCompletion />} />
                    <Route path="/earnings" element={<BusinessRoute><EarningsDashboard /></BusinessRoute>} />
                    <Route path="/contact" element={<ContactPage />} />
                    <Route path="/debug-sw" element={<DebugServiceWorkerPage />} />
                    <Route path="/privacy" element={<Navigate to="/legal/privacy" replace />} />
                    <Route path="/terms" element={<Navigate to="/legal/terms" replace />} />
                    <Route path="/legal/terms" element={<TermsOfService />} />
                    <Route path="/legal/payments-payouts" element={<PaymentsRolesPayouts />} />
                    <Route path="/legal/seller-terms" element={<SellerTerms />} />
                    <Route path="/legal/partner-terms" element={<PartnerTerms />} />
                    <Route path="/legal/influencer-terms" element={<InfluencerTerms />} />
                    <Route path="/legal/refund-policy" element={<RefundPolicy />} />
                    <Route path="/legal/dispute-policy" element={<DisputePolicy />} />
                    <Route path="/legal/payout-policy" element={<PayoutPolicy />} />
                    <Route path="/legal/privacy" element={<PrivacyPolicy />} />
                    <Route path="/returns" element={<ReturnsPage />} />
                    <Route path="/shipping" element={<ShippingPage />} />
                    <Route path="/help-center" element={<HelpCenterPage />} />
                    <Route path="/faq" element={<FAQPage />} />
                    <Route path="/faq/storefronts" element={<StorefrontSetupFAQPage />} />
                    <Route path="/faq/custom-domains" element={<CustomDomainFAQPage />} />
                    <Route path="/affiliate-guide" element={<AffiliateGuide />} />
                    <Route path="/admin" element={<AdminRoute><Navigate to="/admin/platform" replace /></AdminRoute>} />
                    <Route path="/admin/products" element={<AdminRoute><AdminProductHubPage /></AdminRoute>} />
                    <Route path="/admin/printful" element={<AdminRoute><Navigate to="/admin/products" replace /></AdminRoute>} />
                    <Route path="/admin/suppliers/:supplierId" element={<AdminRoute><Navigate to="/admin/products" replace /></AdminRoute>} />
                    <Route path="/admin/bulk-products" element={<AdminRoute><BulkProductUploadPage /></AdminRoute>} />
                    <Route path="/admin/billing" element={<AdminRoute><AdminBusinessBillingPage /></AdminRoute>} />
                    <Route path="/admin/platform" element={<AdminRoute><PlatformAdminDashboard /></AdminRoute>} />
                    <Route path="/admin/payouts" element={<AdminRoute><AdminPayoutsQueuePage /></AdminRoute>} />
                    <Route path="/admin/storefronts" element={<AdminRoute><AdminStorefrontCleanup /></AdminRoute>} />
                    <Route path="/admin/classifieds" element={<AdminRoute><AdminClassifiedListings /></AdminRoute>} />
                    <Route path="/admin/reports" element={<AdminRoute><AdminMarketplaceReports /></AdminRoute>} />
                    <Route path="/admin/users" element={<AdminRoute><AdminUsersPage /></AdminRoute>} />
                    <Route path="/admin/recruiting" element={<AdminRoute><AdminRecruitingAgentsPage /></AdminRoute>} />
                    <Route path="/admin/business-launch" element={<AdminRoute><BusinessLaunchAdminPage /></AdminRoute>} />
                    <Route path="/admin/town-homepages" element={<AdminRoute><TownHomepageAdminPage /></AdminRoute>} />
                    <Route path="/admin/promotions" element={<AdminRoute><AdminPromotionRates /></AdminRoute>} />
<Route path="/admin/settings" element={<AdminRoute><PlatformSettings /></AdminRoute>} />
                    <Route path="/admin/messaging-smoke" element={<AdminRoute><MessagingSmokeTestPage /></AdminRoute>} />
                    <Route path="/support/ops" element={<SupportRoute><SupportOperationsPage /></SupportRoute>} />
                    <Route path="/support" element={<ContactSupport />} />
                    <Route path="/support/disputes" element={<ContactSupport />} />
                    <Route path="/signup" element={<SignUpPage />} />
                    <Route path="/get-started" element={<SignUpPage />} />
                    <Route path="/auth/verify" element={<AuthConfirmPage />} />
                    <Route path="/auth/confirm" element={<AuthConfirmPage />} />
                    <Route path="/cart" element={<StorefrontShoppingPage><CartPage /></StorefrontShoppingPage>} />
                    <Route path="/checkout" element={<StorefrontShoppingPage><CheckoutPage /></StorefrontShoppingPage>} />
                    <Route path="/checkout/success" element={<StorefrontShoppingPage><CheckoutSuccessPage /></StorefrontShoppingPage>} />
                    <Route path="/checkout/cancel" element={<StorefrontShoppingPage><CheckoutCancelPage /></StorefrontShoppingPage>} />
                    <Route path="/reset-password" element={<ResetPasswordPage />} />
                    <Route path="/change-password" element={<ChangePasswordPage />} />
                    <Route path="/orders" element={<BusinessRoute><OrderManagement /></BusinessRoute>} />
                    {paidServicesEnabled && <Route path="/orders/service/:orderId" element={<ServiceJobPage />} />}
                    <Route path="/order-confirmation" element={<OrderConfirmationPage />} />
                    <Route path="/orders/redeem-special" element={<RedeemRestaurantSpecialPage />} />
                    <Route path="/contact-support" element={<ContactSupport />} />
                    <Route path="/inbox" element={<UniversalInbox />} />
                    <Route path="/messages" element={<UniversalInbox />} />
                    <Route path="/messaging-smoke" element={<MessagingSmokeTestPage />} />
                    <Route path="/write-review/:productId" element={<WriteReview />} />
                    <Route path="/:storeSlug/about" element={<StoreSlugRoute mode="about" />} />
                    <Route path="/:storeSlug/:pageSlug" element={<StoreSlugCustomPageRoute />} />
                    <Route path="/:storeSlug" element={<StoreSlugRoute />} />
                    <Route path="/store/:storeSlug/:pageSlug" element={<StoreSlugCustomPageRoute />} />
                    <Route path="/seller/:storeSlug/:pageSlug" element={<StoreSlugCustomPageRoute />} />
                    <Route path="/partner/:storeSlug/:pageSlug" element={<StoreSlugCustomPageRoute />} />
                  </Routes>
                </Suspense>
              </StorefrontChromeGate>
              </CustomDomainHandler>
            </Router>
        </AffiliateProvider>
        </CartProvider>
      </AuthProvider>
    </GlobalProvider>
  );
};

export default AppWorking;
