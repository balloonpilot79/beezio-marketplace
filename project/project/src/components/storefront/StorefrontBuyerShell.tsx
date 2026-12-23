import React from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { LayoutDashboard, LogOut } from "lucide-react";
import { useAuth } from "../../contexts/AuthContextMultiRole";
import type { StorefrontBranding } from "../../utils/storefrontScope";
import { canAccessCJImport } from "../../utils/cjImportAccess";
import {
  getBusinessAccountRoles,
  getNormalizedAccountRoles,
} from "../../utils/accountRoles";
import { StorefrontSignature } from "../brand/BeezioBrand";
import StorefrontShoppingLinks from "./StorefrontShoppingLinks";

interface StorefrontBuyerShellProps {
  branding: StorefrontBranding;
  children: React.ReactNode;
}

const StorefrontBuyerShell: React.FC<StorefrontBuyerShellProps> = ({
  branding,
  children,
}) => {
  const { user, profile, userRoles, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const genericAuthEntry = branding.kind === "generic" && /^\/account\/(login|signup|register)\/?$/.test(pathname);
  const roles = getNormalizedAccountRoles(
    userRoles,
    profile?.primary_role,
    profile?.role,
  );
  const hasBusinessAccess = Boolean(
    user &&
      (getBusinessAccountRoles(roles).length ||
        roles.includes("admin") ||
        canAccessCJImport(user.email || profile?.email || "")),
  );
  return (
    <div className={genericAuthEntry ? "bz-account-entry min-h-screen text-slate-900" : "min-h-screen bg-[#faf9f5] text-slate-900"}>
      {!genericAuthEntry && <header className={branding.kind === "generic" ? "bz-main-street-shopper-header border-b border-[#3a4857] bg-[#1d2937] text-white" : "border-b border-slate-200 bg-white"}>
        {branding.kind !== "generic" && <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <Link to={branding.homePath} className="flex min-w-0 items-center gap-3 text-slate-900">
            {branding.logoUrl && <img src={branding.logoUrl} alt="" className="h-10 w-10 rounded-lg object-contain" />}
            <span className="min-w-0">
              <span className="block text-[10px] uppercase tracking-widest text-slate-500">Shopper Account</span>
              <span className="block text-lg font-semibold">{branding.name}</span>
            </span>
          </Link>
          <StorefrontShoppingLinks />
        </div>}
        <nav
          aria-label="Shopper navigation"
          className={`mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 text-xs font-semibold ${branding.kind === "generic" ? "py-3" : "pb-4"}`}
        >
          <Link
            to={branding.homePath}
            className="text-slate-600 hover:text-slate-900"
          >
            Back to shop
          </Link>
          {user && (
            <>
              {hasBusinessAccess && (
                <Link
                  to="/business"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#101820] px-3 py-2 text-[#ffcb05] hover:text-white"
                >
                  <LayoutDashboard className="h-4 w-4" />
                  Business Center
                </Link>
              )}
              <Link
                to="/account?tab=orders"
                className="text-slate-600 hover:text-slate-900"
              >
                Your orders
              </Link>
              <Link
                to="/account?tab=support"
                className="text-slate-600 hover:text-slate-900"
              >
                Order support
              </Link>
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  navigate(branding.homePath, { replace: true });
                }}
                className="ml-auto inline-flex items-center gap-2 text-slate-600"
              >
                <LogOut className="h-3 w-3" />
                Sign out
              </button>
            </>
          )}
        </nav>
      </header>}
      <section aria-label="Shopper account" className="mx-auto min-h-[65vh] max-w-6xl px-4 py-8">
        {children}
      </section>
      {!genericAuthEntry && <StorefrontSignature />}
    </div>
  );
};

export default StorefrontBuyerShell;
