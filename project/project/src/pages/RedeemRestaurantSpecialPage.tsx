import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { supabase } from '../lib/supabase';

type Voucher = { status: 'ready' | 'redeemed' | 'already_redeemed' | 'unavailable' | 'too_early' | 'window_ended'; title?: string; remaining?: number };
const signInVoucherKey = 'beezio-restaurant-voucher';
const isVoucherCode = (code: string) => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(code);

const messages: Record<Voucher['status'], string> = {
  ready: 'Ready to redeem',
  too_early: 'The redemption window has not started.',
  window_ended: 'The redemption window has ended.',
  redeemed: 'Meal redeemed',
  already_redeemed: 'Already redeemed',
  unavailable: 'Voucher unavailable for this account or order',
};

export default function RedeemRestaurantSpecialPage() {
  const { hash } = useLocation();
  const { user, loading } = useAuth();
  const userId = user?.id;
  const [code, setCode] = useState(() => hash.slice(1) || sessionStorage.getItem(signInVoucherKey) || '');
  const [voucher, setVoucher] = useState<Voucher | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (hash) setCode(hash.slice(1));
  }, [hash]);

  useEffect(() => {
    if (!userId || !isVoucherCode(code)) return;
    sessionStorage.removeItem(signInVoucherKey);
    let current = true;
    setBusy(true);
    setError('');
    setVoucher(null);
    void supabase.rpc('restaurant_special_voucher', { p_code: code, p_redeem: false }).then(result => {
      if (!current) return;
      setBusy(false);
      if (result.error) setError('Could not check this voucher. Reload the page to try again.');
      else setVoucher(result.data);
    });
    return () => { current = false; };
  }, [userId, code]);

  async function redeem() {
    setBusy(true);
    setError('');
    const { data, error: redeemError } = await supabase.rpc('restaurant_special_voucher', {
      p_code: code, p_redeem: true,
    });
    setBusy(false);
    if (redeemError) setError('Could not confirm redemption. Try again to check the result.');
    else setVoucher(data);
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-10">
      <h1 className="text-2xl font-bold text-gray-900">Redeem a meal voucher</h1>
      {loading ? <p role="status" className="mt-4">Loading account…</p> : !isVoucherCode(code) ? (
        <p className="mt-4">Scan the QR on the customer’s Beezio order to open their voucher.</p>
      ) : !userId ? (
        <Link className="mt-4 inline-flex rounded-lg bg-gray-900 px-4 py-3 font-semibold text-white"
          to="/auth/login?next=%2Forders%2Fredeem-special"
          onClick={() => sessionStorage.setItem(signInVoucherKey, code)}>
          Sign in as the restaurant
        </Link>
      ) : (
        <div className="mt-4 space-y-3 rounded-xl border border-gray-200 bg-white p-4">
          {voucher?.title && <h2 className="text-lg font-semibold">{voucher.title}</h2>}
          {busy && <p role="status">{voucher ? 'Redeeming…' : 'Checking voucher…'}</p>}
          {voucher && <p role="status" className="font-semibold">{messages[voucher.status]}</p>}
          {voucher?.remaining !== undefined && <p className="text-sm">{voucher.remaining} meals remaining on this order</p>}
          {error && <p role="alert" className="text-red-700">{error}</p>}
          {voucher?.status === 'ready' && (
            <button type="button" disabled={busy} onClick={() => void redeem()}
              className="rounded-lg bg-gray-900 px-4 py-3 font-semibold text-white disabled:opacity-50">
              Redeem this meal
            </button>
          )}
        </div>
      )}
    </main>
  );
}
