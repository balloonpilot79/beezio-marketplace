import { paymentsAvailable } from '../utils/freeHostingSignup';
import { classifiedListingContinuation } from '../utils/classifiedContinuation';
import { businessSetupContinuation } from '../utils/businessSetup';
import {SIGNUP_DRAFT_KEY,safeSignupDraft} from '../utils/signupDraft';
import {trackVisitorAction} from '../lib/visitorConversionAnalytics';
import { directoryClaimRequest } from '../utils/directoryClaimsClient';
import { businessOnboardingReturn } from '../utils/businessBillingClient';
import { AFFILIATE_WORKSPACE } from "../utils/businessNavigation";
import { advertisingInquiryContinuation, directoryClaimContinuationPath, publicSharePath, rememberSignupShareReturn } from '../utils/shareAndEarnLinks';
import { setPostAuthPath } from '../utils/storefrontScope';
import JoinPage from "./JoinPage";
import { readDirectoryLocation, withDirectoryLocation, type DirectoryLocation } from "../utils/directoryLocation";
import SignupAddressFields from "../components/SignupAddressFields";
import React, { useState, useRef, useEffect, useCallback } from "react";
import { useNavigate, useSearchParams, Link, Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContextMultiRole";
import { supabase } from "../lib/supabase";
import { Check, X } from "lucide-react";
import { deriveStoreSlug, isValidStoreSlug } from "../utils/storeSlug";
import { buildDeterministicReferralCode } from "../utils/referralCode";
import { assignInfluencerReferral } from "../utils/influencerReferrals";
import { validatePasswordPolicy } from "../utils/passwordPolicy";
import RecruitInviteNotice, { requireRecruitInviter, useRecruitInvite } from "../components/RecruitInviteNotice";
import { withRecruitCode } from "../utils/referralSharing";
import {
  clearPendingRecruitAttributionForUser,
  queuePendingRecruitAttribution,
} from "../utils/recruitAttribution";
import {
  getNormalizedAccountRoles,
  isBuyerOnlyAccount,
} from "../utils/accountRoles";



type SignupIntent = "sell" | "earn" | "ambassador" | "local" | "community";

const legacySignupIntents = new Map<string, SignupIntent>([
  ["seller", "sell"],
  ["affiliate", "earn"],
  ["influencer", "ambassador"],
]);

function BusinessSignupForm({ intent, recruit, area, claimPath, shareReturn }: { intent: SignupIntent; recruit: string; area: DirectoryLocation | null; claimPath: string | null; shareReturn: string | null }) {
  const [formData, setFormData] = useState({
    email: "",
    password: "",
    fullName: "",
    storeName: "",
    phone: "",
    streetAddress: "",
    city: area?.city || "",
    state: area?.state || "",
    zipCode: area?.zip || "",
  });
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedIndependentContractor, setAcceptedIndependentContractor] =
    useState(false);
  const [acceptedTaxDelivery, setAcceptedTaxDelivery] = useState(false);
  const [loading, setLoading] = useState(false);
  const [skipPayoutSetup, setSkipPayoutSetup] = useState(true);
  const [paypalEmail, setPaypalEmail] = useState("");
  const [paypalConfirmed, setPaypalConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState("");
  const [storeSlugStatus, setStoreSlugStatus] = useState<
    "idle" | "checking" | "available" | "taken" | "invalid" | "error"
  >("idle");
  const [storeSlugMessage, setStoreSlugMessage] = useState("");
  const [storeSlugValue, setStoreSlugValue] = useState("");
  const {
    signUp,
    signIn,
    signOut,
    resendVerificationEmail,
    user,
    profile,
    userRoles,
    currentRole,
    loading: authLoading,
  } = useAuth();
  const navigate = useNavigate();
  const startedSignup=useRef(false);

  // Password strength calculation
  const getPasswordStrength = (password: string) => {
    if (!password) return { strength: 0, label: "", color: "" };

    let strength = 0;
    if (password.length >= 8) strength++;
    if (password.length >= 12) strength++;
    if (/[a-z]/.test(password) && /[A-Z]/.test(password)) strength++;
    if (/\d/.test(password)) strength++;
    if (/[^a-zA-Z\d]/.test(password)) strength++;

    if (strength <= 2) return { strength, label: "Weak", color: "bg-red-500" };
    if (strength <= 3)
      return { strength, label: "Fair", color: "bg-yellow-500" };
    if (strength <= 4) return { strength, label: "Good", color: "bg-blue-500" };
    return { strength, label: "Strong", color: "bg-green-500" };
  };

  const passwordStrength = getPasswordStrength(formData.password);

  const isLocalSignup = intent === "local";
  const isCommunitySignup = intent === "community";
  const verifiedClaimReturn = directoryClaimContinuationPath(claimPath);
  const [claimListing, setClaimListing] = useState<{ name: string; city: string; state: string } | null>(null);
  useEffect(() => {
    if (!verifiedClaimReturn?.startsWith('/business/claim?')) return;
    const request = new AbortController();
    const params = new URL(verifiedClaimReturn, window.location.origin).searchParams;
    directoryClaimRequest<{ listing: NonNullable<typeof claimListing> }>('listing', { params, signal: request.signal })
      .then(({ listing }) => { if (!request.signal.aborted && listing?.name) setClaimListing(listing); })
      .catch(() => { /* The validated return remains available; do not guess the name. */ });
    return () => request.abort();
  }, [verifiedClaimReturn]);
  const communityPath = claimPath || withDirectoryLocation("/business/community", area);
  const communityLoginPath = "/auth/login?" + new URLSearchParams({ audience: "business", next: communityPath });
  const businessLoginPath = shareReturn ? "/auth/login?" + new URLSearchParams({ audience: "business", next: shareReturn })
    : isCommunitySignup ? communityLoginPath : isLocalSignup ? "/auth/login?audience=business&next=%2Fsell-local" : intent === "earn" ? "/affiliate/sign-in" : "/auth/login?audience=business&next=%2Fbusiness";
  const isInfluencerSignup = intent === "ambassador";
  const isAffiliateSignup = intent === "earn";
  const urlInfluencer = recruit.trim();
  const invite = useRecruitInvite(urlInfluencer);

  const isIgnorableLookupError = (err: any) => {
    if (!err) return true;
    const code = String(err?.code || "")
      .trim()
      .toUpperCase();
    if (code === "PGRST116") return true; // no rows
    const message = String(err?.message || "").toLowerCase();
    return (
      message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find the")
    );
  };

  const resolveStoreName = useCallback(() => {
    const trimmed = String(formData.storeName || "").trim();
    if (trimmed) return trimmed;
    const emailBase =
      String(formData.email || "")
        .trim()
        .split("@")[0] || "";
    return emailBase;
  }, [formData.email, formData.storeName]);

  const checkSlugAvailability = useCallback(async (slug: string) => {
    if (!slug) return false;
    const [
      { data: sellerMatch, error: sellerCheckError },
      { data: affiliateMatch, error: affiliateCheckError },
      { data: profileMatch, error: profileCheckError },
    ] = await Promise.all([
      supabase
        .from("store_settings")
        .select("seller_id")
        .eq("subdomain", slug)
        .maybeSingle(),
      supabase
        .from("affiliate_store_settings")
        .select("affiliate_id")
        .eq("subdomain", slug)
        .maybeSingle(),
      supabase
        .from('profile_directory')
        .select("id")
        .eq("subdomain", slug)
        .maybeSingle(),
    ]);

    if (!isIgnorableLookupError(sellerCheckError)) throw sellerCheckError;
    if (!isIgnorableLookupError(affiliateCheckError)) throw affiliateCheckError;
    if (!isIgnorableLookupError(profileCheckError)) throw profileCheckError;

    if (sellerMatch?.seller_id) return false;
    if (affiliateMatch?.affiliate_id) return false;
    if (profileMatch?.id) return false;
    return true;
  }, []);

  const checkStoreAvailability = useCallback(async (name: string, slug: string) => {
    const { data, error } = await supabase.rpc("is_store_name_available", {
      display_name: name,
    });
    if (error) throw error;
    if (!data) return "That store name is already taken. Choose a different name.";
    if (!(await checkSlugAvailability(slug))) {
      return "That store URL is already taken. Choose a different name.";
    }
    return "";
  }, [checkSlugAvailability]);

  // Restore draft (so refresh doesn’t wipe signup progress)
  useEffect(() => {
    if (user) return;
    try {
      const raw = localStorage.getItem(SIGNUP_DRAFT_KEY);
      if (!raw) return;
      const parsed = safeSignupDraft(JSON.parse(raw));
      if (parsed?.formData) {
        setFormData((prev) => ({ ...prev, ...parsed.formData }));
      }
      if (typeof parsed?.acceptedTerms === "boolean") {
        setAcceptedTerms(parsed.acceptedTerms);
      }
      if (typeof parsed?.acceptedIndependentContractor === "boolean") {
        setAcceptedIndependentContractor(parsed.acceptedIndependentContractor);
      }
      if (typeof parsed?.acceptedTaxDelivery === "boolean") {
        setAcceptedTaxDelivery(parsed.acceptedTaxDelivery);
      }
    } catch {
      // ignore
    }
  }, [user]);

  // Persist draft while editing (avoid losing progress on refresh)
  useEffect(() => {
    if (user) return;
    try {
      localStorage.setItem(
        SIGNUP_DRAFT_KEY,
        JSON.stringify({
          formData: {
            email: formData.email,
            fullName: formData.fullName,
            storeName: formData.storeName,
            phone: formData.phone,
          },
          acceptedTerms,
          acceptedIndependentContractor,
          acceptedTaxDelivery,
        }),
      );
    } catch {
      // ignore
    }
  }, [acceptedTerms, formData, user]);

  useEffect(() => {
    if (isLocalSignup) return;
    const candidate = resolveStoreName();
    if (!candidate) {
      setStoreSlugStatus("idle");
      setStoreSlugMessage("");
      setStoreSlugValue("");
      return;
    }

    const slug = deriveStoreSlug(candidate);
    setStoreSlugValue(slug);

    if (!isValidStoreSlug(slug)) {
      setStoreSlugStatus("invalid");
      setStoreSlugMessage(
        "Store URL must be 3-32 characters, letters/numbers/hyphens only, and not reserved.",
      );
      return;
    }

    let alive = true;
    setStoreSlugStatus("checking");
    setStoreSlugMessage("Checking store name and URL availability...");

    const timer = window.setTimeout(async () => {
      try {
        const conflict = await checkStoreAvailability(candidate, slug);
        if (!alive) return;
        setStoreSlugStatus(conflict ? "taken" : "available");
        setStoreSlugMessage(conflict);
      } catch {
        if (!alive) return;
        setStoreSlugStatus("error");
        setStoreSlugMessage("Unable to check the store name and URL right now.");
      }
    }, 400);

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [
    checkStoreAvailability,
    isLocalSignup,
    formData.email,
    formData.storeName,
    resolveStoreName,
  ]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
  ) => {
    if(!startedSignup.current){startedSignup.current=true;trackVisitorAction('business_signup_start',{action_kind:intent==='community'?'business_list':intent==='earn'||intent==='ambassador'?'earn':'sell'});}
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);
    setPendingVerificationEmail("");

    // Validation
    if (!formData.email || !formData.email.includes("@")) {
      setError("Please enter a valid email address");
      setLoading(false);
      return;
    }

    if (!acceptedTerms) {
      setError("You must accept the Terms of Service and Privacy Policy");
      setLoading(false);
      return;
    }

    if (!isCommunitySignup && !acceptedIndependentContractor) {
      setError(
        "You must acknowledge that Beezio business users are independent contractors, not employees.",
      );
      setLoading(false);
      return;
    }

    if (!String(formData.fullName || "").trim()) {
      setError("Full name is required.");
      setLoading(false);
      return;
    }

    const passwordError = validatePasswordPolicy(formData.password);
    if (passwordError) {
      setError(passwordError);
      setLoading(false);
      return;
    }

    const resolvedStoreName = isLocalSignup ? "" : resolveStoreName();
    const storeSlug = deriveStoreSlug(resolvedStoreName);

    if (!isLocalSignup && resolvedStoreName.trim().length < 2) {
      setError(
        "Please choose a business or store name (at least 2 characters).",
      );
      setLoading(false);
      return;
    }

    if (paymentsAvailable && !isCommunitySignup && !skipPayoutSetup) {
      const trimmed = paypalEmail.trim();
      if (!trimmed || !trimmed.includes("@")) {
        setError(
          "Please enter the PayPal email you want to receive payouts to (or skip payout setup for now).",
        );
        setLoading(false);
        return;
      }
      if (!paypalConfirmed) {
        setError(
          "Please confirm your PayPal payout email to continue (or skip payout setup for now).",
        );
        setLoading(false);
        return;
      }
    }

    try {
      if (!isLocalSignup) {
        if (!isValidStoreSlug(storeSlug)) {
          setError("Your store URL is not valid. Please choose a different business name.");
          return;
        }
        const conflict = await checkStoreAvailability(resolvedStoreName, storeSlug);
        if (conflict) {
          setError(conflict);
          return;
        }
      }

      if (claimPath) setPostAuthPath(claimPath);
      const referrerProfileId = await requireRecruitInviter(invite);
      const result = await signUp(formData.email, formData.password, {
        ...formData,
        role: "seller",
        bundleBusinessRoles: true,
        storeName: resolvedStoreName,
        storeSlug,
        localSeller: isLocalSignup,
        communityBusiness: isCommunitySignup,
        directoryClaimReturn: verifiedClaimReturn,
        paypalEmail: !paymentsAvailable || isCommunitySignup ? "" : paypalEmail.trim(),
        paypalConfirmed: paymentsAvailable && !isCommunitySignup && paypalConfirmed,
        referrerProfileId,
        independentContractorAcknowledged: acceptedIndependentContractor,
        taxDeliveryAcknowledged: acceptedTaxDelivery,
      });
      if (result.user) {
        if (!result.session) {
          // A successful signup with no session means Supabase has queued its
          // confirmation email through the configured SMTP provider.
          const verifyParams = new URLSearchParams({
            flow: "signup",
            email_sent: "1",
          });
          const authReturn = verifiedClaimReturn || shareReturn || (isAffiliateSignup ? AFFILIATE_WORKSPACE : businessOnboardingReturn(claimPath || ""));
          if (authReturn) {
            rememberSignupShareReturn(result.user.id, authReturn);
            verifyParams.set("share_next", authReturn);
          }
          navigate(`/auth/verify?${verifyParams.toString()}`, {
            replace: true,
          });
          setLoading(false);
          return;
        }

        const getNewProfileId = async (
          userId: string,
        ): Promise<string | null> => {
          // Profile row is sometimes created asynchronously; retry briefly.
          for (let attempt = 0; attempt < 5; attempt++) {
            try {
              const { data } = await supabase
                .from('profile_directory')
                .select("id")
                .eq("user_id", userId)
                .maybeSingle();

              if (data?.id) return data.id as string;
            } catch {
              // ignore and retry
            }
            await new Promise((resolve) => setTimeout(resolve, 250));
          }
          return null;
        };

        const newProfileId = await getNewProfileId(result.user.id);

        // Ensure every account has a permanent referral_code.
        // Deterministic: derived from profile id so it never changes.
        if (newProfileId) {
          try {
            const deterministicReferralCode = buildDeterministicReferralCode(
              String(newProfileId),
            );
            await supabase
              .from("profiles")
              .update({ referral_code: deterministicReferralCode })
              .eq("id", newProfileId)
              .is("referral_code", null);
          } catch {
            // non-blocking
          }
        }

        if (referrerProfileId && referrerProfileId !== newProfileId) {
          queuePendingRecruitAttribution(
            result.user.id,
            referrerProfileId,
            "seller",
          );
          queuePendingRecruitAttribution(
            result.user.id,
            referrerProfileId,
            "affiliate",
          );

          if (newProfileId) {
            try {
              await Promise.all([
                assignInfluencerReferral({
                  recruitedProfileId: newProfileId,
                  recruitedRole: "seller",
                  influencerProfileId: referrerProfileId,
                }),
                assignInfluencerReferral({
                  recruitedProfileId: newProfileId,
                  recruitedRole: "affiliate",
                  influencerProfileId: referrerProfileId,
                }),
              ]);
              clearPendingRecruitAttributionForUser(result.user.id);
            } catch {
              // non-blocking: applied on first successful sign-in if needed
            }
          }
        }

        setSuccess("Account created successfully! Signing you in...");

        // Wait a moment for profile to be fully set in context
        await new Promise((resolve) => setTimeout(resolve, 1000));

        try {
          const signInResult = await signIn(formData.email, formData.password);
          if (signInResult.user) {
            // Wait for profile to load
            await new Promise((resolve) => setTimeout(resolve, 500));

            console.log("✅ Sign up complete! Navigating to dashboard...");
            if (shareReturn) {
              navigate(shareReturn);
            } else if (isAffiliateSignup) {
              navigate(AFFILIATE_WORKSPACE);
            } else if (isLocalSignup) {
              navigate("/sell-local");
            } else if (isCommunitySignup) {
              navigate(communityPath);
            } else if (paymentsAvailable && skipPayoutSetup) {
              navigate("/onboarding");
            } else {
              navigate("/business");
            }

            try {
              localStorage.removeItem(SIGNUP_DRAFT_KEY);
            } catch {
              // ignore
            }
          } else {
            setError(
              "Sign in failed after registration. Please try logging in manually.",
            );
          }
        } catch (signInError: any) {
          setError(
            signInError.message ||
              "Sign in failed after registration. Please try logging in manually.",
          );
        }
      }
    } catch (err: any) {
      const message = String(err?.message || "");
      if (
        message.toLowerCase().includes("already") ||
        message.toLowerCase().includes("exists")
      ) {
        setError(
          "That email address already has an account. Use a different email or sign in.",
        );
      } else {
        setError(message || "An error occurred during registration");
      }
    } finally {
      setLoading(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="text-gray-700">Loading…</div>
      </div>
    );
  }

  // If this browser already has a Supabase session, refreshing the signup page can feel like “it logged me in by itself”.
  // Make this explicit and force an intentional sign-out before creating a new test account.
  if (user) {
    const email = user.email || (profile as any)?.email || "your account";
    const effectiveRole = String(
      (profile as any)?.primary_role || (profile as any)?.role || "buyer",
    );
    const shouldOnboard = paymentsAvailable && effectiveRole !== "buyer";
    const normalizedRoles = getNormalizedAccountRoles(
      userRoles,
      (profile as any)?.primary_role,
      (profile as any)?.role,
      currentRole,
    );
    const buyerOnlyAccount = isBuyerOnlyAccount(normalizedRoles);

    return (
      <div className="min-h-screen bg-gray-50">
        <div className="max-w-xl mx-auto px-4 py-12">
          <h1 className="text-3xl font-bold text-gray-900 mb-3">
            You’re already signed in
          </h1>
          <p className="text-gray-700 mb-6">
            {buyerOnlyAccount ? (
              <>
                Signed in as <span className="font-semibold">{email}</span>.
                This login is currently set up for customer purchases.
              </>
            ) : (
              <>
                Signed in as <span className="font-semibold">{email}</span>.
                This Beezio account can use seller, affiliate, and referral
                tools together. You can also shop with this login.
              </>
            )}
          </p>

          {buyerOnlyAccount && (
            <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Buyer and business accounts have separate registrations. Sign out
              to register a business account with a different email address.
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {buyerOnlyAccount ? (
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => navigate("/account")}
                className="inline-flex items-center justify-center px-5 py-3 rounded-lg border border-gray-300 bg-white text-gray-900 font-semibold hover:bg-gray-50 transition-colors"
              >
                Customer dashboard
              </button>
              <button
                onClick={async () => {
                  await signOut();
                  const listingReturn = classifiedListingContinuation(shareReturn);
                  const signupPath = listingReturn ? "/signup?" + new URLSearchParams({ intent: "sell", next: listingReturn }) : "/signup";
                  navigate(withRecruitCode(signupPath, urlInfluencer), { replace: true });
                }}
                className="inline-flex items-center justify-center px-5 py-3 rounded-lg bg-amber-500 text-black font-semibold hover:bg-amber-600 disabled:opacity-60 transition-colors"
              >
                Sign out and register a business
              </button>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={() =>
                  navigate(shareReturn || (isAffiliateSignup ? AFFILIATE_WORKSPACE : isCommunitySignup ? communityPath : shouldOnboard ? "/onboarding" : "/business"))
                }
                className="inline-flex items-center justify-center px-5 py-3 rounded-lg bg-amber-500 text-black font-semibold hover:bg-amber-600 transition-colors"
              >
                {shareReturn ? (businessSetupContinuation(shareReturn) ? "Set up your business" : "Return to the page") : isCommunitySignup ? "Set up your business page" : shouldOnboard ? "Continue onboarding" : "Go to dashboard"}
              </button>
              {shouldOnboard ? (
                <button
                  onClick={() => navigate("/business?tab=store-customization")}
                  className="inline-flex items-center justify-center px-5 py-3 rounded-lg border border-amber-300 text-amber-700 font-semibold hover:bg-amber-50 transition-colors"
                >
                  Go to store setup
                </button>
              ) : null}
              <button
                onClick={async () => {
                  await signOut();
                  try {
                    localStorage.removeItem(SIGNUP_DRAFT_KEY);
                  } catch {
                    // ignore
                  }
                  navigate(withRecruitCode("/signup", urlInfluencer), { replace: true });
                }}
                className="inline-flex items-center justify-center px-5 py-3 rounded-lg border border-gray-300 bg-white text-gray-900 font-semibold hover:bg-gray-50 transition-colors"
              >
                Sign out & create a new account
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const storeSlugBlockingState =
    !storeSlugValue ||
    storeSlugStatus === "checking" ||
    storeSlugStatus === "taken" ||
    storeSlugStatus === "invalid" ||
    storeSlugStatus === "error";

  const storeNameInputClass =
    storeSlugStatus === "taken" ||
    storeSlugStatus === "invalid" ||
    storeSlugStatus === "error"
      ? "border-red-300 focus:ring-red-500"
      : storeSlugStatus === "available"
        ? "border-green-300 focus:ring-green-500"
        : "border-gray-300 focus:ring-amber-500";

  const availabilityPanelClass =
    storeSlugStatus === "available"
      ? "border-green-200 bg-green-50 text-green-800"
      : storeSlugStatus === "checking"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : storeSlugStatus === "taken" ||
            storeSlugStatus === "invalid" ||
            storeSlugStatus === "error"
          ? "border-red-200 bg-red-50 text-red-800"
          : "border-gray-200 bg-gray-50 text-gray-700";

  return (
    <div className="bz-public bz-account-entry min-h-screen flex items-center justify-center py-6 px-4 sm:py-12 relative">
      <Link
        to="/"
        className="absolute top-4 right-4 inline-flex items-center justify-center w-10 h-10 rounded-full border border-gray-200 text-gray-500 hover:text-gray-900 hover:border-amber-500 bg-white shadow-sm"
        aria-label="Close and go home"
      >
        <span className="text-xl leading-none">×</span>
      </Link>
      <div className="bg-white rounded-2xl border border-slate-200 border-t-4 border-t-[#ffd02c] w-full max-w-2xl p-4 sm:p-6 md:p-8">
        <p className="bz-eyebrow mb-3 text-center">
          {isCommunitySignup ? "Beezio business directory" : isLocalSignup ? "Beezio local seller signup" : isInfluencerSignup ? "Beezio referral program signup" : isAffiliateSignup ? "Beezio affiliate signup" : "Beezio seller signup"}
        </p>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-gray-900 mb-2 text-center">
          {isCommunitySignup ? "Put your business on Beezio." : isLocalSignup ? "Start selling locally." : isInfluencerSignup ? "Your referral link starts here." : isAffiliateSignup ? "Your free affiliate store starts here." : "Open your free store."}
        </h1>
        <p className="mb-4 text-center text-sm text-gray-600">
          {isCommunitySignup
            ? "Create a free business page where locals can find your hours, updates, and events. People can follow your business and share your page."
            : isLocalSignup
            ? "List your own items for local pickup. You can set up a store later."
            : isInfluencerSignup
            ? "Create your free account, open Referral Tools in your Business Center, and share your personal referral link with sellers and affiliates. Earn when they make qualifying product sales. No products or store required to start. Your account also includes seller and affiliate tools."
            : isAffiliateSignup
              ? "Choose products already on Beezio, add them to your free store, and earn on qualifying sales. Sellers fulfill the orders. You can also list your own products anytime."
              : "List your products, customize your storefront, and sell locally or nationwide. You can also publish a free local directory page with this account."}
        </p>
        {verifiedClaimReturn && <p className="mb-4 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm" role="status">
          {claimListing ? <>Continue your free claim for <strong>{claimListing.name}</strong> · {[claimListing.city, claimListing.state].filter(Boolean).join(', ')}.</> : 'Your free business claim will continue after you verify your email.'}
        </p>}
        <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-center text-sm text-amber-950">
          {isCommunitySignup ? "Your free directory page works on its own. You can add an online store later with the same account." : "Free to join. No credit card needed. Contact details and payout setup can wait."}
        </p>
        <p className="mb-6 text-center text-xs text-slate-500">
          Just shopping?{" "}
          <Link
            to={withRecruitCode("/account/signup", urlInfluencer)}
            className="font-semibold text-slate-700 underline underline-offset-4"
          >
            Create a shopper account
          </Link>{" "}
          instead. Already registered?{" "}
          <Link
            to={businessLoginPath}
            className="font-semibold text-slate-700 underline underline-offset-4"
          >
            Sign in
          </Link>
          .
        </p>

        {error && (
          <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4">
            {error}
          </div>
        )}
        {success && (
          <div className="bg-green-100 border border-green-400 text-green-700 px-4 py-3 rounded mb-4">
            {success}
          </div>
        )}
        {pendingVerificationEmail && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p>
              Email verification is required before this account can sign in.
            </p>
            <button
              type="button"
              onClick={async () => {
                setLoading(true);
                setError(null);
                setSuccess(null);
                try {
                  await resendVerificationEmail(pendingVerificationEmail);
                  setSuccess(
                    `Verification email sent again to ${pendingVerificationEmail}.`,
                  );
                } catch (err: any) {
                  setError(
                    err?.message || "Failed to resend verification email.",
                  );
                } finally {
                  setLoading(false);
                }
              }}
              className="mt-2 font-medium text-amber-700 underline hover:text-amber-800"
            >
              Resend verification email
            </button>
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Email
            </label>
            <input
              type="email"
              name="email"
              aria-label="Email"
              autoComplete="email"
              value={formData.email}
              onChange={handleChange}
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Password
            </label>
            <input
              type="password"
              name="password"
              aria-label="Password"
              autoComplete="new-password"
              value={formData.password}
              onChange={handleChange}
              required
              minLength={8}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            {formData.password && (
              <div className="mt-2">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-gray-600">Password Strength:</span>
                  <span
                    className={`font-medium ${passwordStrength.strength >= 4 ? "text-green-600" : passwordStrength.strength >= 3 ? "text-blue-600" : passwordStrength.strength >= 2 ? "text-yellow-600" : "text-red-600"}`}
                  >
                    {passwordStrength.label}
                  </span>
                </div>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((level) => (
                    <div
                      key={level}
                      className={`h-1 flex-1 rounded ${level <= passwordStrength.strength ? passwordStrength.color : "bg-gray-200"}`}
                    />
                  ))}
                </div>
                <div className="mt-2 space-y-1">
                  <div
                    className={`text-xs flex items-center gap-1 ${formData.password.length >= 8 ? "text-green-600" : "text-gray-400"}`}
                  >
                    {formData.password.length >= 8 ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <X className="w-3 h-3" />
                    )}
                    <span>At least 8 characters</span>
                  </div>
                  <div
                    className={`text-xs flex items-center gap-1 ${/[a-z]/.test(formData.password) && /[A-Z]/.test(formData.password) ? "text-green-600" : "text-gray-400"}`}
                  >
                    {/[a-z]/.test(formData.password) &&
                    /[A-Z]/.test(formData.password) ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <X className="w-3 h-3" />
                    )}
                    <span>Uppercase & lowercase letters</span>
                  </div>
                  <div
                    className={`text-xs flex items-center gap-1 ${/\d/.test(formData.password) ? "text-green-600" : "text-gray-400"}`}
                  >
                    {/\d/.test(formData.password) ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <X className="w-3 h-3" />
                    )}
                    <span>At least one number</span>
                  </div>
                  <div
                    className={`text-xs flex items-center gap-1 ${/[^a-zA-Z\d]/.test(formData.password) ? "text-green-600" : "text-gray-400"}`}
                  >
                    {/[^a-zA-Z\d]/.test(formData.password) ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <X className="w-3 h-3" />
                    )}
                    <span>At least one symbol</span>
                  </div>
                </div>
              </div>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Full Name
            </label>
            <input
              type="text"
              name="fullName"
              aria-label="Full Name"
              autoComplete="name"
              value={formData.fullName}
              onChange={handleChange}
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          {!isLocalSignup && <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              {isInfluencerSignup ? "Creator or business name (optional)" : "Business or store name (optional)"}
            </label>
            <input
              type="text"
              name="storeName"
              aria-label={isInfluencerSignup ? "Creator or business name (optional)" : "Business or store name (optional)"}
              autoComplete="organization"
              value={formData.storeName}
              onChange={handleChange}
              className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${storeNameInputClass}`}
              placeholder={isInfluencerSignup ? "e.g., your creator name" : "e.g., Jason's Shop"}
            />
            {isInfluencerSignup && <p className="mt-1 text-xs text-gray-500">You can leave this blank and set up a store later.</p>}
            {!isInfluencerSignup && !formData.storeName.trim() && formData.email && (
              <p className="text-xs text-gray-500 mt-1">
                Defaulting to your username: {formData.email.split("@")[0]}
              </p>
            )}
            {storeSlugValue && (!isInfluencerSignup || formData.storeName.trim()) && (
              <div
                className={`mt-2 rounded-lg border px-3 py-2 ${availabilityPanelClass}`}
              >
                <p className="text-xs">
                  Store URL:{" "}
                  <span className="font-semibold">/store/{storeSlugValue}</span>
                </p>
                <p className="mt-1 text-sm font-semibold">
                  {storeSlugStatus === "available"
                    ? "Available"
                    : storeSlugStatus === "taken"
                      ? "Not available"
                      : storeSlugStatus === "checking"
                        ? "Checking availability..."
                        : storeSlugStatus === "invalid"
                          ? "Invalid store name"
                          : "Availability unavailable"}
                </p>
                <p className="mt-1 text-xs">
                  {storeSlugStatus === "available"
                    ? "This store name can be used."
                    : storeSlugMessage || "Enter a different store name and try again."}
                </p>
              </div>
            )}
          </div>}

          <RecruitInviteNotice invite={invite} />
          <SignupAddressFields address={formData} onChange={handleChange} />
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Phone (optional)
            </label>
            <input
              type="tel"
              name="phone"
              aria-label="Phone"
              autoComplete="tel"
              value={formData.phone}
              onChange={handleChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
          {paymentsAvailable && !isCommunitySignup && <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center font-semibold">
                $
              </div>
              <div className="space-y-1">
                <h3 className="text-base sm:text-lg font-semibold text-gray-900">
                  Payout setup
                </h3>
                <p className="text-sm text-gray-700">
                  Add the PayPal email where you want payouts sent. You can skip
                  this for now, but payouts will be delayed until it’s
                  completed.
                </p>

                {!skipPayoutSetup && (
                  <div className="mt-3 space-y-2">
                    <label
                      htmlFor="paypal-payout-email"
                      className="block text-sm font-medium text-gray-700"
                    >
                      PayPal payout email
                    </label>
                    <input
                      id="paypal-payout-email"
                      type="email"
                      autoComplete="email"
                      value={paypalEmail}
                      onChange={(e) => setPaypalEmail(e.target.value)}
                      placeholder="you@paypal-email.com"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <label className="flex items-start gap-2 text-xs text-gray-600">
                      <input
                        type="checkbox"
                        checked={paypalConfirmed}
                        onChange={(e) => setPaypalConfirmed(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-gray-300 text-amber-600 focus:ring-amber-500"
                      />
                      <span>
                        I confirm this is my PayPal email for receiving payouts.
                      </span>
                    </label>
                  </div>
                )}

                <label className="mt-3 flex items-start gap-2 text-xs text-gray-600">
                  <input
                    type="checkbox"
                    checked={skipPayoutSetup}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setSkipPayoutSetup(checked);
                      if (checked) {
                        setPaypalConfirmed(false);
                      }
                    }}
                    className="mt-1 h-4 w-4 rounded border-gray-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span>
                    Skip payout setup for now. We will track what you earn, but
                    payouts may be delayed until payout details are completed.
                  </span>
                </label>
              </div>
            </div>
          </div>}

          {!isCommunitySignup && <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-semibold">Business account acknowledgement</p>
            <p className="mt-2 text-amber-900">
              You operate your own business. Payout and tax details can be completed in your Business Center before funds are released.
            </p>
            <div className="mt-3 space-y-3">
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={acceptedIndependentContractor}
                  onChange={(e) =>
                    setAcceptedIndependentContractor(e.target.checked)
                  }
                  className="mt-1 h-4 w-4 rounded border-gray-300 text-amber-600 focus:ring-amber-500"
                />
                <span>
                  I understand I am joining Beezio as an independent contractor
                  and not as an employee of Beezio.
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={acceptedTaxDelivery}
                  onChange={(e) => setAcceptedTaxDelivery(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-gray-300 text-amber-600 focus:ring-amber-500"
                />
                <span>
                  Optional: I agree that Beezio may place my tax forms, reporting notices,
                  and year-end documents in my dashboard and send alerts to my
                  email.
                </span>
              </label>
            </div>
          </div>}
          {/* Terms and Privacy Checkbox */}
          <div className="flex items-start gap-2">
            <input
              type="checkbox"
              id="terms"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-1 w-4 h-4 text-amber-600 border-gray-300 rounded focus:ring-amber-500"
              required
            />
            <label htmlFor="terms" className="text-sm text-gray-600">
              I agree to the{" "}
              <Link
                to="/legal/terms"
                className="text-amber-600 hover:text-amber-700 underline"
                target="_blank"
              >
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link
                to="/legal/privacy"
                className="text-amber-600 hover:text-amber-700 underline"
                target="_blank"
              >
                Privacy Policy
              </Link>
            </label>
          </div>

          {!isCommunitySignup && <p className="text-xs leading-relaxed text-slate-500">
            Business activity is also covered by our{" "}
            <Link
              to="/legal/seller-terms"
              className="underline underline-offset-2"
              target="_blank"
              rel="noopener noreferrer"
            >
              Seller terms
            </Link>
            ,{" "}
            <Link
              to="/legal/partner-terms"
              className="underline underline-offset-2"
              target="_blank"
              rel="noopener noreferrer"
            >
              Partner terms
            </Link>
            , and{" "}
            <Link
              to="/legal/influencer-terms"
              className="underline underline-offset-2"
              target="_blank"
              rel="noopener noreferrer"
            >
              Referral program terms
            </Link>
            .
          </p>}

          <button
            type="submit"
            disabled={
              loading ||
              !acceptedTerms ||
              (!isCommunitySignup && !acceptedIndependentContractor) ||
              invite?.status === "checking" ||
              (!isLocalSignup && storeSlugBlockingState)
            }
            className="bz-button bz-button-gold w-full disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "Creating Account..." : "Create Account"}
          </button>
        </form>

        {/* Login Link */}
        <div className="mt-4 sm:mt-6 text-center">
          <p className="text-sm sm:text-base text-gray-600">
            Already have an account?{" "}
            <Link
              to={businessLoginPath}
              className="font-semibold text-slate-900 underline underline-offset-4"
            >
              Sign in here
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function SignUpPage({ defaultIntent }: { defaultIntent?: SignupIntent }) {
  const [params] = useSearchParams();
  const role = params.get("role");
  const recruit = params.get("recruit") || params.get("influencer") || params.get("ic") || "";
  if (role === "buyer") {
    return <Navigate to={withRecruitCode("/account/signup", recruit)} replace />;
  }

  const requestedIntent = params.get("intent");
  const intent = requestedIntent === "sell" || requestedIntent === "earn" || requestedIntent === "community" || (requestedIntent === "local" && import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === "true")
    ? requestedIntent
    : legacySignupIntents.get(role || "") ?? defaultIntent;

  const area = intent === "community" ? readDirectoryLocation(params) : null;
  const next = params.get("next") || "";
  const existingClaimPath = intent === "community" ? directoryClaimContinuationPath(next) : null;
  const claimPath = existingClaimPath || (intent === 'community' ? businessOnboardingReturn(next) : null);
  const shareReturn = intent === "earn" ? publicSharePath(next) : (intent === "sell" || intent === "community") ? classifiedListingContinuation(next) || advertisingInquiryContinuation(next) || businessSetupContinuation(next) : null;
  return intent ? <BusinessSignupForm key={JSON.stringify([intent, area, claimPath, shareReturn])} intent={intent} recruit={recruit} area={area} claimPath={claimPath} shareReturn={shareReturn} /> : <JoinPage />;
}
