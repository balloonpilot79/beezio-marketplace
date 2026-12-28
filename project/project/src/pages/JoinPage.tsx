import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Globe, MapPin, ShoppingBag, Store } from "lucide-react";
import PublicLayout from "../components/layout/PublicLayout";
import RecruitInviteNotice, { useRecruitInvite } from "../components/RecruitInviteNotice";
import { useAuth } from "../contexts/AuthContextMultiRole";
import { readDirectoryLocation, withDirectoryLocation } from "../utils/directoryLocation";
import { communityPartnerBuyerSignup, communityPartnerTownPath } from "../utils/communityPartner";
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
    description: "Customize a storefront, list your products, and sell locally or ship nationwide.",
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
  const communityPartner = params.get("community") === "1" && Boolean(recruit && ambassador);
  const shopperSignup = communityPartner ? communityPartnerBuyerSignup(area, recruit, ambassador) : withAmbassadorCapture(withRecruitCode("/account/signup", recruit), ambassador);

  return (
    <PublicLayout className="bz-public main-street-public">
      <div className="mx-auto max-w-4xl py-4 sm:py-10">
        <h1 className="text-center text-4xl font-semibold tracking-tight">
          {communityPartner && area?.city ? `Welcome to Main Street ${area.city}, ${area.state}` : "How do you want to start on Beezio?"}
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-center leading-7 text-slate-600">
          Choose your Main Street business or shopper account. Business owners can also shop with the same login.
        </p>
        <RecruitInviteNotice invite={invite} />
        {communityPartner && <section className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-slate-800">
          <h2 className="text-lg font-bold">Shop local or bring your business online.</h2>
          <p className="mt-2">An independent community partner shared this invitation and may earn compensation on eligible referred purchases or sales. Joining is free. Choose an account below to use the invite.</p>
          {area?.city && <Link className="bz-text-link mt-3 inline-block" to={communityPartnerTownPath(area, ambassador)}>Browse {area.city} first</Link>}
        </section>}
        <p className="mt-4 text-center text-sm"><Link to={withAmbassadorCapture(withDirectoryLocation(withRecruitCode("/sell", recruit), area), ambassador) + "#business-types"} className="bz-text-link">Find setup tools by business type and compare pricing</Link></p>
        <div className="mt-10 grid gap-5 sm:grid-cols-2">
          {signupPaths.filter(option => option.intent !== "earn" || (!communityPartner && Boolean(recruit || ambassador))).map(({ intent, title, description, icon: Icon }) => {
            const next = new URLSearchParams({ intent });
            if (recruit?.trim()) next.set("recruit", recruit.trim());
            return (
              <Link
                key={intent}
                to={intent === "buyer"
                  ? (user ? withRecruitCode("/account", recruit) : shopperSignup)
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
            <Link to={user ? "/account" : shopperSignup} className="bz-text-link">
              {user ? "Open your shopper account" : "Create a shopper account"}
            </Link>
          </p>
          {!user && (
            <p>
              Already have an account?{" "}
              <Link to="/auth/login?audience=business&next=%2Fbusiness" className="bz-text-link">Business owner sign in</Link>

              <span aria-hidden="true"> · </span><Link to="/account/login" className="bz-text-link">Shopper sign in</Link>
            </p>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
