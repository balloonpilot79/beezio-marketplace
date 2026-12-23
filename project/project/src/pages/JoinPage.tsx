import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Globe, MapPin, ShoppingBag, Store } from "lucide-react";
import PublicLayout from "../components/layout/PublicLayout";
import RecruitInviteNotice, { useRecruitInvite } from "../components/RecruitInviteNotice";
import { useAuth } from "../contexts/AuthContextMultiRole";
import { readDirectoryLocation, withDirectoryLocation } from "../utils/directoryLocation";
import { withRecruitCode, withAmbassadorCapture } from "../utils/referralSharing";

const signupPaths = [
  {
    intent: "community",
    title: "List my business locally",
    description: "Publish a free directory page with your hours, contact info, specials, and events. Add an online store whenever you’re ready.",
    icon: MapPin,
  },
  {
    intent: "sell",
    title: "Business Owner",
    description: "Customize a storefront, list your products, and sell locally or ship nationwide. Choose which products affiliates can promote.",
    icon: Store,
  },
  {
    intent: "earn",
    title: "Affiliate",
    description: "Pick products from Beezio sellers and earn a commission on qualifying sales you bring in.",
    icon: Globe,
  },
  {
    intent: "buyer",
    title: "Shopper",
    description: "Shop local or nationwide, save products, and manage orders.",
    icon: ShoppingBag,
  },
];

export default function JoinPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const recruit = params.get("recruit") || params.get("influencer") || params.get("ic");
  const invite = useRecruitInvite(recruit);
  const ambassador = params.get("ambassador");
  const area = readDirectoryLocation(params);

  return (
    <PublicLayout className="bz-public main-street-public">
      <div className="mx-auto max-w-4xl py-4 sm:py-10">
        <h1 className="text-center text-4xl font-semibold tracking-tight">
          How do you want to start on Beezio?
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-center leading-7 text-slate-600">
          Choose how you want to use Beezio. You can shop with your account even if you also sell or promote products.
        </p>
        <RecruitInviteNotice invite={invite} />
        <p className="mt-4 text-center text-sm"><Link to={withAmbassadorCapture(withDirectoryLocation(withRecruitCode("/sell", recruit), area), ambassador) + "#business-types"} className="bz-text-link">Find setup tools by business type and compare pricing</Link></p>
        <div className="mt-10 grid gap-5 sm:grid-cols-2">
          {signupPaths.map(({ intent, title, description, icon: Icon }) => {
            const next = new URLSearchParams({ intent });
            if (recruit?.trim()) next.set("recruit", recruit.trim());
            return (
              <Link
                key={intent}
                to={intent === "buyer"
                  ? (user ? withRecruitCode("/account", recruit) : withAmbassadorCapture(withRecruitCode("/account/signup", recruit), ambassador))
                  : withAmbassadorCapture(withDirectoryLocation(`/signup?${next}`, area), ambassador)}
                aria-labelledby={`signup-${intent}-title`}
                aria-describedby={`signup-${intent}-description`}
                className="bz-panel flex flex-col p-7 transition-shadow hover:shadow-lg"
              >
                <Icon className="h-7 w-7" aria-hidden="true" />
                <h2 id={`signup-${intent}-title`} className="mt-5 text-2xl font-semibold">{title}</h2>
                <p id={`signup-${intent}-description`} className="mt-3 flex-1 text-sm leading-6 text-slate-600">{description}</p>
                <ArrowRight className="mt-5 h-5 w-5" aria-hidden="true" />
              </Link>
            );
          })}
        </div>
        <div className="mt-8 space-y-3 text-center text-sm text-slate-600">
          <p>
            Just shopping?{" "}
            <Link to={user ? "/account" : withAmbassadorCapture(withRecruitCode("/account/signup", recruit), ambassador)} className="bz-text-link">
              {user ? "Open your shopper account" : "Create a shopper account"}
            </Link>
          </p>
          {!user && (
            <p>
              Already have an account?{" "}
              <Link to="/auth/login?audience=business&next=%2Fbusiness" className="bz-text-link">Business owner sign in</Link>
              <span aria-hidden="true"> · </span><Link to="/affiliate/sign-in" className="bz-text-link">Affiliate sign in</Link>
              <span aria-hidden="true"> · </span><Link to="/account/login" className="bz-text-link">Shopper sign in</Link>
            </p>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
