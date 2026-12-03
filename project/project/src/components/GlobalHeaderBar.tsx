import FollowingBell from './FollowingBell';
import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ChevronDown,
  DollarSign,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  ShoppingBag,
  ShoppingCart,
  Store,
  User,
  X,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContextMultiRole";
import { useCart } from "../contexts/CartContext";
import { readDirectoryLocation, withDirectoryLocation } from "../utils/directoryLocation";
import { canAccessCJImport } from "../utils/cjImportAccess";
import {
  getBusinessAccountRoles,
  getNormalizedAccountRoles,
} from "../utils/accountRoles";
import { BeezioMark } from "./brand/BeezioBrand";
import MarketplaceSearch from "./MarketplaceSearch";
import InstallBeezio from "./InstallBeezio";

const publicLinks = [
  { label: "Sellers", href: "/sellers" },
  { label: "Affiliates", href: "/affiliates" },
  { label: "Referral program", href: "/referrals" },
  { label: "Directory", href: "/stores" },
  { label: "Direct Deals", href: "/deals" },
  { label: "Shop marketplace", href: "/marketplace" },
];

const GlobalHeaderBar: React.FC = () => {
  const { user, profile, userRoles, signOut } = useAuth();
  const { getTotalItems } = useCart();
  const location = useLocation();
  const navigate = useNavigate();
  const area = readDirectoryLocation(new URLSearchParams(location.search));
  const directoryPath = withDirectoryLocation("/stores", area);
  const localNavigationPath = (href: string) =>
    href === "/stores" || href === "/deals" ? withDirectoryLocation(href, area) : href;
  const isHomepage = location.pathname === "/" || location.pathname === "/home";
  const menuRef = useRef<HTMLDivElement>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const roles = getNormalizedAccountRoles(
    userRoles,
    profile?.primary_role,
    profile?.role,
  );
  const isAdmin =
    roles.includes("admin") ||
    canAccessCJImport(user?.email || profile?.email || "");
  const hasBusinessAccess = Boolean(
    user && (isAdmin || getBusinessAccountRoles(roles).length),
  );
  const isBusiness = /^\/(business|dashboard|admin)(\/|$)/.test(
    location.pathname,
  );
  const count = getTotalItems();
  const mobileLinks = [
    { label: "Shop", href: "/marketplace", icon: ShoppingBag },
    hasBusinessAccess
      ? { label: "Business", href: "/business", icon: LayoutDashboard }
      : { label: "Start", href: "/signup", icon: Store },
    ...(hasBusinessAccess ? [{ label: "My store", href: "/store-builder", icon: Store }] : []),
    { label: "Account", href: user ? "/account" : "/auth/login", icon: User },
    { label: "Cart", href: "/cart", icon: ShoppingCart },
  ];

  useEffect(() => {
    setAccountOpen(false);
    setMobileOpen(false);
  }, [location.pathname, location.search]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node))
        setAccountOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAccountOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  return (
    <>
      <header className="bz-header fixed inset-x-0 top-0 z-[70] border-b border-[#e8b900] bg-[#ffcb05] text-[#101820]">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link to={withDirectoryLocation("/", area)} aria-label="Beezio home">
            <BeezioMark
              subtitle={isBusiness ? "Business Center" : "Sell. Share. Earn."}
            />
          </Link>
          {!isHomepage && <MarketplaceSearch className="bz-header-search" />}
          <nav
            aria-label="Main navigation"
            className="hidden items-center gap-4 2xl:flex"
          >
            {publicLinks.map((link) => (
              <Link
                key={link.href}
                to={localNavigationPath(link.href)}
                aria-current={
                  location.pathname === link.href ? "page" : undefined
                }
                className={`text-sm hover:text-slate-900 ${location.pathname === link.href ? "font-semibold text-slate-950" : "text-slate-600"}`}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            {hasBusinessAccess ? (
              <Link
                to="/business/products/add"
                className="hidden items-center gap-1 rounded-lg bg-[#101820] px-3 py-2 text-xs font-semibold text-[#ffcb05] sm:inline-flex"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add product
              </Link>
            ) : (
              <Link
                to="/signup"
                className="hidden rounded-lg bg-black px-3 py-2 text-xs font-semibold text-white hover:bg-neutral-800 sm:inline-flex"
              >
                Start your free website
              </Link>
            )}
            {user && <FollowingBell userId={user.id} />}
            <Link
              to="/cart"
              aria-label={`Cart${count ? `, ${count} items` : ""}`}
              className="relative inline-flex items-center gap-1 rounded-lg p-2 text-slate-700 hover:bg-slate-50"
            >
              <ShoppingCart className="h-5 w-5" aria-hidden="true" />
              {count > 0 && (
                <span className="rounded-full bg-[#ffcb05] px-1.5 text-xs font-semibold text-[#101820]">
                  {count}
                </span>
              )}
            </Link>
            {user ? (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setAccountOpen(!accountOpen)}
                  aria-label="Account menu"
                  aria-expanded={accountOpen}
                  aria-controls="beezio-account-menu"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 p-2 text-slate-700"
                >
                  <User className="h-4 w-4" />
                  <ChevronDown className="h-3 w-3" />
                </button>
                {accountOpen && (
                  <nav
                    id="beezio-account-menu"
                    aria-label="Your account"
                    className="absolute right-0 mt-3 w-64 rounded-xl border border-slate-200 bg-white p-2 text-sm shadow-lg"
                  >
                    <p className="truncate border-b border-slate-100 px-3 py-3 font-semibold">
                      {profile?.full_name || "Your account"}
                    </p>
                    <Link
                      to="/account"
                      className="block rounded-lg px-3 py-3 text-slate-700 hover:bg-slate-50"
                    >
                      Shopper Account
                    </Link>
                    {hasBusinessAccess && (
                      <Link
                        to="/business/products/add"
                        className="flex items-center gap-2 rounded-lg bg-[#fff4bb] px-3 py-3 font-semibold text-slate-900"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Add product
                      </Link>
                    )}
                    {hasBusinessAccess && (
                      <>
                        <Link to="/store-builder" className="flex items-center gap-2 rounded-lg bg-[#101820] px-3 py-3 font-bold text-[#ffcb05]">
                          <Store className="h-4 w-4" /> Customize My Store
                        </Link>
                        <Link to="/business" className="block rounded-lg px-3 py-3 text-slate-700 hover:bg-slate-50">
                          Business Center
                        </Link>
                        <Link to="/business/promote" className="block rounded-lg px-3 py-3 font-semibold text-slate-800 hover:bg-slate-50">
                          Product Links & QR Codes
                        </Link>
                        <Link to="/business/invites" className="block rounded-lg px-3 py-3 font-semibold text-slate-800 hover:bg-slate-50">
                          Referral Invite Tools
                        </Link>
                      </>
                    )}
                    {hasBusinessAccess && (
                      <Link
                        to="/business?tab=financials#payouts"
                        className="flex items-center gap-2 rounded-lg px-3 py-3 text-slate-700 hover:bg-slate-50"
                      >
                        <DollarSign className="h-4 w-4" />
                        Earnings & payouts
                      </Link>
                    )}
                    {!hasBusinessAccess && (
                      <Link
                        to="/signup"
                        className="block rounded-lg px-3 py-3 text-slate-700 hover:bg-slate-50"
                      >
                        Create your free website
                      </Link>
                    )}
                    <Link
                      to="/profile"
                      className="block rounded-lg px-3 py-3 text-slate-700 hover:bg-slate-50"
                    >
                      Profile & settings
                    </Link>
                    {isAdmin && (
                      <Link
                        to="/admin"
                        className="block rounded-lg px-3 py-3 text-slate-700 hover:bg-slate-50"
                      >
                        Admin
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await signOut();
                        setAccountOpen(false);
                        navigate("/");
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-slate-700 hover:bg-slate-50"
                    >
                      <LogOut className="h-4 w-4" />
                      Sign out
                    </button>
                  </nav>
                )}
              </div>
            ) : (
              <div className="hidden items-center gap-3 sm:flex">
                <Link
                  to="/auth/login"
                  className="text-xs font-semibold text-slate-700 hover:text-slate-900"
                >
                  Sign in
                </Link>
                <Link
                  to="/join"
                  className="text-xs font-semibold text-slate-700 hover:text-slate-900"
                >
                  Sign up
                </Link>
              </div>
            )}
            <button
              type="button"
              aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={mobileOpen}
              aria-controls="beezio-mobile-menu"
              onClick={() => setMobileOpen(!mobileOpen)}
              className="rounded-lg p-2 text-slate-700"
            >
              {mobileOpen ? (
                <X className="h-5 w-5" />
              ) : (
                <Menu className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>
      </header>
      <nav
        aria-label="Shop Beezio"
        className="bz-shopping-nav fixed inset-x-0 top-14 z-[68]"
      >
        <div className="flex h-full items-center gap-3 px-3 lg:hidden">
          {isHomepage
            ? <Link to={directoryPath} className="flex-1 py-3 text-sm font-semibold text-slate-800">Business directory</Link>
            : <MarketplaceSearch className="flex-1" />}
          <Link to="/marketplace#categories" className="shrink-0 py-3 text-xs font-semibold text-slate-800">Categories</Link>
        </div>
        <div className="mx-auto hidden max-w-7xl items-center gap-7 overflow-x-auto px-4 sm:px-6 lg:flex lg:px-8">
          {hasBusinessAccess && (
            <Link to="/business/products/add" className="bz-shopping-link">
              <Plus className="h-5 w-5" aria-hidden="true" />
              Add product
            </Link>
          )}
          {hasBusinessAccess && isBusiness ? (
            <>
              <Link to="/store-builder" className="bz-shopping-link">Customize My Store</Link>
              <Link to="/business?section=seller&tab=products" className="bz-shopping-link">My products</Link>
              <Link to="/business?tab=orders" className="bz-shopping-link">Orders</Link>
              <Link to="/business?tab=financials" className="bz-shopping-link">Earnings</Link>
              <Link to="/marketplace" className="bz-shopping-link">Shop marketplace</Link>
            </>
          ) : (<>
          <Link
            to="/marketplace"
            aria-current={location.pathname === "/marketplace" ? "page" : undefined}
            className="bz-shopping-link"
          >
            <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            All products
          </Link>
          <Link
            to="/marketplace?sort=newest"
            className="bz-shopping-link"
          >
            New arrivals
          </Link>
          <Link
            to="/marketplace#categories"
            className="bz-shopping-link"
          >
            Shop by category
          </Link>
          <Link to="/marketplace?category=digital-products" className="bz-shopping-link">
            Digital downloads
          </Link>
          <Link to={directoryPath} className="bz-shopping-link bz-shopping-link-accent">
            Discover stores
          </Link>
          </>)}
        </div>
      </nav>
      {mobileOpen && (
        <>
          <button
            aria-label="Close navigation backdrop"
            type="button"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 top-[6.375rem] z-[66] bg-black/20"
          />
          <nav
            id="beezio-mobile-menu"
            aria-label="Mobile navigation"
            className="fixed inset-x-0 top-[6.375rem] z-[69] grid max-h-[calc(100dvh-10.375rem)] gap-1 overflow-y-auto border-b border-slate-200 bg-[#f3f0e8] p-4 shadow-lg sm:left-auto sm:right-4 sm:w-96 sm:rounded-b-xl"
          >
            <MarketplaceSearch />
            {hasBusinessAccess && (
              <div className="grid grid-cols-2 gap-2">
                <Link to="/store-builder" className="bz-button bz-button-gold col-span-2"><Store className="h-4 w-4" /> Customize My Store</Link>
                <Link to="/business/promote" className="bz-button bz-button-outline col-span-2">Product Links & QR Codes</Link>
                <Link to="/business/invites" className="bz-button bz-button-outline col-span-2">Referral Invite Tools</Link>
                <Link to="/business/products/add" className="bz-button bz-button-gold"><Plus className="h-4 w-4" /> Add product</Link>
                <Link to="/business?section=seller&tab=products" className="bz-button bz-button-outline">My products</Link>
                <Link to="/business?tab=orders" className="bz-button bz-button-outline">Orders</Link>
                <Link to="/business?tab=financials" className="bz-button bz-button-outline">Earnings & payouts</Link>
              </div>
            )}
            {publicLinks.map((link) => (
              <Link
                key={link.href}
                to={localNavigationPath(link.href)}
                className="rounded-lg px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                {link.label}
              </Link>
            ))}
            <Link to={directoryPath} className="rounded-lg px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Discover stores
            </Link>
            <Link to="/support" className="rounded-lg px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Contact support
            </Link>
            <Link to="/returns" className="rounded-lg px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Returns
            </Link>
            <Link
              to="/how-it-works"
              className="rounded-lg px-4 py-3 text-sm font-semibold text-slate-700"
            >
              How Beezio works
            </Link>
            <InstallBeezio />
            <Link
              to={hasBusinessAccess ? "/business" : "/signup"}
              className="bz-button bz-button-gold mt-2"
            >
              {hasBusinessAccess
                ? "Business Center"
                : "Start your free website"}
            </Link>
            {user ? (
              <Link to="/account" className="bz-button bz-button-outline">
                Shopper Account
              </Link>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link to="/auth/login" className="bz-button bz-button-outline">
                  Sign in
                </Link>
                <Link to="/join" className="bz-button bz-button-outline">
                  Sign up
                </Link>
              </div>
            )}
          </nav>
        </>
      )}
      <nav
        aria-label="Quick navigation"
        className={`fixed inset-x-0 bottom-0 z-[65] grid ${hasBusinessAccess ? 'grid-cols-5' : 'grid-cols-4'} border-t border-slate-200 bg-white px-2 pt-2 pb-[max(.5rem,env(safe-area-inset-bottom))] xl:hidden`}
      >
        {mobileLinks.map(({ label, href, icon: Icon }) => (
          <Link
            key={href}
            to={href}
            aria-current={
              (href === "/business" ? location.pathname === href : location.pathname.startsWith(href)) ? "page" : undefined
            }
            className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[10px] font-semibold ${href === "/business/products/add" ? "bg-[#ffcb05] text-[#101820]" : (href === "/business" ? location.pathname === href : location.pathname.startsWith(href)) ? "bg-[#fff4bb] text-[#101820]" : "text-slate-600"}`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
            {href === "/cart" && count > 0 ? ` (${count})` : ""}
          </Link>
        ))}
      </nav>
    </>
  );
};

export default GlobalHeaderBar;
