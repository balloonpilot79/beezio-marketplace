import { freeHostingSignup, verifyTriggeredFreeSignup } from '../utils/freeHostingSignup';
import { communityPartnerContinuationPath } from '../utils/communityPartner';
import { clearSignupShareReturn, directoryClaimContinuationPath, pendingSignupShareReturn, signupContinuationPath, verifiedSignupReturn } from '../utils/shareAndEarnLinks';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Loader2, Mail, XCircle } from 'lucide-react';
import { readPostAuthPath } from '../utils/storefrontScope';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { sendWelcomeEmail } from '../services/transactionalEmailClient';
import { confirmSignupEmail } from '../services/signupVerificationClient';

const PENDING_SIGNUP_KEY = 'beezio-pending-signup-bootstrap';
const VERIFY_STATUS_POLL_MS = 3000;
const VERIFY_STATUS_MAX_WAIT_MS = 120_000;

type ConfirmState = 'ready' | 'pending' | 'checking' | 'success' | 'error';

const isBusinessSignupPayload = (payload: any) =>
  Boolean(payload?.bundleBusinessRoles) || String(payload?.role || '').trim().toLowerCase() !== 'buyer';

const pendingClaimPath = () => {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  const path = readPostAuthPath();
  return directoryClaimContinuationPath(path);
};

const resolveDashboardTarget = (payload: any, shareReturn?: string | null) =>
  directoryClaimContinuationPath(shareReturn) || pendingClaimPath() || shareReturn || (payload?.communityBusiness ? '/business/community' : payload?.localSeller ? '/sell-local' : isBusinessSignupPayload(payload) ? '/dashboard' : '/dashboard?section=buyer');

const resolveSignInTarget = (payload: any, shareReturn?: string | null) => {
  const claim = directoryClaimContinuationPath(shareReturn) || pendingClaimPath();
  const community = !isBusinessSignupPayload(payload) ? communityPartnerContinuationPath(shareReturn) : null;
  if (!claim && community) return '/account/login?' + new URLSearchParams({ next: community });
  if (claim || shareReturn) return '/auth/login?' + new URLSearchParams({ audience: 'business', next: (claim || shareReturn)! });
  return payload?.communityBusiness
    ? '/auth/login?next=%2Fbusiness%2Fcommunity'
    : payload?.localSeller
    ? '/auth/login?next=%2Fsell-local'
    : isBusinessSignupPayload(payload)
    ? '/auth/login?next=%2Fdashboard'
    : '/account/login?next=%2Fdashboard%3Fsection%3Dbuyer';
};

const AuthConfirmPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, profile, resendVerificationEmail } = useAuth();
  const [state, setState] = useState<ConfirmState>('checking');
  const [message, setMessage] = useState('Confirming your email...');
  const [pendingEmail, setPendingEmail] = useState('');
  const [resendBusy, setResendBusy] = useState(false);
  const [deliveryMessage, setDeliveryMessage] = useState('');
  const [confirmationRequested, setConfirmationRequested] = useState(false);
  const [verificationCheck, setVerificationCheck] = useState(0);
  const [retrySetup, setRetrySetup] = useState(false);
  const [confirmedDestination, setConfirmedDestination] = useState<{ path: string; signedIn: boolean } | null>(null);
  // A single-use token must only be exchanged once, including effect reruns.
  const confirmationRequest = useRef<ReturnType<typeof supabase.auth.verifyOtp> | null>(null);

  const authParams = useMemo(() => {
    if (typeof window === 'undefined') return new URLSearchParams();
    const combined = new URLSearchParams(window.location.search);
    const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
    const hashParams = new URLSearchParams(hash);
    hashParams.forEach((value, key) => {
      if (!combined.has(key)) combined.set(key, value);
    });
    return combined;
  }, []);

  const storedPayload = useMemo(() => {
    try {
      const raw = localStorage.getItem(PENDING_SIGNUP_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const pendingUserId = String(storedPayload?.userId || '').trim();
  const shareReturn = authParams.get('flow') === 'signup' ? communityPartnerContinuationPath(authParams.get('share_next')) || signupContinuationPath(authParams.get('share_next') || '') : null;

  const completePendingSignup = async (signal: AbortSignal) => {
    if (!pendingUserId || !storedPayload?.email) {
      throw new Error('Verified email detected, but signup details were missing on this device.');
    }

    const payload = {
      userId: pendingUserId,
      email: String(storedPayload.email || '').trim().toLowerCase(),
      role: String(storedPayload.role || 'buyer'),
      fullName: String(storedPayload.fullName || ''),
      storeName: String(storedPayload.storeName || ''),
      storeSlug: String(storedPayload.storeSlug || ''),
      localSeller: storedPayload.localSeller === true,
      communityBusiness: storedPayload.communityBusiness === true,
      phone: String(storedPayload.phone || ''),
      paypalEmail: String(storedPayload.paypalEmail || ''),
      paypalConfirmed: Boolean(storedPayload.paypalConfirmed),
      referrerProfileId: String(storedPayload.referrerProfileId || ''),
      bundleBusinessRoles: Boolean(storedPayload.bundleBusinessRoles),
      independentContractorAcknowledged: Boolean(storedPayload.independentContractorAcknowledged),
      taxDeliveryAcknowledged: Boolean(storedPayload.taxDeliveryAcknowledged),
    };

    const bootstrapResponse = await fetch('/api/signup/bootstrap', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!bootstrapResponse.ok) {
      const bootstrapError = await bootstrapResponse.json().catch(() => ({}));
      throw new Error(String(bootstrapError?.details || bootstrapError?.error || 'Account setup could not be completed after email confirmation.'));
    }

    const bootstrapData = await bootstrapResponse.json().catch(() => ({}));
    const current = await supabase.auth.getSession().catch(() => null);
    const sessionUser = current?.data.session?.user;
    const signedIn = sessionUser?.id === payload.userId && sessionUser.email?.trim().toLowerCase() === payload.email;
    const signup = { ...payload, role: bootstrapData?.role || payload.role };
    const next = verifiedSignupReturn(pendingSignupShareReturn(payload.userId) || (payload.role === 'buyer' ? communityPartnerContinuationPath(storedPayload?.communityPartnerReturn) : null) || shareReturn, bootstrapData?.role);
    const path = signedIn ? resolveDashboardTarget(signup, next) : resolveSignInTarget(signup, next);
    if (signal.aborted) return;
    try {
      localStorage.removeItem(PENDING_SIGNUP_KEY);
    } catch {
      // ignore
    }
    if (next) clearSignupShareReturn(payload.userId);
    setConfirmedDestination({ path, signedIn });
    setRetrySetup(false);
    setState('success');
    setMessage(signedIn
      ? 'Your email is confirmed and your Beezio account is ready.'
      : 'Your email was verified. Sign in to continue with your Beezio account.');
  };

  useEffect(() => {
    let active = true;

    const resolvedPendingEmail =
      String(authParams.get('email') || storedPayload?.email || user?.email || '').trim().toLowerCase();
    const flow = String(authParams.get('flow') || '').trim().toLowerCase();
    const verifyToken = String(authParams.get('verify_token') || '').trim();
    const tokenHash = String(authParams.get('token_hash') || '').trim();

    if (resolvedPendingEmail) {
      setPendingEmail(resolvedPendingEmail);
    }

    const finalizeSuccess = () => {
      if (!active) return;
      setState('success');
      setMessage('Your email is confirmed and your Beezio account is ready.');
    };

    const finalizeError = (nextMessage: string) => {
      if (!active) return;
      setState('error');
      setMessage(nextMessage);
    };

    const completeConfirmedSignup = async (confirmedUser: any) => {
      const metadata = (confirmedUser.user_metadata || {}) as Record<string, any>;

      const payload = {
        userId: confirmedUser.id,
        email: String(confirmedUser.email || '').trim().toLowerCase(),
        role: String(metadata.role || storedPayload?.role || 'buyer'),
        fullName: String(metadata.full_name || storedPayload?.fullName || ''),
        storeName: String(metadata.store_name || storedPayload?.storeName || ''),
        storeSlug: String(metadata.store_slug || storedPayload?.storeSlug || ''),
        localSeller: metadata.local_seller_signup === true || storedPayload?.localSeller === true,
        communityBusiness: metadata.community_business_signup === true || storedPayload?.communityBusiness === true,
        phone: String(metadata.phone || storedPayload?.phone || ''),
        paypalEmail: String(metadata.paypal_email || storedPayload?.paypalEmail || ''),
        paypalConfirmed: Boolean(
          metadata.paypal_confirmed ??
          storedPayload?.paypalConfirmed ??
          false
        ),
        referrerProfileId: String(metadata.referrer_profile_id || storedPayload?.referrerProfileId || ''),
        bundleBusinessRoles: Boolean(
          metadata.bundle_business_roles ??
          storedPayload?.bundleBusinessRoles ??
          false
        ),
        independentContractorAcknowledged: Boolean(
          metadata.independent_contractor_acknowledged ??
          storedPayload?.independentContractorAcknowledged ??
          false
        ),
        taxDeliveryAcknowledged: Boolean(
          metadata.tax_delivery_acknowledged ??
          storedPayload?.taxDeliveryAcknowledged ??
          false
        ),
      };

      const bootstrapData = freeHostingSignup
        ? await verifyTriggeredFreeSignup(supabase, payload.userId, payload.email)
        : await (async () => {
          const response = await fetch('/api/signup/bootstrap', {method:'POST',headers:{'Content-Type':'application/json'},body: JSON.stringify(payload)});
          const data=await response.json().catch(()=>({}));
          if(!response.ok)throw new Error(String(data?.details || data?.error || 'Account setup could not be completed after email confirmation.'));
          return data;
        })();
      if (bootstrapData?.createdProfile && !bootstrapData?.usesSignupWelcomeGuide && !isBusinessSignupPayload(payload)) {
        try {
          await sendWelcomeEmail(
            confirmedUser.id,
            payload.email,
            payload.fullName || payload.email.split('@')[0] || 'there'
          );
        } catch (emailErr) {
          console.error('Post-confirmation welcome email failed:', emailErr);
        }
      }

      try {
        localStorage.removeItem(PENDING_SIGNUP_KEY);
      } catch {
        // ignore
      }

      const signup = {
        ...payload,
        role: bootstrapData?.role || payload.role || 'buyer',
      };
      const { data: { session: confirmedSession } } = await supabase.auth.getSession();
      const signedIn = confirmedSession?.user.id === confirmedUser.id;
      // Verified auth metadata is a navigation hint, never proof of ownership.
      const claimReturn = metadata.community_business_signup === true ? directoryClaimContinuationPath(metadata.directory_claim_return) : null;
      const partnerReturn = signup.role === 'buyer' ? communityPartnerContinuationPath(metadata.community_partner_return) : null;
      const next = verifiedSignupReturn(claimReturn || partnerReturn || pendingSignupShareReturn(confirmedUser.id) || shareReturn, bootstrapData?.role);
      const path = signedIn ? resolveDashboardTarget(signup, next) : resolveSignInTarget(signup, next);
      if (!active) return;
      if (next) clearSignupShareReturn(confirmedUser.id);
      setConfirmedDestination({ path, signedIn });
      finalizeSuccess();
      if (!signedIn && signup.communityBusiness) {
        setMessage('Your email is confirmed. Sign in to set up your free business page.');
      } else if (!signedIn && bootstrapData?.usesSignupWelcomeGuide) {
        setMessage('Your email is confirmed. Sign in to see your welcome guide.');
      }
      window.setTimeout(() => {
        if (active) navigate(path, { replace: true });
      }, 1400);
    };

    const run = async () => {
      const errorDescription =
        authParams.get('error_description') ||
        authParams.get('error') ||
        authParams.get('message');
      if (errorDescription) {
        finalizeError(decodeURIComponent(errorDescription).replace(/\+/g, ' '));
        return;
      }

      try {
        if (tokenHash) {
          if (!confirmationRequested) {
            setState('ready');
            setMessage('Tap Confirm my email to activate your Beezio account.');
            return;
          }
          setState('checking');
          setMessage('Confirming your email...');
          confirmationRequest.current ??= supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
          const { data, error } = await confirmationRequest.current;
          if (!active) return;
          if (error || !data.user?.email_confirmed_at) {
            finalizeError(error?.message || 'This link could not be confirmed. Request a fresh email below.');
            return;
          }
          await completeConfirmedSignup(data.user);
          return;
        }

        const code = String(authParams.get('code') || '').trim();
        const hasTokenPayload =
          Boolean(authParams.get('token_hash')) ||
          Boolean(authParams.get('access_token')) ||
          Boolean(authParams.get('refresh_token')) ||
          code.length > 0;

        // Custom signup verification links return directly to Beezio. Confirm
        // the signed token server-side, then bootstrap the account from the
        // verified auth user's metadata without requiring a Supabase session.
        if (freeHostingSignup && verifyToken && !hasTokenPayload) {
          finalizeError('Please request a fresh email confirmation link or sign in if your email is already verified.');
          return;
        }
        if (verifyToken && !hasTokenPayload) {
          const confirmation = await confirmSignupEmail(verifyToken);
          if (!confirmation?.user) {
            finalizeError('We could not load the verified account. Request a new confirmation email.');
            return;
          }
          await completeConfirmedSignup(confirmation.user);
          return;
        }

        if (!hasTokenPayload) {
          const { data } = await supabase.auth.getSession();
          const sessionUser = data.session?.user;
          const samePendingUser = Boolean(resolvedPendingEmail || pendingUserId) &&
            (!pendingUserId || sessionUser?.id === pendingUserId) &&
            (!resolvedPendingEmail || sessionUser?.email?.trim().toLowerCase() === resolvedPendingEmail);
          if (sessionUser?.email_confirmed_at && (flow !== 'signup' || samePendingUser)) {
            await completeConfirmedSignup(sessionUser);
            return;
          }

          const explicitSendError = String(authParams.get('send_error') || '').trim();
          const emailSent = authParams.get('email_sent') === '1';
          if (explicitSendError) {
            setDeliveryMessage(`We could not send the verification email automatically: ${explicitSendError}`);
          } else if (emailSent && resolvedPendingEmail) {
            setDeliveryMessage(`Check ${resolvedPendingEmail} for the newest Beezio email. If you already have an account, sign in instead.`);
          } else if (resolvedPendingEmail) {
            setDeliveryMessage('Check your inbox. If you do not receive a message, request a new link or sign in if you already have an account.');
          }
          setState('pending');
          setMessage('Thank you for signing up. Please verify your email to activate your Beezio account.');
          return;
        }

        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            finalizeError(error.message || 'We could not confirm this email link.');
            return;
          }
        }

        const { data, error } = await supabase.auth.getSession();
        if (error) {
          finalizeError(error.message || 'We could not confirm this email link.');
          return;
        }

        if (data.session?.user) {
          if (verifyToken && !freeHostingSignup) {
            await confirmSignupEmail(verifyToken);
          }
          await completeConfirmedSignup(data.session.user);
          return;
        }

        const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
          if (!active) return;
          if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.user) {
            authListener.subscription.unsubscribe();
            void (async () => {
              try {
                if (verifyToken && !freeHostingSignup) {
                  await confirmSignupEmail(verifyToken);
                }
                await completeConfirmedSignup(session.user);
              } catch (err: any) {
                finalizeError(err?.message || 'Account setup could not be completed after email confirmation.');
              }
            })();
          }
        });

        window.setTimeout(() => {
          authListener.subscription.unsubscribe();
          if (!active) return;
          finalizeError('This confirmation link did not create a session. Try opening the latest email again or request a new confirmation email.');
        }, 4000);
      } catch (err: any) {
        finalizeError(err?.message || 'We could not confirm this email link.');
      }
    };

    void run();

    return () => {
      active = false;
    };
  }, [authParams, confirmationRequested, pendingUserId, resendVerificationEmail, shareReturn, storedPayload, user?.email]);

  useEffect(() => {
    const savedEmail = String(storedPayload?.email || '').trim().toLowerCase();
    if (freeHostingSignup || state !== 'pending' || !pendingUserId || !savedEmail || pendingEmail.trim().toLowerCase() !== savedEmail) return;

    const controller = new AbortController();
    let timer: ReturnType<typeof window.setTimeout> | undefined;
    const deadline = Date.now() + VERIFY_STATUS_MAX_WAIT_MS;
    let confirmed = false;
    const poll = async () => {
      try {
        const response = await fetch('/api/signup/check-verification', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ userId: pendingUserId, email: savedEmail }),
        });
        if (controller.signal.aborted) return;
        if (response.status === 404) {
          setDeliveryMessage('We couldn’t match this pending request. Open the newest email, or sign in if you already confirmed.');
          return;
        }
        if (response.ok) {
          const data = await response.json().catch(() => ({}));
          if (controller.signal.aborted) return;
          if (data?.confirmed === true) {
            confirmed = true;
            await completePendingSignup(controller.signal);
            return;
          }
        }
      } catch {
        if (controller.signal.aborted) return;
        if (confirmed) {
          setRetrySetup(true);
          setState('error');
          setMessage('Your email is confirmed, but account setup did not finish. Retry setup or sign in with the same email.');
          return;
        }
      }
      if (controller.signal.aborted) return;
      if (Date.now() < deadline) timer = window.setTimeout(poll, VERIFY_STATUS_POLL_MS);
      else setDeliveryMessage('Still waiting for confirmation. Open the newest email or check the status again.');
    };
    timer = window.setTimeout(poll, verificationCheck ? 0 : VERIFY_STATUS_POLL_MS);
    return () => {
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [pendingEmail, pendingUserId, state, verificationCheck, storedPayload]);

  const primaryTarget =
    confirmedDestination?.path ?? (user || profile
      ? resolveDashboardTarget({
          role: String((profile as any)?.primary_role || (profile as any)?.role || storedPayload?.role || 'buyer'),
          bundleBusinessRoles: Boolean((storedPayload as any)?.bundleBusinessRoles),
          localSeller: user?.user_metadata?.local_seller_signup === true || storedPayload?.localSeller === true,
          communityBusiness: user?.user_metadata?.community_business_signup === true || storedPayload?.communityBusiness === true,
        }, shareReturn)
      : resolveSignInTarget(storedPayload, shareReturn));

  const primaryLabel = (confirmedDestination?.signedIn ?? Boolean(user || profile))
    ? (shareReturn || !/^\/(?:business|sell-local|dashboard)(?:[/?]|$)/.test(primaryTarget)) ? 'Return to the page' : primaryTarget === '/business/community' ? 'Set up your business page' : primaryTarget === '/sell-local' ? 'Continue to local listing' : 'Continue to dashboard'
    : 'Go to sign in';
  const safeSignIn = resolveSignInTarget(storedPayload, shareReturn);

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-16">
      <div className="mx-auto max-w-xl rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex justify-center">
          {state === 'pending' || state === 'checking' ? (
            <Loader2 className="h-12 w-12 animate-spin text-amber-500" />
          ) : state === 'ready' ? (
            <Mail className="h-12 w-12 text-amber-500" />
          ) : state === 'success' ? (
            <CheckCircle2 className="h-12 w-12 text-green-600" />
          ) : (
            <XCircle className="h-12 w-12 text-red-600" />
          )}
        </div>

        <h1 className="mb-3 text-center text-3xl font-bold text-gray-900">
          {state === 'ready'
            ? 'Confirm your email'
            : state === 'pending'
            ? 'Check your email'
            : state === 'checking'
            ? 'Confirming your account'
            : state === 'success'
            ? 'Email confirmed'
            : retrySetup ? 'Account setup interrupted' : 'Confirmation failed'}
        </h1>

        <p className="mb-6 text-center text-gray-700">{message}</p>

        {state === 'ready' && (
          <button type="button" onClick={() => setConfirmationRequested(true)}
            className="mb-6 w-full rounded-lg bg-amber-500 px-5 py-3 font-semibold text-black hover:bg-amber-600">
            Confirm my email
          </button>
        )}

        {(state === 'pending' || state === 'error') && (
          <form className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            onSubmit={async (event) => {
              event.preventDefault();
              setResendBusy(true);
              try {
                await resendVerificationEmail(pendingEmail.trim());
                setDeliveryMessage(`A fresh verification email was requested for ${pendingEmail.trim()}. Open the newest message. If this account is already confirmed, go to sign in.`);
              } catch (err: any) {
                setDeliveryMessage(err?.message || 'Failed to resend verification email.');
              } finally {
                setResendBusy(false);
              }
            }}>
            <p className="font-medium">{deliveryMessage || 'A link can only be used once. If you already confirmed your email, go to sign in. Otherwise request a fresh email below.'}</p>
            <label htmlFor="verification-email" className="mt-3 block font-medium">Signup email address</label>
            <input id="verification-email" type="email" required value={pendingEmail}
              onChange={(event) => setPendingEmail(event.target.value)} autoComplete="email"
              className="mt-1 w-full rounded border border-gray-300 bg-white px-3 py-2 text-gray-900" />
            <button type="submit" disabled={resendBusy}
              className="mt-3 font-medium text-amber-700 underline hover:text-amber-800 disabled:cursor-not-allowed disabled:opacity-60">
              {resendBusy ? 'Sending...' : 'Resend verification email'}
            </button>
          </form>
        )}

        {state === 'success' && (
          <p className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            One Beezio account can use seller, affiliate, and influencer tools together. Your starting choice does not lock the account.
          </p>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          {state === 'pending' && (
            <>
              <Link to={safeSignIn} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-gray-300 px-4 font-semibold">Go to sign in</Link>
              {pendingUserId && <button type="button" onClick={() => setVerificationCheck(value => value + 1)}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-gray-300 px-4 font-semibold">Check confirmation</button>}
            </>
          )}
          {state === 'error' && retrySetup && <button type="button" onClick={() => {
            setRetrySetup(false);
            setState('pending');
            setVerificationCheck(value => value + 1);
          }} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-gray-300 px-4 font-semibold">Retry account setup</button>}
          {state !== 'ready' && state !== 'checking' && state !== 'pending' && (
            <button
              type="button"
              onClick={() => navigate(retrySetup ? safeSignIn : primaryTarget, { replace: true })}
              className="inline-flex items-center justify-center rounded-lg bg-amber-500 px-5 py-3 font-semibold text-black transition-colors hover:bg-amber-600"
            >
              {retrySetup ? 'Go to sign in' : primaryLabel}
            </button>
          )}
          {state === 'error' && !retrySetup && (
            <Link
              to="/signup"
              className="inline-flex items-center justify-center rounded-lg border border-gray-300 bg-white px-5 py-3 font-semibold text-gray-900 transition-colors hover:bg-gray-50"
            >
              Back to signup
            </Link>
          )}
        </div>
      </div>
    </div>
  );
};

export default AuthConfirmPage;
