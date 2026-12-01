import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ProductForm from '../components/ProductForm';

const SellerProductFormPage: React.FC = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const restaurantPickup = import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true' &&
    params.get('offer') === 'restaurant-pickup';

  const serviceOffer = import.meta.env.VITE_BEEZIO_SERVICE_BOOKINGS === 'true' && params.get('offer') === 'service';
  const directDealOffer = params.get('offer') === 'direct-deal';
  return (
    <div className="min-h-screen bg-[#faf9f5] py-4 sm:py-6">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <button
          onClick={() => navigate('/business?tab=products')}
          className="mb-4 flex min-h-11 items-center font-semibold text-slate-700 hover:text-gray-900"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to products
        </button>

        {restaurantPickup && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-white p-4">
            <h1 className="text-xl font-bold">Add a restaurant special</h1>
            <p className="mt-2 text-sm text-slate-700">
              Describe what’s included, when the special is available, and how customers redeem it. Each paid meal gets a one-time QR voucher.
              Set an affiliate commission if you want affiliates to share the offer.
            </p>
          </div>
        )}
        {serviceOffer && <div className="mb-4 rounded-xl border border-amber-300 bg-white p-4">
          <h1 className="text-xl font-bold">Add a service tier</h1>
          <p>Give the service a specific title and describe what’s included. After saving, add appointment times under Manage Services.</p>
        </div>}
        {directDealOffer && <div className="mb-4 rounded-xl border border-amber-300 bg-white p-4">
          <h1 className="text-xl font-bold">Create a Direct Deal</h1>
          <p>Set the seller ask for your deal, then review the customer price before publishing.</p>
        </div>}
        <ProductForm
          directDealOffer={directDealOffer}
          serviceOffer={serviceOffer}
          key={serviceOffer ? 'service' : restaurantPickup ? 'restaurant-pickup' : directDealOffer ? 'direct-deal' : 'product'}
          restaurantPickup={restaurantPickup}
          onSuccess={() => navigate(serviceOffer ? '/business/services' : '/business?section=seller&tab=products')}
          onCancel={() => navigate('/business?tab=products')}
        />
      </div>
    </div>
  );
};

export default SellerProductFormPage;
