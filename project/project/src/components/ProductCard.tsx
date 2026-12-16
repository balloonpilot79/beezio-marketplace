import { isPublicStoreProduct } from '../../shared/publicProductVisibility';
import React from 'react';
import { useLocation } from 'react-router-dom';
import ProductCardCanonical from './ProductCardCanonical';
import ProductPromoterCountBadge from './ProductPromoterCountBadge';
import type { CanonicalProductCardProduct } from './ProductCardCanonical';

interface ProductCardProps {
  product: CanonicalProductCardProduct;
  viewMode: 'grid' | 'list';
  affiliateRef?: string | null;
  affiliateUid?: string | null;
  compact?: boolean;
  phoneShopper?: boolean;
  businessView?: boolean;
  locationLabel?: string;
  photoFirst?: boolean;
}

const ProductCard: React.FC<ProductCardProps> = ({ product, viewMode, affiliateRef, affiliateUid, compact = false, businessView = false, phoneShopper = false, locationLabel, photoFirst }) => {
  const location = useLocation();
  const uid = affiliateUid ?? new URLSearchParams(location.search).get('uid');

  if (!isPublicStoreProduct(product)) return null;

  return (
    <div className="relative" data-discovery-product={product.id}>
      <ProductCardCanonical
        product={product}
        viewMode={viewMode}
        affiliateRef={affiliateRef}
        affiliateUid={uid}
        compact={compact}
        phoneShopper={phoneShopper}
        photoFirst={photoFirst}
        businessView={businessView}
        promoterBadge={<ProductPromoterCountBadge productId={String(product?.id || '')} />}
      />
      {locationLabel && <p className="mt-1 px-1 text-xs font-medium text-slate-600">{locationLabel}</p>}
    </div>
  );
};

export default ProductCard;
