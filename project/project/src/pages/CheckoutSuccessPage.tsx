import { paymentRecoveryMessage, safePayPalApprovalUrl } from '../utils/paymentRecovery';
import { checkoutPayPalConfigured, checkoutPayPalRuntime, isVerifiedPayPalOrder } from '../utils/checkoutReview';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { clearReferralData } from '../utils/referralTracking';

export default function CheckoutSuccessPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const providerOrderId = useMemo(() => {
    // PayPal return URLs usually include `token`.
    const token = String(searchParams.get('token') || '').trim();
    if (token) return token;
    // Keep legacy compatibility for older links.
    return String(searchParams.get('session_id') || '').trim();
  }, [searchParams]);
  const [approvalUrl, setApprovalUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [runtimeReady, setRuntimeReady] = useState(false);
  const configured = checkoutPayPalConfigured(import.meta.env.VITE_PAYMENTS_ENABLED, import.meta.env.VITE_PAYMENT_PROVIDER);

  useEffect(() => {
    if (!providerOrderId) {
      setError('Missing checkout reference');
      return;
    }

    let cancelled = false;
    const run = async () => {
      try {
        setRuntimeReady(false);
        setApprovalUrl(null);
        if (!configured) throw new Error('Payment verification is temporarily unavailable. Keep your checkout reference and contact support before ordering again.');
        const statusResponse = await fetch('/api/paypal/status', { method: 'GET' });
        const status = await statusResponse.json().catch(() => null);
        if (cancelled) return;
        if (!statusResponse.ok || !checkoutPayPalRuntime(status)) {
          throw new Error('PayPal verification is unavailable. Keep your reference and contact support before ordering again.');
        }
        setRuntimeReady(true);
        const sessionData = await supabase.auth.getSession();
        const accessToken = String(sessionData.data.session?.access_token || '').trim();
        if (cancelled) return;
        if (!accessToken) throw new Error('Sign in to verify your existing payment before ordering again.');
        const captureRes = await fetch('/api/paypal/capture-order', {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({ orderID: providerOrderId }),
        });
        const capture = await captureRes.json().catch(() => ({}));
        if (!captureRes.ok || capture?.ok !== true || !capture?.order_id) {
          setApprovalUrl(safePayPalApprovalUrl(capture?.approve_url));
          throw new Error(paymentRecoveryMessage(capture, captureRes.status));
        }
        const res = await fetch(`/api/order-details?providerOrderId=${encodeURIComponent(providerOrderId)}`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const payload = await res.json().catch(() => ({}));

        if (cancelled) return;

        if (!res.ok) {
          setError(String((payload as any)?.error || 'Failed to load order'));
          return;
        }

        const orderId = String((payload as any)?.order?.id || '').trim() || null;
        if (orderId && isVerifiedPayPalOrder(payload, String(capture.order_id || '').trim(), providerOrderId)) {
          try { localStorage.removeItem('beezio-pending-paypal-payment'); } catch { /* non-fatal */ }
          clearReferralData();
          navigate(`/order-confirmation?order=${encodeURIComponent(orderId)}&review=1`, { replace: true });
          return;
        }

        if (attempt >= 10) {
          setError('Order is still processing. Please refresh this page in a few seconds.');
          return;
        }

        setTimeout(() => {
          if (!cancelled) setAttempt((a) => a + 1);
        }, 1500);
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Failed to load order');
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [attempt, configured, navigate, providerOrderId]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="max-w-md w-full bg-white rounded-lg shadow-lg p-8 text-center">
        <h1 className="text-2xl font-bold text-gray-900">{error ? 'Payment not confirmed' : 'Verifying your order'}</h1>
        <p role="status" className="mt-3 text-gray-600">{error ? 'Do not place a second order while this payment may still need verification.' : 'We are checking your PayPal payment and the matching Beezio order.'}</p>
        {providerOrderId && <p className="mt-4 break-all text-sm">Checkout reference: {providerOrderId}</p>}
        {error && <div role="alert" className="mt-4 text-sm text-red-700">{error}</div>}
        {runtimeReady && approvalUrl && <a className="mt-4 block rounded-lg bg-slate-900 px-4 py-3 font-semibold text-white" href={approvalUrl}>Continue existing checkout with PayPal</a>}
        {error && providerOrderId && configured && <button type="button" onClick={() => { setError(null); setAttempt(a => a + 1); }} className="mt-4 rounded-lg bg-amber-600 px-4 py-2 text-white">Check existing payment</button>}
        <a href={`mailto:support@beezio.co?subject=${encodeURIComponent(`Payment verification: ${providerOrderId}`)}`} className="mt-4 block text-sm underline">Contact support</a>
      </div>
    </div>
  );
}
