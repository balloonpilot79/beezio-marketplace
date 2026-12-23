import { useEffect } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import AuthModal from "../components/AuthModal";
import PublicLayout from "../components/layout/PublicLayout";
import { consumePostAuthPath, setPostAuthPath } from "../utils/storefrontScope";
import { useAuth } from "../contexts/AuthContextMultiRole";
import { hasBusinessAccountAccess } from "../utils/accountRoles";

export default function AuthPage({ mode }: { mode: "login" | "register" }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, loading, profile, userRoles } = useAuth();
  const businessAccount = hasBusinessAccountAccess(userRoles, profile?.primary_role, profile?.role);
  const params = new URLSearchParams(location.search);
  const next = String(params.get("next") || "").trim();
  const affiliateSignIn = next === "/affiliate/dashboard";
  const audience =
    params.get("audience") === "buyer" ||
    /^\/(account|cart|checkout)([/?]|$)/.test(next)
      ? "buyer"
      : "business";
  useEffect(() => {
    consumePostAuthPath();
    if (next) setPostAuthPath(next);
  }, [next]);
  if (mode === "register") return <Navigate to={`/join${location.search}`} replace />;
  // AuthModal owns post-login navigation, including the user's chosen space.
  // Do not race it with an effect when the auth context changes after submit.
  return (
    <PublicLayout className="bz-account-entry">
      <h1 className={affiliateSignIn ? "mx-auto max-w-lg px-4 pt-4 text-xl font-bold text-white" : "sr-only"}>
        {affiliateSignIn ? "Affiliate sign in" : "Sign in to Beezio"}
      </h1>
      <AuthModal
        isOpen
        mode="login"
        audience={audience}
        returnTo={next}
        allowAudienceSwitch={!affiliateSignIn}
        presentation="page"
        onClose={() => navigate("/")}
      />
      {user && !loading && (
        <div className="mx-auto flex max-w-lg flex-wrap justify-center gap-4 pb-5 text-sm">
          {businessAccount && (
            <Link to="/business" className="bz-text-link">
              Open Business Center
            </Link>
          )}
          <Link to="/account" className="bz-text-link">
            My Purchases
          </Link>
        </div>
      )}
    </PublicLayout>
  );
}
