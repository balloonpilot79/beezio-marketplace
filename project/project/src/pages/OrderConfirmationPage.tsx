import { paymentProviderLabel } from '../../shared/paymentProviderLabel';
import { formatRestaurantWindow } from '../../shared/restaurantWindow';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { CheckCircle, Package, Printer, ArrowRight, Download } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContextMultiRole';
import AffiliateShareWidget from '../components/AffiliateShareWidget';
import RestaurantSpecialVouchers from '../components/RestaurantSpecialVouchers';
import DigitalDownloadPanel from '../components/DigitalDownloadPanel';
import GoogleCustomerReview, { type CustomerReviewOrder } from '../components/GoogleCustomerReview';
import { downloadReceiptHtml, receiptFeeBreakdown, receiptFeeNote, receiptMoney, type ReceiptFeeSummary } from '../utils/receipt';
import { resolveProductImageFromList } from '../utils/imageHelpers';
import { trackShoppingEvent } from '../lib/shoppingAnalytics';

interface OrderItem {
  id: string;
  product_id: string;
  variant_id?: string | null;
  quantity: number;
  price: number;
  title: string;
  description?: string | null;
  images?: string[];
  sku?: string | null;
  variant_label?: string | null;
  variant_sku?: string | null;
  cj_variant_id?: string | null;
  external_variant_id?: string | null;
  line_total?: number;
  configured_affiliate_commission_percent?: number;
  configured_affiliate_commission_amount?: number;
  applied_affiliate_rate?: number;
  applied_affiliate_commission_amount?: number;
  platform_percent_at_purchase?: number;
}

interface Order {
  id: string;
  order_number: string;
  total_amount: number;
  total_charged?: number | null;
  tax_amount?: number | null;
  platform_order_fee?: number | null;
  processing_allowance?: number | null;
  shipping_amount?: number | null;
  currency?: string;
  status: string;
  payment_status?: string | null;
  payment_provider?: string | null;
  checkout_test?: boolean;
  fulfillment_status?: string | null;
  created_at: string;
  billing_email: string;
  billing_name: string;
  fulfillment_method?: string;
  restaurant_special?: boolean;
  restaurant_window?: { starts_at: string; ends_at: string } | null;
  pickup_location?: { state?: string; zip?: string };
  picked_up_at?: string | null;
  shipping_address?: {
    name?: string;
    firstName?: string;
    lastName?: string;
    address?: string;
    address2?: string;
    city?: string;
    state?: string;
    zip?: string;
    country?: string;
  } | null;
  tracking_number?: string | null;
  tracking_url?: string | null;
  seller?: {
    id?: string | null;
    name?: string | null;
    email?: string | null;
  } | null;
  buyer?: {
    id?: string | null;
    name?: string | null;
    email?: string | null;
  } | null;
  fee_summary?: ReceiptFeeSummary;
  items: OrderItem[];
  customer_review?: CustomerReviewOrder;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const extractUuid = (value: string | null): string => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const direct = raw.match(UUID_REGEX);
  if (direct?.[0]) return direct[0];
  const embedded = raw.match(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);
  return embedded?.[0] || '';
};

