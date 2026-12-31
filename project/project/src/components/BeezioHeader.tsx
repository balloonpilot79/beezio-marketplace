import { paymentsAvailable } from '../utils/freeHostingSignup';
import { useEffect, useRef, useState, type ReactNode } from "react";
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
import { readDirectoryLocation, withDirectoryLocation } from "../utils/directoryLocation";
import { BeezioMark } from "./brand/BeezioBrand";
import MarketplaceSearch from "./MarketplaceSearch";

type HeaderProps = {
  count: number;
  signedIn?: boolean;
  accountName?: string | null;
  hasBusinessAccess?: boolean;
  isAdmin?: boolean;
  signOut?: () => Promise<unknown>;
  notification?: ReactNode;
  install?: ReactNode;
  resolveHref?: (path: string) => string;
  activePath?: string;
};

const publicLinks = [
  { label: "List your business free", href: "/sell" },
  { label: "Earn on Beezio", href: "/earn" },
  { label: "Advertise locally", href: "/pricing" },
  { label: "Directory", href: "/stores" },
  { label: "Direct Deals", href: "/deals" },
  { label: "Shop marketplace", href: "/marketplace" },
];

export default function BeezioHeader({
  count, signedIn, accountName, hasBusinessAccess, isAdmin, signOut,
  notification, install, resolveHref, activePath,
}: HeaderProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const pathname = activePath ?? location.pathname;
  const href = (path: string) => resolveHref?.(path) ?? path;
  const area = readDirectoryLocation(new URLSearchParams(location.search));
  const directoryPath = withDirectoryLocation("/stores", area);
  const businessStartPath = withDirectoryLocation("/join", area);
  const localNavigationPath = (path: string) =>
    path === "/stores" || path === "/deals" ? withDirectoryLocation(path, area) : path;
  const isHomepage = pathname === "/" || pathname === "/home";
  const menuRef = useRef<HTMLDivElement>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const isBusiness = /^\/(business|dashboard|admin)(\/|$)/.test(pathname);
  const mobileLinks = [
    { label: "Shop", href: "/marketplace", icon: ShoppingBag },
    { label: "Earn", href: "/earn", icon: DollarSign },
    ...(hasBusinessAccess ? [
      { label: "Business", href: "/business", icon: LayoutDashboard },
      { label: "My store", href: "/store-builder", icon: Store },
    ] : []),
    { label: "Account", href: signedIn ? "/account" : "/auth/login", icon: User },
    ...(paymentsAvailable ? [{ label: "Cart", href: "/cart", icon: ShoppingCart }] : []),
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
      <header className="bz-header bz-main-street-header fixed inset-x-0 top-0 z-[70] border-b border-[#3a4857] bg-[#102c48] text-white">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link to={href(withDirectoryLocation("/", area))} aria-label="Beezio home">
            <BeezioMark
              subtitle={isBusiness ? "Business Center" : signedIn && /^\/account(?:\/|$)/.test(pathname) ? "Shopper Account" : "Shop Local. Sell Everywhere."}
              inverse
            />
          </Link>
          {!isHomepage && <MarketplaceSearch className="bz-header-search" resolveHref={resolveHref} />}
          <nav
            aria-label="Main navigation"
            className="hidden items-center gap-4 2xl:flex"
          >
            {publicLinks.map((link) => (
              <Link
                key={link.href}
                to={href(localNavigationPath(link.href))}
                aria-current={
                  pathname === link.href ? "page" : undefined
                }
                className={`text-sm hover:text-[#ffd02c] ${pathname === link.href ? "font-semibold text-[#ffd02c]" : "text-white"}`}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            {hasBusinessAccess ? (
              <Link
                to={href("/business/products/add")}
                className="hidden items-center gap-1 rounded-lg bg-[#ffd02c] px-3 py-2 text-xs font-semibold text-[#102c48] sm:inline-flex"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add product
              </Link>
            ) : pathname !== "/" && (
              <Link
                to={href(businessStartPath)}
                className="hidden rounded-lg bg-[#ffd02c] px-3 py-2 text-xs font-semibold text-[#102c48] hover:bg-amber-300 sm:inline-flex"
              >
                Business page or store
              </Link>
            )}
            {notification}
            {paymentsAvailable && <Link
              to={href("/cart")}
              aria-label={`Cart${count ? `, ${count} items` : ""}`}
              className="relative inline-flex items-center gap-1 rounded-lg p-2 text-white hover:bg-white/10"
            >
              <ShoppingCart className="h-5 w-5" aria-hidden="true" />
              {count > 0 && (
                <span className="rounded-full bg-[#ffcb05] px-1.5 text-xs font-semibold text-[#101820]">
                  {count}
                </span>
              )}
            </Link>}
            {signedIn ? (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setAccountOpen(!accountOpen)}
                  aria-label="Account menu"
                  aria-expanded={accountOpen}
                  aria-controls="beezio-account-menu"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#8296aa] p-2 text-white"
                >
                  <User className="h-4 w-4" />
                  <ChevronDown className="h-3 w-3" />
                </button>
                {accountOpen && (
                  <nav
                    id="beezio-account-menu"
                    aria-label="Your account"
                    className="absolute right-0 mt-3 w-64 rounded-xl border border-slate-200 bg-white p-2 text-sm text-slate-900 shadow-lg"
                  >
                    <p className="truncate border-b border-slate-100 px-3 py-3 font-semibold">
                      {accountName || "Your account"}
                    </p>
                    <Link
                      to={href("/account")}
                      className="block rounded-lg px-3 py-3 text-slate-700 hover:bg-slate-50"
                    >
                      Shopper Account
                    </Link>
                    {hasBusinessAccess && (
                      <Link
                        to={href("/business/products/add")}
                        className="flex items-center gap-2 rounded-lg bg-[#fff4bb] px-3 py-3 font-semibold text-slate-900"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Add product
                      </Link>
                    )}
                    {hasBusinessAccess && (
                      <>
                        <Link to={href("/store-builder")} className="flex items-center gap-2 rounded-lg bg-[#101820] px-3 py-3 font-bold text-[#ffcb05]">
                          <Store className="h-4 w-4" /> Customize My Store
                        </Link>
                        <Link to={href("/business")} className="block rounded-lg px-3 py-3 text-slate-700 hover:bg-slate-50">
                          Business Center
                        </Link>
                        <Link to={href("/business/promote")} className="block rounded-lg px-3 py-3 font-semibold text-slate-800 hover:bg-slate-50">
                          Product Links & QR Codes
                        </Link>
                        <Link to={href("/business/invites")} className="block rounded-lg px-3 py-3 font-semibold text-slate-800 hover:bg-slate-50">
                          Referral Invite Tools
                        </Link>
                      </>
                    )}
                    {hasBusinessAccess && (
                      <Link
                        to={href("/business?tab=financials#payouts")}
                        className="flex items-center gap-2 rounded-lg px-3 py-3 text-slate-700 hover:bg-slate-50"
                      >
                        <DollarSign className="h-4 w-4" />
                        Earnings & payouts
                      </Link>
                    )}
                    {!hasBusinessAccess && (
                      <Link
                        to={href(businessStartPath)}
                        className="block rounded-lg px-3 py-3 text-slate-700 hover:bg-slate-50"
                      >
                        Business page or store
                      </Link>
                    )}
                    <Link
                      to={href("/profile")}
                      className="block rounded-lg px-3 py-3 text-slate-700 hover:bg-slate-50"
                    >
                      Profile & settings
                    </Link>
                    {isAdmin && (
                      <Link
                        to={href("/admin")}
                        className="block rounded-lg px-3 py-3 text-slate-700 hover:bg-slate-50"
                      >
                        Admin
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await signOut?.();
                        setAccountOpen(false);
                        navigate(href("/"));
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
                  to={href("/auth/login")}
                  className="text-xs font-semibold text-white hover:text-[#ffd02c]"
                >
                  Sign in
                </Link>
                <Link
                  to={href("/join")}
                  className="text-xs font-semibold text-white hover:text-[#ffd02c]"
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
              className="rounded-lg p-2 text-white hover:bg-white/10"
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
        className="bz-shopping-nav bz-main-street-shopping-nav fixed inset-x-0 top-14 z-[68]"
      >
        <div className="flex h-full items-center gap-3 px-3 lg:hidden">
          {isHomepage
            ? <Link to={href(directoryPath)} className="flex-1 py-3 text-sm font-semibold text-slate-800">Business directory</Link>
            : <MarketplaceSearch className="flex-1" resolveHref={resolveHref} />}
          <Link to={href("/marketplace#categories")} className="shrink-0 py-3 text-xs font-semibold text-slate-800">Categories</Link>
        </div>
        <div className="mx-auto hidden max-w-7xl items-center gap-7 overflow-x-auto px-4 sm:px-6 lg:flex lg:px-8">
          {hasBusinessAccess && (
            <Link to={href("/business/products/add")} className="bz-shopping-link">
              <Plus className="h-5 w-5" aria-hidden="true" />
              Add product
            </Link>
          )}
          {hasBusinessAccess && isBusiness ? (
            <>
              <Link to={href("/store-builder")} className="bz-shopping-link">Customize My Store</Link>
              <Link to={href("/business?section=seller&tab=products")} className="bz-shopping-link">My products</Link>
              <Link to={href("/business?tab=orders")} className="bz-shopping-link">Orders</Link>
              <Link to={href("/business?tab=financials")} className="bz-shopping-link">Earnings</Link>
              <Link to={href("/marketplace")} className="bz-shopping-link">Shop marketplace</Link>
            </>
          ) : (<>
          <Link
            to={href("/marketplace")}
            aria-current={pathname === "/marketplace" ? "page" : undefined}
            className="bz-shopping-link"
          >
            <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            All products
          </Link>
          <Link
            to={href("/marketplace?sort=newest")}
            className="bz-shopping-link"
          >
            New arrivals
          </Link>
          <Link
            to={href("/marketplace#categories")}
            className="bz-shopping-link"
          >
            Shop by category
          </Link>
          <Link to={href(directoryPath)} className="bz-shopping-link bz-shopping-link-accent">
            Discover stores
          </Link>
          </>)}
          <Link to={href("/earn")} className="bz-shopping-link bz-shopping-link-accent"><DollarSign className="h-4 w-4" aria-hidden="true" />Earn on Beezio</Link>
        </div>
      </nav>
      {mobileOpen && (
        <>
          <button
            aria-label="Close navigation backdrop"
            type="button"
            onClick={() => setMobileOpen(false)}
            className="bz-header-menu-layer fixed inset-0 top-[6.375rem] z-[66] bg-black/20"
          />
          <nav
            id="beezio-mobile-menu"
            aria-label="Mobile navigation"
            className="bz-header-menu-layer fixed inset-x-0 top-[6.375rem] z-[69] grid max-h-[calc(100dvh-10.375rem)] gap-1 overflow-y-auto border-b border-slate-200 bg-[#f3f0e8] p-4 shadow-lg sm:left-auto sm:right-4 sm:w-96 sm:rounded-b-xl"
          >
            <MarketplaceSearch resolveHref={resolveHref} />
            {hasBusinessAccess && (
              <div className="grid grid-cols-2 gap-2">
                <Link to={href("/store-builder")} className="bz-button bz-button-gold col-span-2"><Store className="h-4 w-4" /> Customize My Store</Link>
                <Link to={href("/business/promote")} className="bz-button bz-button-outline col-span-2">Product Links & QR Codes</Link>
                <Link to={href("/business/invites")} className="bz-button bz-button-outline col-span-2">Referral Invite Tools</Link>
                <Link to={href("/business/products/add")} className="bz-button bz-button-gold"><Plus className="h-4 w-4" /> Add product</Link>
                <Link to={href("/business?section=seller&tab=products")} className="bz-button bz-button-outline">My products</Link>
                <Link to={href("/business?tab=orders")} className="bz-button bz-button-outline">Orders</Link>
                <Link to={href("/business?tab=financials")} className="bz-button bz-button-outline">Earnings & payouts</Link>
              </div>
            )}
            {publicLinks.map((link) => (
              <Link
                key={link.href}
                to={href(localNavigationPath(link.href))}
                className="rounded-lg px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                {link.label}
              </Link>
            ))}
            <Link to={href(directoryPath)} className="rounded-lg px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Discover stores
            </Link>
            <Link to={href("/support")} className="rounded-lg px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Contact support
            </Link>
            <Link to={href("/returns")} className="rounded-lg px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Returns
            </Link>
            <Link
              to={href("/how-it-works")}
              className="rounded-lg px-4 py-3 text-sm font-semibold text-slate-700"
            >
              How Beezio works
            </Link>
            {install}
            <Link
              to={href(hasBusinessAccess ? "/business" : businessStartPath)}
              className="bz-button bz-button-gold mt-2"
            >
              {hasBusinessAccess
                ? "Business Center"
                : "Business page or store"}
            </Link>
            {signedIn ? (
              <Link to={href("/account")} className="bz-button bz-button-outline">
                Shopper Account
              </Link>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Link to={href("/auth/login")} className="bz-button bz-button-outline">
                  Sign in
                </Link>
                <Link to={href("/join")} className="bz-button bz-button-outline">
                  Sign up
                </Link>
              </div>
            )}
          </nav>
        </>
      )}
      <nav
        aria-label="Quick navigation"
        className={`fixed inset-x-0 bottom-0 z-[65] grid ${hasBusinessAccess ? 'grid-cols-6' : 'grid-cols-4'} border-t border-slate-200 bg-white px-2 pt-2 pb-[max(.5rem,env(safe-area-inset-bottom))] xl:hidden`}
      >
        {mobileLinks.map(({ label, href: path, icon: Icon }) => (
          <Link
            key={path}
            to={href(path)}
            aria-label={path === "/earn" ? "Earn on Beezio" : undefined}
            aria-current={
              (path === "/business" ? pathname === path : pathname.startsWith(path)) ? "page" : undefined
            }
            className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[10px] font-semibold ${path === "/business/products/add" ? "bg-[#ffcb05] text-[#101820]" : (path === "/business" ? pathname === path : pathname.startsWith(path)) ? "bg-[#fff4bb] text-[#101820]" : "text-slate-600"}`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
            {path === "/cart" && count > 0 ? ` (${count})` : ""}
          </Link>
        ))}
      </nav>
    </>
  );
}
