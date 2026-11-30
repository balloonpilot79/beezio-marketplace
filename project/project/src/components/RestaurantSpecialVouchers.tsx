import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { supabase } from '../lib/supabase';

type Voucher = { code: string; title: string; redeemed_at: string | null };

export default function RestaurantSpecialVouchers({ orderId }: { orderId: string }) {
  const [vouchers, setVouchers] = useState<Voucher[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    void supabase.rpc('get_restaurant_special_vouchers', { p_order_id: orderId }).then(result => {
      if (!current) return;
      setError(Boolean(result.error));
      setVouchers(result.data);
    });
    return () => { current = false; };
  }, [orderId, attempt]);

  return (
    <section className="my-6 rounded-xl border border-gray-200 bg-white p-4">
      <h2 className="text-lg font-semibold">Meal vouchers</h2>
      {error ? (
        <div className="mt-2">
          <p role="alert">Could not load the vouchers.</p>
          <button type="button" className="font-semibold underline" onClick={() => {
            setError(false);
            setAttempt(value => value + 1);
          }}>Try again</button>
        </div>
      ) : vouchers === null ? <p role="status" className="mt-2">Loading your vouchers…</p>
        : vouchers.length === 0 ? <p className="mt-2">Meal vouchers are currently unavailable for this order.</p> : (
          <>
            <p className="my-2 text-sm text-gray-700">Show one QR code to the restaurant for each meal.</p>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {vouchers.map((voucher, index) => (
                <li key={voucher.code} className="rounded-lg border border-gray-200 p-3">
                  <h3 className="font-semibold">{voucher.title}</h3>
                  <p className="mb-2 text-sm">Meal {index + 1} of {vouchers.length}</p>
                  {voucher.redeemed_at ? <p className="font-semibold text-emerald-800">Redeemed</p> : (
                    <QRCodeSVG title={`Voucher for meal ${index + 1}`} size={176} marginSize={4}
                      value={`${window.location.origin}/orders/redeem-special#${voucher.code}`} />
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
    </section>
  );
}