export default function OrderConfirmationPage() {
  const [searchParams] = useSearchParams();
  const rawOrderToken = searchParams.get('order');
  const fromCheckout = searchParams.get('review') === '1';
  const orderId = extractUuid(rawOrderToken);
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { user, session, profile, hasRole, loading: authLoading } = useAuth();
  const isAffiliate = Boolean(user && (hasRole('affiliate') || hasRole('admin') || profile?.primary_role === 'affiliate'));
  const purchasedProductIds = useMemo(() => {
    const ids = order?.items?.map((i) => i.product_id).filter(Boolean) || [];
    return Array.from(new Set(ids));
  }, [order]);
  const shippingAddress = order?.shipping_address || null;
  const buyerName =
    order?.billing_name ||
    String(shippingAddress?.name || '').trim() ||
    [shippingAddress?.firstName, shippingAddress?.lastName].filter(Boolean).join(' ').trim() ||
    'Customer';
  const shippingCityStateZip = [shippingAddress?.city, shippingAddress?.state, shippingAddress?.zip].filter(Boolean).join(', ').replace(/, ([^,]+)$/, ' $1');
  const orderTotal = Number(order?.total_charged ?? order?.total_amount ?? 0) || 0;
  const taxAmount = order?.tax_amount ?? order?.fee_summary?.tax_amount;
  const feeBreakdown = order?.fee_summary ? receiptFeeBreakdown(order.fee_summary) : null;
  const sellerName = String(order?.seller?.name || '').trim() || 'Seller';
  const sellerEmail = String(order?.seller?.email || '').trim() || '';
  const buyerEmail = String(order?.buyer?.email || order?.billing_email || '').trim();
  const fulfillmentStatus = String(order?.fulfillment_status || '').trim().toLowerCase();
  const paymentStatus = String(order?.payment_status || order?.status || '').trim().toLowerCase();
  const isPaid = paymentStatus === 'paid' || paymentStatus === 'completed';
  const serviceOrder = order?.fulfillment_method === 'service';
  const buyerOrderStatus = (() => {
    if (order?.restaurant_special && isPaid) {
      return { label: order.picked_up_at ? 'Redeemed' : 'Ordered', tone: 'bg-emerald-100 text-emerald-800' };
    }
    if (serviceOrder && ['paid', 'completed'].includes(paymentStatus)) {
      return { label: 'Service booked', tone: 'bg-emerald-100 text-emerald-800' };
    }
    if (fulfillmentStatus === 'delivered') return { label: 'Delivered', tone: 'bg-green-100 text-green-800' };
    if (fulfillmentStatus === 'shipped') return { label: 'Shipped', tone: 'bg-blue-100 text-blue-800' };
    if (fulfillmentStatus === 'processing') return { label: 'Preparing for shipment', tone: 'bg-amber-100 text-amber-800' };
    if (fulfillmentStatus === 'waiting_funds') return { label: 'Payment clearing', tone: 'bg-amber-100 text-amber-800' };
    if (fulfillmentStatus === 'manual_review') return { label: 'Order review', tone: 'bg-orange-100 text-orange-800' };
    if (paymentStatus === 'paid' || paymentStatus === 'completed' || paymentStatus === 'processing') {
      return { label: 'Order received', tone: 'bg-emerald-100 text-emerald-800' };
    }
    return { label: order?.status || 'Pending', tone: 'bg-gray-100 text-gray-800' };
  })();

  useEffect(() => {
    if (!rawOrderToken) {
      setError('No order ID provided');
      setLoading(false);
      return;
    }

    if (authLoading) {
      return;
    }

    loadOrder();
  }, [authLoading, orderId, rawOrderToken, session?.access_token]);

  useEffect(() => {
    if (!fromCheckout || paymentStatus !== 'paid' || !order || !order.buyer?.id || order.buyer.id !== profile?.id) return;
    trackShoppingEvent('purchase', order.items.map(item => ({
      productId: item.product_id,
      variantId: item.variant_id,
      price: item.price,
      quantity: item.quantity,
    })), order.currency, order.id);
  }, [fromCheckout, order, paymentStatus, profile?.id]);

  const loadOrder = async () => {
    setLoading(true);
    setError('');
    try {
      const accessToken = String(session?.access_token || '').trim();
      const params = new URLSearchParams();
      if (orderId) params.set('id', orderId);
      else params.set('providerOrderId', String(rawOrderToken || '').trim());

      const response = await fetch(`/api/order-details?${params.toString()}`, {
        method: 'GET',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      });
      if (!response.headers.get('content-type')?.includes('application/json')) {
        throw new Error('Order details are temporarily unavailable. Please retry; do not place another order.');
      }
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(String((payload as any)?.error || 'Failed to load order details'));
      }

      const loadedOrder = (payload as any)?.order;
      if (!loadedOrder?.id) throw new Error('Order not found');
      setOrder(loadedOrder as Order);
    } catch (err: any) {
      console.error('Error loading order:', err);
      setError(err instanceof Error ? err.message : 'Failed to load order details');
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadReceipt = () => {
    if (!order) return;
    downloadReceiptHtml({
      id: order.id,
      orderNumber: order.order_number,
      createdAt: order.created_at,
      billingEmail: order.billing_email,
      billingName: order.billing_name,
      shippingAddress: order.shipping_address,
      status: order.payment_status || order.status,
      paymentProvider: order.payment_provider,
      checkoutTest: order.checkout_test,
      totalAmount: orderTotal,
      taxAmount,
      platformOrderFee: order.platform_order_fee,
      processingAllowance: order.processing_allowance,
      shippingAmount: order.shipping_amount,
      feeSummary: order.fee_summary,
      items: order.items.map((item) => ({
        title: item.title,
        quantity: item.quantity,
        price: item.price,
        lineTotal: item.line_total,
      })),
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-amber-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading order details...</p>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="max-w-md w-full bg-white rounded-lg shadow-lg p-8 text-center">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <span className="text-3xl">❌</span>
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Unable to load order details</h2>
          <p className="text-gray-600 mb-6">{error || 'We couldn\'t find this order'}</p>
          <button onClick={loadOrder} className="mb-4 block w-full rounded-lg bg-slate-900 px-6 py-3 text-white">Retry order details</button>
          <button
            onClick={() => navigate('/')}
            className="px-6 py-3 bg-amber-500 text-white rounded-lg hover:bg-amber-600"
          >
            Return to Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 print:bg-white">
      {searchParams.get('review') === '1' && order.customer_review && <GoogleCustomerReview order={order.customer_review} />}
      <div className="max-w-3xl mx-auto">
        {/* Success Header */}
        <div className="bg-white rounded-lg shadow-lg p-8 mb-6 print:shadow-none">
          <div className="text-center mb-6">
            <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <CheckCircle className="w-12 h-12 text-green-600" />
            </div>
            <h1 className="text-3xl font-bold text-gray-900 mb-2">Order Confirmed!</h1>
            <p className="text-gray-600 text-lg">Thank you for your purchase</p>
          </div>

          {/* Order Number */}
          <div className="bg-amber-50 border-2 border-amber-200 rounded-lg p-4 mb-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 mb-1">Order Number</p>
                <p className="text-2xl font-bold text-gray-900">#{order.order_number || order.id.slice(0, 8).toUpperCase()}</p>
              </div>
              <Package className="w-12 h-12 text-amber-600" />
            </div>
          </div>

          {/* Confirmation Email */}
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
            <p className="text-sm text-blue-800">
              📧 Receipt email destination: <strong>{order.billing_email || 'the email used at checkout'}</strong>. If it does not arrive, you can still view this order in Shopper Account.
            </p>
          </div>

          {/* Order Details */}
          <div className="border-t border-gray-200 pt-6">
            <h2 className="text-xl font-bold text-gray-900 mb-4">Order Details</h2>
            {paymentProviderLabel(order.payment_provider) && <p className="mb-2 text-sm text-gray-700">
              Payment processor <strong>{paymentProviderLabel(order.payment_provider)}</strong>
            </p>}
            {order.checkout_test && <p className="mb-4 text-sm text-gray-600">Checkout test order. This receipt shows the amounts recorded for the test at the time of payment.</p>}
            
            {/* Items */}
            <div className="space-y-3 mb-6">
              {order.items.map((item) => (
                <div key={item.id} className="rounded-xl border border-gray-200 p-4">
                  <div className="flex flex-col gap-4 sm:flex-row">
                    <div className="h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-gray-100">
                      <img
                        src={resolveProductImageFromList(item.images, item.product_id || item.id)}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="flex-1">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <p className="font-medium text-gray-900">{item.title}</p>
                          {item.description ? <p className="mt-1 text-sm text-gray-600">{item.description}</p> : null}
                          <p className="mt-2 text-sm text-gray-600">Quantity: {item.quantity}</p>
                          {item.variant_label ? <p className="text-sm text-gray-600">Variant: {item.variant_label}</p> : null}
                          <div className="mt-2 space-y-1 text-xs text-gray-500">
                            {item.sku ? <p>SKU: {item.sku}</p> : null}
                            {item.variant_sku && item.variant_sku !== item.sku ? <p>Variant SKU: {item.variant_sku}</p> : null}
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-sm text-gray-500">Item price paid</p>
                          <p className="text-lg font-semibold text-gray-900">${Number(item.price || 0).toFixed(2)}</p>
                          <p className="mt-1 text-sm text-gray-600">Line total ${Number(item.line_total ?? item.price * item.quantity).toFixed(2)}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-3 rounded-lg bg-gray-50 p-3 text-sm text-gray-700 sm:grid-cols-2">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-gray-500">Seller</p>
                      <p className="font-medium text-gray-900">{sellerName}</p>
                      {sellerEmail ? <p>{sellerEmail}</p> : null}
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-wide text-gray-500">Buyer</p>
                      <p className="font-medium text-gray-900">{buyerName}</p>
                      {buyerEmail ? <p>{buyerEmail}</p> : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Total */}
            <div className="border-t-2 border-gray-200 pt-4">
              {([
                ['Beezio order fee', order.platform_order_fee],
                ['Payment processing allowance', order.processing_allowance],
                ['Shipping', order.shipping_amount],
              ] as const).map(([label, amount]) => amount == null ? null : <div key={label} className="mb-2 flex justify-between text-sm text-gray-700">
                <span>{label}</span><span>{receiptMoney(amount)}</span>
              </div>)}
              {taxAmount != null && <div className="mb-2 flex justify-between text-sm text-gray-700">
                <span>Sales tax</span><span>{receiptMoney(taxAmount)}</span>
              </div>}
              <div className="flex justify-between items-center">
                <span className="text-lg font-bold text-gray-900">Total Paid</span>
                <span className="text-2xl font-bold text-amber-600">${orderTotal.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {feeBreakdown && <details className="mt-6 rounded-lg border border-gray-200 p-4 text-gray-900">
            <summary className="cursor-pointer font-semibold">Business payment breakdown</summary>
            <p className="mt-2 text-xs text-gray-500">{receiptFeeNote}</p>
            <dl className="mt-3 space-y-2 text-sm">
              {feeBreakdown.rows.map(([label, amount]) => <div key={label} className="flex justify-between gap-3">
                <dt>{label}</dt><dd>{receiptMoney(amount)}</dd>
              </div>)}
            </dl>
            <p className="mt-3 text-xs text-gray-600">{feeBreakdown.platformFeeNote}</p>
          </details>}

          {/* Shipping Address */}
          <div className="border-t border-gray-200 mt-6 pt-6">
            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <h3 className="font-bold text-gray-900 mb-3">Purchased By</h3>
                <div className="text-gray-600">
                  <p className="font-medium text-gray-900">{buyerName}</p>
                  {buyerEmail ? <p>{buyerEmail}</p> : null}
                  {order?.buyer?.id ? <p className="text-xs text-gray-500 mt-2">Buyer ID: {order.buyer.id}</p> : null}
                </div>
              </div>
              <div>
                <h3 className="font-bold text-gray-900 mb-3">Sold By</h3>
                <div className="text-gray-600">
                  <p className="font-medium text-gray-900">{sellerName}</p>
                  {sellerEmail ? <p>{sellerEmail}</p> : null}
                  {order?.seller?.id ? <p className="text-xs text-gray-500 mt-2">Seller ID: {order.seller.id}</p> : null}
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-gray-200 mt-6 pt-6" hidden={order.restaurant_special || serviceOrder}>
            <h3 className="font-bold text-gray-900 mb-3">{order?.fulfillment_method === 'digital' ? 'Digital delivery' : order?.fulfillment_method === 'pickup' ? 'Local pickup' : 'Shipping Address'}</h3>
            {order?.fulfillment_method === 'digital' ? <p className="text-gray-600">No shipping address needed. Your files are available in Digital Delivery below.</p> : order?.fulfillment_method === 'pickup' ? (
              <p className="text-gray-600">
                {order.picked_up_at ? 'Pickup confirmed.' : `Arrange pickup with the seller in ${order.pickup_location?.state || ''} ${order.pickup_location?.zip || ''}.`}
              </p>
            ) :
            <div className="text-gray-600">
              <p className="font-medium">{buyerName}</p>
              <p>{shippingAddress?.address || 'Address unavailable'}</p>
              {shippingAddress?.address2 && <p>{shippingAddress.address2}</p>}
              {shippingCityStateZip && <p>{shippingCityStateZip}</p>}
              {shippingAddress?.country && <p>{shippingAddress.country}</p>}
            </div>}
          </div>

          {/* Order Status */}
          <div className="border-t border-gray-200 mt-6 pt-6">
            <h3 className="font-bold text-gray-900 mb-3">Order Status</h3>
            <div className="flex items-center gap-2">
              <span className={`px-3 py-1 rounded-full text-sm font-medium ${buyerOrderStatus.tone}`}>{buyerOrderStatus.label}</span>
              <span className="text-sm text-gray-600">
                � Placed on {new Date(order.created_at).toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric'
                })}
              </span>
            </div>
            {isPaid && order.fulfillment_method === 'shipping' && (
              <div className="mt-2 text-sm text-gray-600">Payment confirmed. Fulfillment updates will appear here as the seller ships the order.</div>
            )}
            {order.tracking_number && (
              <div className="mt-2 text-sm text-gray-600">
                Tracking: <span className="font-medium text-gray-900">{order.tracking_number}</span>
                {order.tracking_url ? (
                  <>
                    {' '}�{' '}
                    <a href={order.tracking_url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline hover:text-blue-700">
                      Track Package
                    </a>
                  </>
                ) : null}
              </div>
            )}
          </div>

        {order.restaurant_window && <p className="my-3 rounded-lg border p-3 text-sm">
          Redemption window {formatRestaurantWindow(order.restaurant_window.starts_at, order.restaurant_window.ends_at)}
        </p>}
        {order.restaurant_special && isPaid && <RestaurantSpecialVouchers key={order.id} orderId={order.id} />}
        {serviceOrder && order?.id && <Link className="my-4 inline-flex rounded-lg bg-gray-900 px-4 py-3 font-semibold text-white"
          to={'/orders/service/' + order.id}>View appointment and service photos</Link>}
        {user && order?.id && !serviceOrder && !order.restaurant_special && (
          <div className="mb-6">
            <DigitalDownloadPanel orderId={order.id} />
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-4 mb-6 print:hidden">
          <button
            onClick={handlePrint}
            className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-white border-2 border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 font-medium"
          >
            <Printer className="w-5 h-5" />
            Print Receipt
          </button>

          <button
            onClick={handleDownloadReceipt}
            className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-white border-2 border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 font-medium"
          >
            <Download className="w-5 h-5" />
            Download Receipt
          </button>
          
          {user && (
            <button
              onClick={() => navigate('/account?tab=orders')}
              className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-amber-500 text-white rounded-lg hover:bg-amber-600 font-medium"
            >
              View Buyer Orders
              <ArrowRight className="w-5 h-5" />
            </button>
          )}
          
          {!user && (
            <button
              onClick={() => navigate('/')}
              className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-amber-500 text-white rounded-lg hover:bg-amber-600 font-medium"
            >
              Continue Shopping
              <ArrowRight className="w-5 h-5" />
            </button>
          )}
        </div>

        </div>

        {isAffiliate && (
          <div className="rounded-lg border border-amber-200 bg-white p-6 mb-6 shadow print:hidden">
            <h3 className="text-xl font-bold text-gray-900">Share through your business account</h3>
            <div className="mt-5 space-y-4">
              {profile?.id && (
                <div className="border border-gray-200 rounded-xl p-4">
                  <div className="font-semibold text-gray-900">Your storefront</div>
                  <div className="mt-2">
                    <AffiliateShareWidget
                      type="store"
                      targetId={profile.id}
                      targetPath={`/partner/${profile.id}`}
                      title="My Beezio storefront"
                    />
                  </div>
                </div>
              )}

              {purchasedProductIds.length > 0 && (
                <div className="border border-gray-200 rounded-xl p-4">
                  <div className="font-semibold text-gray-900">Share what you bought</div>
                  <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                    {purchasedProductIds.map((pid) => {
                      const item = order.items.find((i) => i.product_id === pid);
                      const title = item?.title || 'Product';
                      return (
                        <div key={pid} className="border border-gray-200 rounded-xl p-3">
                          <div className="text-sm font-semibold text-gray-900">{title}</div>
                          <div className="mt-2">
                            <AffiliateShareWidget type="product" targetId={pid} targetPath={`/product/${pid}`} title={title} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* What's Next */}
        <div className="bg-white rounded-lg shadow p-6 print:hidden">
          <h3 className="font-bold text-gray-900 mb-4">What's Next?</h3>
          <ul className="space-y-3">
            <li className="flex items-start gap-3">
              <span className="flex-shrink-0 w-6 h-6 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center text-sm font-bold">1</span>
              <div>
                <p className="font-medium text-gray-900">Order Processing</p>
                <p className="text-sm text-gray-600">Your order is being prepared by the seller</p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex-shrink-0 w-6 h-6 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center text-sm font-bold">2</span>
              <div>
                <p className="font-medium text-gray-900">Shipping Notification</p>
                <p className="text-sm text-gray-600">You'll receive tracking info when your order ships</p>
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex-shrink-0 w-6 h-6 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center text-sm font-bold">3</span>
              <div>
                <p className="font-medium text-gray-900">Delivery</p>
                <p className="text-sm text-gray-600">Your items will arrive at your doorstep</p>
              </div>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
