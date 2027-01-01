import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { checkoutPayPalConfigured } from '../utils/checkoutReview';
import { TAX_RATE } from '../lib/pricing';
import { Lock } from 'lucide-react';
import { useGlobal } from '../contexts/GlobalContext';
import { useCart } from '../contexts/CartContext';
import CheckoutForm from './CheckoutForm';
import { formatShippingDisplay } from '../utils/moneyDisplay';

interface PaymentFormProps {
  product: {
    id: string;
    title: string;
    price: number;
    images: string[];
    seller_id: string;
    commission_rate: number;
    shipping_cost: number;
  };
  onSuccess: (result: any) => void;
  onError: (error: string) => void;
}

const PaymentForm: React.FC<PaymentFormProps> = ({ product, onSuccess, onError }) => {
  const { currency, formatPrice } = useGlobal();
  const { items, isCartHydrated, addToCart, getTotalPrice, getShippingTotal } = useCart();
  const paymentsEnabled = checkoutPayPalConfigured(import.meta.env.VITE_PAYMENTS_ENABLED, import.meta.env.VITE_PAYMENT_PROVIDER);
  const [checkoutReady, setCheckoutReady] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const preparedProductRef = useRef<string | null>(null);

  useEffect(() => {
    if (!paymentsEnabled || !isCartHydrated) return;
    if (!product?.id || !product?.seller_id || !Number.isFinite(Number(product?.price))) {
      const message = 'This product is missing required checkout details.';
      setSetupError(message);
      onError(message);
      return;
    }

    if (preparedProductRef.current === String(product.id)) {
      setCheckoutReady(items.length === 1 && items[0].productId === String(product.id));
      return;
    }
    if (items.length > 0) {
      // Never replace another existing shopping cart from a modal.
      setSetupError('Your cart already contains items. Review your existing cart before starting a separate purchase. No items were removed.');
      setCheckoutReady(false);
      return;
    }

    setCheckoutReady(false);
    setSetupError(null);

    try {
      // Use the ordinary cart; the checkout form verifies current prices and payment status.
      addToCart({
          productId: String(product.id),
          title: String(product.title || 'Product'),
          price: Number(product.price) || 0,
          currency: currency || 'USD',
          quantity: 1,
          image: String(product.images?.[0] || '/placeholder.png'),
          sellerId: String(product.seller_id),
          sellerName: String((product as any)?.seller_name || (product as any)?.sellerName || 'Seller'),
          commission_rate: Number(product.commission_rate) || 0,
          shippingCost: Math.max(0, Number(product.shipping_cost) || 0),
      });

      preparedProductRef.current = String(product.id);
      setCheckoutReady(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to prepare checkout.';
      setSetupError(message);
      onError(message);
    }
  }, [addToCart, currency, onError, product, items, paymentsEnabled, isCartHydrated]);

  if (!paymentsEnabled) return (
    <section className="mx-auto max-w-xl p-5" role="status">
      <h2 className="text-xl font-semibold text-slate-900">Payments are temporarily unavailable</h2>
      <p className="mt-2 text-slate-700">No items or payments were changed. Check back when checkout reopens.</p>
    </section>
  );
  const subtotal = getTotalPrice();
  const shipping = getShippingTotal();
  const estimatedTotal = subtotal + shipping + Math.round(((subtotal + shipping) * TAX_RATE + Number.EPSILON) * 100) / 100;

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="mb-6 rounded-lg border border-green-200 bg-green-50 p-4">
        <div className="flex items-start space-x-3">
          <Lock className="mt-0.5 h-5 w-5 text-green-600" />
          <div>
            <h3 className="font-semibold text-green-900">Review your order</h3>
            <p className="text-sm text-green-700">
              Use the same verified PayPal checkout as the cart. The amount below is an estimate until confirmed by the checkout server.
            </p>
          </div>
        </div>
      </div>

      {setupError ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{setupError}<p className="mt-2"><Link className="underline" to="/cart">Review existing cart</Link></p></div>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
            {checkoutReady ? (
              <CheckoutForm amount={estimatedTotal} onSuccess={onSuccess} onError={onError} />
            ) : (
              <div className="flex min-h-[240px] items-center justify-center text-sm text-gray-600">Preparing checkout…</div>
            )}
          </div>

          <div className="h-fit rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-xl font-semibold text-gray-900">Cart estimate</h2>

            <div className="mb-6 flex items-center space-x-4">
              <img
                src={product.images?.[0] || ''}
                alt={product.title}
                className="h-20 w-20 rounded-lg bg-gray-100 object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-gray-900">{product.title}</div>
                <div className="text-sm text-gray-600">
                  {formatPrice ? formatPrice(product.price) : `$${Number(product.price || 0).toFixed(2)}`}
                </div>
              </div>
            </div>

            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-600">Listed item price</span>
                <span className="text-gray-900">
                  {formatPrice ? formatPrice(product.price) : `$${Number(product.price || 0).toFixed(2)}`}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Estimated shipping</span>
                <span className="text-gray-900">
                  {formatShippingDisplay(Number(product.shipping_cost) || 0, currency || 'USD')}
                </span>
              </div>
              <div className="border-t pt-2 text-xs text-gray-500">
                Final tax, shipping and fee breakdown are verified before PayPal approval.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PaymentForm;
