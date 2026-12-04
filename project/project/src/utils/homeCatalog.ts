import { shoppingCategory } from "./shoppingCategory";
import { isPublicStoreProduct } from '../../shared/publicProductVisibility';
import { isPublicTestProduct } from '../../shared/publicProductVisibility';
import { getBuyerFacingProductPrice } from "./buyerPrice";
import { getAffiliateAmount, resolveAffiliateCommission } from "./pricing";
import { normalizeProductImages } from "./imageHelpers";

export interface HomeProduct {
  id: string;
  title: string;
  price: number;
  image: string | null;
  seller: string;
  seller_id?: string;
  created_at?: string;
  category: string;
  available: boolean;
  sellerAmount: number;
  affiliateAmount: number;
  businessLocation?: { city: string; state: string; zip?: string };
}

export function prepareHomeProducts(rows: any[]): HomeProduct[] {
  const seen = new Set<string>();
  return rows
    .filter((row) => {
      const status = String(row?.status || "").toLowerCase();
      if (
        !isPublicStoreProduct(row) ||
        !row?.id ||
        isPublicTestProduct(row) ||
        seen.has(String(row.id)) ||
        !row.title ||
        row.pickup_mode === 'pickup' || row.restaurant_special || row.service_details ||
        (row.fulfillment && !['shipping', 'both', 'digital'].includes(row.fulfillment.kind)) ||
        row.catalog_preview ||
        row.is_active === false ||
        ["draft", "archived", "store_only"].includes(status)
      )
        return false;
      const price = getBuyerFacingProductPrice(row);
      if (!(price > 0) || !Number.isFinite(price)) return false;
      seen.add(String(row.id));
      return true;
    })
    .map((row) => {
      const stock = row.stock_quantity ?? row.total_inventory;
      const knownStock =
        stock != null &&
        String(stock).trim() !== "" &&
        Number.isFinite(Number(stock));
      const backorder =
        String(row.dropship_provider || "")
          .toLowerCase()
          .includes("cj") ||
        String(row.lineage || "")
          .toUpperCase()
          .includes("CJ");
      const available =
        backorder ||
        row.track_inventory === false ||
        (knownStock
          ? Number(stock) > 0
          : !(row.track_inventory === true && row.in_stock === false));
      const sellerAmount = Number(row.seller_ask ?? row.seller_amount ?? row.seller_ask_price ?? 0);
      const commission = resolveAffiliateCommission(row);
      const affiliateAmount = row.affiliate_enabled === false ? 0 : getAffiliateAmount(
        sellerAmount || getBuyerFacingProductPrice(row),
        commission.type,
        commission.value,
      );
      return {
        sellerAmount,
        affiliateAmount,
        businessLocation: row.local_seller_type === 'business' ? row.business_location : undefined,
        id: String(row.id),
        title: String(row.title),
        price: getBuyerFacingProductPrice(row),
        image:
          normalizeProductImages(
            Array.isArray(row.images)
              ? row.images.length
                ? row.images
                : row.primary_image_url || row.image_url
              : row.images || row.primary_image_url || row.image_url,
          )[0] || null,
        seller: String(row.profiles?.full_name || "Independent seller"),
        seller_id: row.seller_id,
        created_at: row.created_at,
        category: shoppingCategory(String(row.title), String(row.category_name || row.category || "")) || "More Finds",
        available,
      };
    })
    .sort((a, b) => Number(b.available) - Number(a.available));
}
