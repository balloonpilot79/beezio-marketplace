import { DIGITAL_COMMERCE_ENABLED } from '../../shared/digitalCommerce';
import ServiceBookingFields from '../components/ServiceBookingFields';
import type { ServiceAddress } from '../../shared/serviceBookings';
import { getCartPickupLocation } from '../../shared/vendorPickup';
import { supabase } from '../lib/supabase';
import { getCombinedShippingSavings } from '../../shared/combinedShipping';
import { getCartUnitPrice as getOrderCartUnitPrice } from '../../shared/orderPricing';
import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Lock, CreditCard } from 'lucide-react';
import { useCart } from '../contexts/CartContext';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { TAX_RATE } from '../lib/pricing';
import CheckoutForm from '../components/CheckoutForm';
import { formatMoneyDisplay, formatShippingDisplay } from '../utils/moneyDisplay';
import { setPostAuthPath } from '../utils/storefrontScope';
import { trackShoppingEvent } from '../lib/shoppingAnalytics';

const CheckoutPage: React.FC = () => {
  const { items, isCartHydrated, getShippingTotal, clearCart } = useCart();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const checkoutTracked = React.useRef(false);

  const servicesEnabled = import.meta.env.VITE_BEEZIO_SERVICE_BOOKINGS === 'true';
  const [serviceBooking, setServiceBooking] = React.useState<{ key: string; slotId: string; address: ServiceAddress } | null>(null);
  const [productCheckError, setProductCheckError] = React.useState('');
  const [pickupRequested, setPickupRequested] = React.useState(false);
  const pickupEnabled = import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true';
  const [pickupOptions, setPickupOptions] = React.useState<{
    key: string; location: ReturnType<typeof getCartPickupLocation>; required: boolean; restaurant: boolean; mixed: boolean; service: boolean; snowRemoval: boolean; serviceTerms: string;
  } | null>(null);
  const productKey = [...new Set(items.map(item => item.productId))].sort().join(',');
  React.useEffect(() => {
    if ((!servicesEnabled && !pickupEnabled) || !productKey) return;
    let canceled = false;
    const ids = productKey.split(',');
    void supabase.from('buyer_products')
      .select('id,seller_id,pickup_mode,pickup_state,pickup_zip,is_digital,dropship_provider,source_platform' + (servicesEnabled ? ',service_details' : '') + (pickupEnabled ? ',restaurant_special' : ''))
      .in('id', ids).then(result => {
        if (canceled) return;
        const data = result.data as any[] | null;
        if (result.error || !data || data.length !== ids.length) {
          setProductCheckError(productKey);
          return;
        }
        setProductCheckError('');
        setPickupOptions({
          key: productKey,
          location: getCartPickupLocation(data),
          required: data.some(item => item.pickup_mode === 'pickup'),
          restaurant: data.some(item => item.restaurant_special),
          mixed: data.some(item => item.restaurant_special) && data.some(item => !item.restaurant_special),
          service: servicesEnabled && data.some(item => item.service_details != null),
          serviceTerms: String(data.find(item => item.service_details)?.service_details?.terms || ''),
          snowRemoval: servicesEnabled && data.some(item => item.service_details?.kind === 'snow_removal'),
        });
      });
    return () => { canceled = true; };
  }, [productKey, servicesEnabled, pickupEnabled]);
  const options = pickupOptions?.key === productKey ? pickupOptions : null;
  const service = options?.service === true;
  const localPickup = Boolean(service || options?.restaurant || (options?.location && (pickupRequested || options.required)));
  const validServiceCart = items.length === 1 && items[0].quantity === 1;
  const confirmedService = service && serviceBooking?.key === productKey ? serviceBooking : null;

  React.useEffect(() => {
    if (isCartHydrated && !authLoading && items.length === 0) {
      navigate('/cart', { replace: true });
    }
  }, [items.length, isCartHydrated, authLoading, navigate]);

  React.useEffect(() => {
    if (!isCartHydrated || authLoading || items.length === 0 || checkoutTracked.current) return;
    checkoutTracked.current = true;
    trackShoppingEvent('begin_checkout', items, items[0].currency);
    if (!user) trackShoppingEvent('checkout_sign_in_required', items, items[0].currency);
  }, [items, isCartHydrated, authLoading, user]);

  React.useEffect(() => {
    if (!authLoading && !user && isCartHydrated && items.length > 0) {
      setPostAuthPath(`${window.location.pathname}${window.location.search}${window.location.hash}`);
    }
  }, [authLoading, user, isCartHydrated, items.length]);

  const computeFinalUnitPrice = (item: typeof items[number]) => getOrderCartUnitPrice(item, items);
  const subtotal = items.reduce((sum, item) => sum + computeFinalUnitPrice(item) * item.quantity, 0);
  const shipping = localPickup ? 0 : getShippingTotal();
  const tax = Math.round(((subtotal + shipping) * (options?.snowRemoval ? 0 : TAX_RATE) + Number.EPSILON) * 100) / 100;
  const total = subtotal + shipping + tax;
  const currency = String(items[0]?.currency || 'USD').toUpperCase();
  const hasDigitalItems = items.some((item) => item.isDigital);

  if (!isCartHydrated || authLoading) {
    return <p role="status" className="mx-auto max-w-3xl px-4 py-10 text-slate-600">Loading your checkout…</p>;
  }

  if (items.length === 0) {
    return null;
  }

  if (!DIGITAL_COMMERCE_ENABLED && hasDigitalItems) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-bold">Digital products are unavailable for new orders</h1>
        <p className="my-3">Remove digital items from your cart to check out with the other items.</p>
        <Link to="/cart" className="underline">Back to cart</Link>
      </div>
    );
  }

  if (!user) {
    const nextPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-amber-200 bg-white p-8 shadow-sm">
          <p className="text-sm font-semibold uppercase tracking-[0.24em] text-amber-700">Beezio checkout</p>
          <h1 className="mt-3 text-3xl font-bold text-slate-900">Review your order</h1>
          <p className="mt-4 text-base leading-7 text-slate-600">
            {hasDigitalItems
              ? 'Sign in or create a free shopper account so your digital downloads are available after payment.'
              : 'Sign in or create a free shopper account to finish your order and access your receipt.'}
            {' '}Your cart will be ready when you return.
          </p>
          <div className="mt-5 flex items-center justify-between gap-3 border-y border-slate-200 py-3 text-sm text-slate-700">
            <span>{items.reduce((count, item) => count + item.quantity, 0)} in cart</span>
            <span className="font-semibold">Listed item subtotal {formatMoneyDisplay(subtotal, currency)}</span>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to={`/account/login?next=${encodeURIComponent(nextPath)}`}
              onClick={() => setPostAuthPath(nextPath)}
              className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Sign in to Beezio
            </Link>
            <Link
              to={`/account/signup?next=${encodeURIComponent(nextPath)}`}
              onClick={() => setPostAuthPath(nextPath)}
              className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Create a free shopper account
            </Link>
            <Link
              to="/cart"
              className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Back to Cart
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Link to="/cart" className="inline-flex items-center text-gray-600 hover:text-gray-900">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Cart
        </Link>
        <h1 className="text-3xl font-bold text-gray-900">Checkout</h1>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="order-2 space-y-4 xl:order-1">
          <div className="rounded-xl border border-green-200 bg-green-50 p-3">
            <div className="flex items-start gap-3">
              <Lock className="h-4 w-4 text-green-600" />
              <div>
                <h3 className="text-sm font-semibold text-green-900">Secure Checkout</h3>
                <p className="text-xs text-green-700">Review your order before payment.</p>
              </div>
            </div>
          </div>

          {hasDigitalItems && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              Digital purchases are account-tied downloads. After a file is downloaded, refunds are not available unless the file is corrupted, inaccessible, or materially different from the listing. Buyers must contact the seller for any file issues.
            </div>
          )}

          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center space-x-2">
              <CreditCard className="h-5 w-5 text-gray-600" />
              <h2 className="text-lg font-semibold text-gray-900">{service ? 'Appointment and payment' : options?.restaurant ? 'Payment' : 'Shipping and payment'}</h2>
            </div>
            <p className="mb-4 max-w-3xl text-sm text-gray-600">
              Confirm your contact and fulfillment details, review the amount and then choose a PayPal payment option.
            </p>

            {options?.restaurant && !options.mixed && options.location && (
              <p className="mb-3 text-sm text-gray-700">Your one-time meal vouchers will appear on the order confirmation after payment.</p>
            )}
            {!service && !options?.restaurant && options?.location && (
              <label className="mb-3 block rounded-lg border p-3 text-sm">
                <input type="checkbox" checked={localPickup} disabled={options.required}
                  onChange={(event) => setPickupRequested(event.target.checked)} className="mr-2" />
                Local pickup in {options.location.state} {options.location.zip}
                {localPickup && <span className="mt-1 block">Arrange pickup with the seller after payment.</span>}
              </label>
            )}
            {service && options?.serviceTerms && <details className="mb-3 rounded-lg border p-3"><summary className="font-semibold">Service terms</summary>
              <p className="mt-2 whitespace-pre-wrap text-sm">{options.serviceTerms}</p>
            </details>}
            {service && validServiceCart && <ServiceBookingFields key={productKey} productId={items[0].productId}
              onConfirm={booking => setServiceBooking(booking ? { ...booking, key: productKey } : null)} />}
            {(servicesEnabled || pickupEnabled) && !options ? (
              <p role={productCheckError === productKey ? 'alert' : 'status'}>{productCheckError === productKey
                ? 'Could not verify the cart. Reload to try again.' : 'Checking your cart…'}</p>
            ) : options?.mixed ? (
              <p role="alert">Check out restaurant specials separately from other items.</p>
            ) : service && !validServiceCart ? (
              <p role="alert">Book one service at a time.</p>
            ) : service && !confirmedService ? null : (options?.required || options?.restaurant) && !options.location ? (
              <p role="alert">Pickup-only items must be checked out with items from the same pickup location.</p>
            ) : <CheckoutForm
              localPickup={localPickup}
              restaurantSpecial={options?.restaurant}
              serviceBooking={confirmedService || undefined}
              amount={total}
              onSuccess={() => {
                clearCart();
              }}
              onError={(error: string) => {
                console.error('Payment error:', error);
              }}
            />}
          </div>
        </div>

        <div className="order-1 space-y-6 xl:order-2 xl:sticky xl:top-6 xl:self-start">
          <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-gray-900">Cart estimate</h2>
              <span className="text-sm font-medium text-gray-500">{items.length} item{items.length === 1 ? '' : 's'}</span>
            </div>

            <div className="mb-5 space-y-4">
              {items.map((item) => {
                return (
                  <div key={item.id} className="flex items-start space-x-4">
                    <div className="relative">
                      <img src={item.image} alt={item.title} className="h-16 w-16 rounded-lg object-cover" />
                      <span className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-gray-600 text-xs text-white">
                        {item.quantity}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-medium text-gray-900">{item.title}</h3>
                      <p className="text-sm text-gray-600">By {item.sellerName}</p>
                      {item.isSample && <p className="mt-1 text-xs text-amber-700">Sample • Final sale</p>}
                    </div>

                    <div className="text-right">
                      <p className="font-semibold text-gray-900">
                        {formatMoneyDisplay(computeFinalUnitPrice(item) * item.quantity, item.currency || currency)}
                      </p>
                      {item.isDigital !== true && (
                        <p className="text-xs text-gray-600">{service ? 'On-site service' : options?.restaurant ? 'Restaurant special' : localPickup ? 'Local pickup' : formatShippingDisplay(item.shippingCost || 0, item.currency || currency)}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2 border-t border-gray-200 pt-4">
              <div className="flex justify-between text-gray-600">
                <span>Listed item prices</span>
                <span>{formatMoneyDisplay(subtotal, currency)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>{localPickup ? 'Shipping (not required)' : 'Estimated shipping'}</span>
                <span>{formatMoneyDisplay(shipping, currency)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Estimated tax</span>
                <span>{formatMoneyDisplay(tax, currency)}</span>
              </div>

              <div className="border-t border-gray-200 pt-2">
                <div className="flex justify-between text-lg font-semibold text-gray-900">
                  <span>Estimated total</span>
                  <span>{formatMoneyDisplay(total, currency)}</span>
                </div>
                <div className="mt-1 text-xs text-gray-500">
                  {'Item prices may already include fees. Use the order review below for any updated server breakdown before payment.'} {!localPickup && getCombinedShippingSavings(items) > 0 && `Seller combined shipping saves $${getCombinedShippingSavings(items).toFixed(2)} on delivery.`}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-gray-50 p-5">
            <h3 className="mb-3 font-semibold text-gray-900">Checkout details</h3>
            <div className="space-y-3 text-sm text-gray-700">
              {[
                'SSL encrypted checkout',
                'Clear, transparent pricing',
                hasDigitalItems ? 'Paid digital delivery stays locked to the buyer account' : 'Delivery timing varies by item and seller',
                hasDigitalItems
                  ? 'Digital downloads are non-refundable after download unless the file is wrong or broken'
                  : items.some((i) => i.isSample)
                    ? 'Samples are final sale (no returns)'
                    : 'See each product’s return eligibility. For eligible items, request a return within 14 days of delivery.',
              ].map((text) => (
                <div key={text} className="flex items-center space-x-2">
                  <span className="inline-block h-2 w-2 rounded-full bg-green-500" />
                  <span>{text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CheckoutPage;
