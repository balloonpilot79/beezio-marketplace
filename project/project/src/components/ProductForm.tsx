import { MARKETPLACE_ITEM_PRICING_V4, marketplaceV4AdvertisedUnitCents, marketplaceV4PlatformFeeCents, quoteMarketplaceV4Purchase } from '../../shared/marketplaceOrderV4';
import { MARKETPLACE_ITEM_PRICING_COPY, MARKETPLACE_ITEM_PRICING_V2, marketplaceAdvertisedItemPriceV2, marketplaceItemFeeCents } from '../../shared/marketplaceSaleV2';
import { MARKETPLACE_PROCESSING_RATE, MARKETPLACE_PROCESSING_FIXED_USD } from '../../shared/customerPrice';
import { DIGITAL_COMMERCE_ENABLED, DIGITAL_COMMERCE_PAUSED, isDigitalCommercePaused } from '../../shared/digitalCommerce';
import { readBusinessDirectoryListing } from '../../shared/businessDirectoryListing';
import { normalizeUsState } from '../utils/locationMatching';
import { productMarketChoices, readProductDistributionScope, type ProductDistributionScope } from '../../shared/marketplaceDistribution';
import { isShowcaseOnlyProduct, listingModeTags, SHOWCASE_ONLY_TAG } from '../../shared/productListingMode';
import { DIRECT_DEAL_TAG } from '../../shared/marketplaceOffers';
import { parseRestaurantWindow, toLocalWindowInput } from '../../shared/restaurantWindow';
import { parseServiceDetails, serviceKinds, servicePricing, type ServiceFunding, type ServiceKind } from '../../shared/serviceBookings';
import { uploadPrivateDigitalFile } from '../services/digitalUpload';
import type { PickupMode } from '../../shared/vendorPickup';
import { ITEM_CONDITIONS, MERCHANDISE_TYPES } from '../../shared/vendorListing';
import { validateProductTerms } from '../utils/productTerms';
import { getCombinedShippingPolicy } from '../../shared/combinedShipping';
import { DIGITAL_ACCEPT, DIGITAL_MAX_BYTES, DIGITAL_RETURN_POLICY } from '../../shared/digitalPolicy';
import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { supabase } from '../lib/supabase';
import { ensureSellerProductInOrder } from '../utils/sellerProductOrder';
import ImageUpload from './ImageUpload';
import ImageGallery from './ImageGallery';
import { PricingBreakdown } from '../lib/pricing';
import { callGPT } from '../lib/gptClient';
import { useNavigate, useParams } from 'react-router-dom';
import { normalizeMoneyInput } from '../utils/pricing';
import { resolveProfileIdForUser } from '../utils/resolveProfileId';
import { calculatePricing, MIN_AFFILIATE_PAYOUT, TAX_RATE } from '../lib/pricing';
import { getAdminOnlyLowPriceMessage, isAdminUser } from '../utils/adminPricePolicy';
import { isTestItemTitle } from '../../shared/testItemPricing';
import { getNormalizedAccountRoles, isBuyerOnlyAccount } from '../utils/accountRoles';
import { isProductPlaceholder, normalizeProductVideos, PRODUCT_PLACEHOLDER_IMAGE } from '../utils/imageHelpers';
import { evaluateListingGuardrails } from '../utils/listingGuardrails';
import { resolveStableProductSubmissionId } from '../utils/productSubmissionId';

interface ProductFormProps {
  onSuccess?: () => void;
  onCancel?: () => void;
  editMode?: boolean;
  restaurantPickup?: boolean;
  serviceOffer?: boolean;
  directDealOffer?: boolean;
  localListing?: boolean;
  product?: {
    title: string;
    description: string;
    images: string[];
    videos?: string[];
    shipping_options?: Array<Record<string, unknown>> | null;
    category_id: string;
    stock_quantity: number;
    is_subscription: boolean;
    subscription_interval: string;
    requires_shipping: boolean;
    shipping_price?: number;
    shipping_cost?: number;
    base_weight_oz?: number;
    package_length_in?: number;
    package_width_in?: number;
    package_height_in?: number;
  };
}

type AdminUrlImportSeed = {
  version: number;
  manualEntry?: boolean;
  supplierName?: string;
  importedAt: string;
  sourceUrl: string;
  sourcePlatform: string;
  title: string;
  description: string;
  brand: string | null;
  sku: string | null;
  currency: string;
  images: string[];
  wholesalePrice: number;
  markupType: 'percent' | 'flat';
  markupValue: number;
  sellerAmount: number;
  affiliateType: 'percentage' | 'flat_rate';
  affiliateValue: number;
  storefrontId: string;
  storefrontName: string;
  variants: Array<{
    name: string;
    sku: string | null;
    wholesalePrice: number | null;
    available: boolean | null;
    inventory: number | null;
    image: string | null;
    options: Record<string, string>;
  }>;
  warnings: string[];
};

const normalizeCategoryToken = (value: unknown) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const isDigitalCategoryOption = (category: { id?: string; name?: string }) => {
  const idToken = normalizeCategoryToken(category.id);
  const nameToken = normalizeCategoryToken(category.name);
  return idToken === 'digital-products' || nameToken === 'digital-products';
};

const DIGITAL_RETURN_POLICY_DEFAULT =
  DIGITAL_RETURN_POLICY;

const DIGITAL_CATEGORY_FALLBACK = { id: 'digital-products', name: 'Digital Products' };

const ProductForm: React.FC<ProductFormProps> = ({ onSuccess, onCancel, editMode, product, restaurantPickup = false, serviceOffer = false, directDealOffer = false, localListing = false }) => {
  const { user, profile, userRoles, currentRole, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { id: routeProductId } = useParams<{ id?: string }>();
  const MAX_IMAGES = 10;
  const MAX_VIDEOS = 3;
  const PRODUCT_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'];
  const showLegacyInlineAlerts = false;
  const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const looksLikeUuid = (value: unknown): value is string => {
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (!trimmed) return false;
    return UUID_REGEX.test(trimmed);
  };
  const extractMissingColumnName = (message: string): string | null => {
    const match = message.match(/Could not find the ['"]([^'"]+)['"] column/i);
    if (match?.[1]) return match[1];
    const match2 = message.match(/column ['"]?([a-zA-Z0-9_]+)['"]? does not exist/i);
    if (match2?.[1]) return match2[1];
    return null;
  };
  const isSellerIdError = (err: any): boolean => {
    const code = String(err?.code || '');
    const message = String(err?.message || '').toLowerCase();
    return (
      code === '23503' || // foreign key violation
      code === '22P02' || // invalid input syntax (uuid)
      message.includes('seller_id') ||
      message.includes('foreign key')
    );
  };
  const forceMarketplaceListing = async (productId: string) => {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) return;
      await fetch('/.netlify/functions/seller-activate-product', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ product_id: productId }),
      });
    } catch {
      // non-fatal
    }
  };

  const buildSingleShippingOption = (
    shippingPrice: number,
    includeInPrice: boolean = true
  ): Array<{ name: string; cost: number; estimated_days: string; processing_time?: string; shipping_policy?: string; return_policy?: string; origin_country?: string; origin_label?: string; included_in_price?: boolean; seller_shipping_cost?: number; bundle_shipping?: boolean; additional_item_cost?: number | string }> => [{
    name: 'Standard shipping',
    cost: includeInPrice ? 0 : Math.max(0, shippingPrice),
    estimated_days: '',
    ...(includeInPrice ? { included_in_price: true, seller_shipping_cost: Math.max(0, shippingPrice) } : {}),
  }];

  const getShippingIncludedState = (raw: any): boolean => {
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch {
        raw = null;
      }
    }
    if (!Array.isArray(raw) || raw.length === 0) return true;
    // Beezio physical products always advertise free shipping. Legacy paid
    // options are interpreted as the seller's supplier-shipping reserve.
    return true;
  };

  const getStoredShippingAmount = (raw: any, fallback: number): number => {
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch {
        raw = null;
      }
    }
    if (!Array.isArray(raw) || raw.length === 0) return fallback;
    const stored = Number(raw[0]?.seller_shipping_cost);
    return Number.isFinite(stored) ? stored : fallback;
  };

  const normalizeShippingOptions = (
    raw: any,
    shippingPrice: number,
    includeInPrice: boolean = true
  ): Array<{ name: string; cost: number; estimated_days: string; processing_time?: string; shipping_policy?: string; return_policy?: string; origin_country?: string; origin_label?: string; included_in_price?: boolean; seller_shipping_cost?: number; bundle_shipping?: boolean; additional_item_cost?: number | string }> => {
    let options: any = raw;

    if (typeof options === 'string') {
      try {
        options = JSON.parse(options);
      } catch {
        options = null;
      }
    }

    if (!Array.isArray(options)) {
      return buildSingleShippingOption(shippingPrice, includeInPrice);
    }

    const normalized = options
      .map((option: any, index: number) => {
        const name = String(option?.name ?? option?.title ?? (index === 0 ? 'Standard Shipping' : 'Shipping'));
        const estimatedDays = String(option?.estimated_days ?? option?.days ?? option?.estimatedDays ?? '');
        const costRaw = option?.cost ?? option?.price ?? option?.shipping_price ?? option?.shippingPrice;
        const cost = Number.isFinite(Number(costRaw)) ? Number(costRaw) : 0;
        return {
          name,
          estimated_days: estimatedDays,
          cost,
        };
      })
      .filter((o: any) => (o?.name || '').trim().length > 0);

    if (normalized.length === 0) {
      return buildSingleShippingOption(shippingPrice, includeInPrice);
    }

    const paidOption = normalized.find((option) => (option.cost ?? 0) > 0);
    const effectiveCost =
      Number.isFinite(shippingPrice) && shippingPrice > 0
        ? shippingPrice
        : Number(paidOption?.cost ?? normalized[0]?.cost ?? 0) || 0;

    const option = buildSingleShippingOption(effectiveCost, includeInPrice)[0] as any;
    if (includeInPrice) {
      option.included_in_price = true;
      option.seller_shipping_cost = effectiveCost;
    }
    const savedBundle = options[0];
    option.estimated_days = normalized[0].estimated_days.trim();
    for (const field of ['processing_time', 'origin_country', 'origin_label', 'shipping_policy', 'return_policy']) {
      if (typeof savedBundle?.[field] === 'string') option[field] = savedBundle[field].trim();
    }
    if (savedBundle?.bundle_shipping === true) {
      option.bundle_shipping = true;
      option.additional_item_cost = savedBundle.additional_item_cost;
    }
    return [option];
  };
  const pickupEnabled = import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true';
  const [isRestaurantSpecial, setIsRestaurantSpecial] = useState(restaurantPickup);
  const [mealWindow, setMealWindow] = useState({ startsAt: '', endsAt: '', capacity: 1 });
  const [isService, setIsService] = useState(serviceOffer);
  const [serviceKind, setServiceKind] = useState<ServiceKind>('other');
  const [serviceFunding, setServiceFunding] = useState<ServiceFunding>('buyer_price');
  const [serviceZips, setServiceZips] = useState('');
  const [serviceTerms, setServiceTerms] = useState('');
  const [confirmedServicePrice, setConfirmedServicePrice] = useState('');
  const [localCity, setLocalCity] = useState('');
  const [isLocalListing, setIsLocalListing] = useState(localListing);
  const [localStandalone, setLocalStandalone] = useState(true);
  const [hasBusinessPage, setHasBusinessPage] = useState(false);
  const [pickupMode, setPickupMode] = useState<PickupMode>(pickupEnabled && (restaurantPickup || localListing) ? 'pickup' : 'shipping');
  const [pickupState, setPickupState] = useState('');
  const [pickupZip, setPickupZip] = useState('');
  const [managedStock, setManagedStock] = useState(false);
  const [adjustingStock, setAdjustingStock] = useState(false);
  const [itemCondition, setItemCondition] = useState('');
  const [conditionNotes, setConditionNotes] = useState('');
  const [merchandiseType, setMerchandiseType] = useState('');
  const [directMarketplace, setDirectMarketplace] = useState(true);
  const [listingMode, setListingMode] = useState<'sell' | 'showcase' | 'legacy'>('sell');
  const [distributionScope, setDistributionScope] = useState<ProductDistributionScope | null>(null);
  const [directDeal, setDirectDeal] = useState(directDealOffer);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [storedCategory, setStoredCategory] = useState('');
  const [acceptedListingContactPolicy, setAcceptedListingContactPolicy] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [digitalUploadLoading, setDigitalUploadLoading] = useState(false);
  const [digitalUploadProgress,setDigitalUploadProgress]=useState('');
  const [showStickyAlert, setShowStickyAlert] = useState(false);
  const [pricingBreakdown, setPricingBreakdown] = useState<PricingBreakdown | null>(null);
  const [pricingSeed, setPricingSeed] = useState<{
    supplierCost: number;
    sellerMarkup: number;
    affiliateAmount: number;
  }>({
    supplierCost: 0,
    sellerMarkup: 0,
    affiliateAmount: 0,
  });
  const [aiLoading, setAiLoading] = useState(false);
  const normalizedAccountRoles = getNormalizedAccountRoles(userRoles, profile?.primary_role, profile?.role, currentRole);
  const buyerOnlyAccount = Boolean(user && isBuyerOnlyAccount(normalizedAccountRoles));




  const [formData, setFormData] = useState({
    title: product?.title || '',
    description: product?.description || '',
    images: product?.images || [],
    videos: product?.videos || [],
    tags: [] as string[],
    category_id: product?.category_id || '',
    stock_quantity: product?.stock_quantity ?? 1,
    is_subscription: product?.is_subscription || false,
    subscription_interval: product?.subscription_interval || '',
    affiliate_enabled: (restaurantPickup || serviceOffer) && !directDealOffer && !localListing,
    shipping_options: normalizeShippingOptions(product?.shipping_options, product?.shipping_price ?? (product as any)?.shipping_cost ?? 0, true),
    requires_shipping: product?.requires_shipping !== false,
    shipping_price: product?.shipping_price ?? (product as any)?.shipping_cost ?? 0,
    shipping_included_in_price: true,
    base_weight_oz: Number((product as any)?.base_weight_oz || 0) || 0,
    package_length_in: Number((product as any)?.package_length_in || 0) || 0,
    package_width_in: Number((product as any)?.package_width_in || 0) || 0,
    package_height_in: Number((product as any)?.package_height_in || 0) || 0,
    is_digital: (product as any)?.is_digital === true,
    digital_download_bucket: (product as any)?.digital_download_bucket || '',
    digital_download_path: (product as any)?.digital_download_path || '',
    digital_download_filename: (product as any)?.digital_download_filename || '',
    digital_download_content_type: (product as any)?.digital_download_content_type || '',
    digital_download_file_size: Number((product as any)?.digital_download_file_size || 0) || 0,
    digital_download_limit: Math.max(1, Number((product as any)?.digital_download_limit || 5)),
    digital_download_instructions: (product as any)?.digital_download_instructions || '',
    digital_return_policy_notice: (product as any)?.digital_return_policy_notice || DIGITAL_RETURN_POLICY_DEFAULT,
  });
  const [adminUrlImport, setAdminUrlImport] = useState<AdminUrlImportSeed | null>(null);

  const [variantConfig, setVariantConfig] = useState<{
    enabled: boolean;
    sizes: string[];
    colors: string[];
    customSize: string;
    customColor: string;
  }>({
    enabled: false,
    sizes: [],
    colors: [],
    customSize: '',
    customColor: '',
  });

  const offersListingChoice = !isService && !isRestaurantSpecial && !isLocalListing && !directDealOffer && !formData.is_subscription && !formData.is_digital && !adminUrlImport;
  const showcaseOnly = offersListingChoice && listingMode === 'showcase';
  const [savedItemPricingV2, setSavedItemPricingV2] = useState(false);
  const [itemPricingConsent, setItemPricingConsent] = useState(false);
  const [savedOrderPricingV4, setSavedOrderPricingV4] = useState(false);
  const [orderPricingV4Consent, setOrderPricingV4Consent] = useState(false);
  const [savedHasVariants, setSavedHasVariants] = useState(false);
  const supportsItemPricingV2 = !isService && !isRestaurantSpecial && !formData.is_digital &&
    !formData.is_subscription && !isTestItemTitle(formData.title) && !adminUrlImport &&
    !variantConfig.enabled && !savedHasVariants && (pickupMode === 'shipping' || pickupMode === 'pickup');
  const canSelectItemPricingV2 = import.meta.env.VITE_MARKETPLACE_ITEM_PRICING_V2 === 'true' && supportsItemPricingV2;
  const canSelectOrderPricingV4 = import.meta.env.VITE_MARKETPLACE_ORDER_PRICING_V4 === 'true' && canSelectItemPricingV2;
  const useOrderPricingV4 = savedOrderPricingV4 || (canSelectOrderPricingV4 && orderPricingV4Consent);
  const useItemPricingV2 = useOrderPricingV4 || savedItemPricingV2 || (canSelectItemPricingV2 && itemPricingConsent);

  const serviceAmountCents = Math.round((pricingSeed.supplierCost + pricingSeed.sellerMarkup) * 100);
  const serviceCommissionCents = formData.affiliate_enabled ? Math.round(pricingSeed.affiliateAmount * 100) : 0;
  const serviceQuote = servicePricing(serviceAmountCents, serviceCommissionCents, serviceFunding);
  const servicePriceKey = [serviceAmountCents, serviceCommissionCents, serviceFunding].join(':');
  useEffect(() => {
    const sellerPayout = isService ? (serviceQuote?.sellerCents || 0) / 100 : pricingSeed.supplierCost + pricingSeed.sellerMarkup;
    if (sellerPayout <= 0) {
      setPricingBreakdown(null);
      return;
    }

    const nextBreakdown = calculatePricing({
      supplierCost: isService ? 0 : pricingSeed.supplierCost,
      sellerMarkup: isService ? sellerPayout : pricingSeed.sellerMarkup,
      sellerDesiredAmount: sellerPayout,
      affiliateRate: formData.affiliate_enabled ? pricingSeed.affiliateAmount : 0,
      affiliateType: 'flat_rate',
      shippingIncludedAmount: !isService && !isRestaurantSpecial && !isLocalListing && (formData as any).shipping_included_in_price ? Number(formData.shipping_price) || 0 : 0,
      referralRate: 0,
      platformFeeRate: undefined,
      testItem: isTestItemTitle(formData.title),
    });

    if (useOrderPricingV4) {
      const askCents = Math.round(sellerPayout * 100);
      const shippingCents = isLocalListing || pickupMode === 'pickup' ? 0 : Math.round(Math.max(0, Number(formData.shipping_price) || 0) * 100);
      const platformFeeCents = marketplaceV4PlatformFeeCents(askCents);
      const advertisedQuote = quoteMarketplaceV4Purchase({items:[{askCents,quantity:1}],shippingCents:0,taxCents:0});
      const estimatedTaxCents = Math.round((askCents + platformFeeCents + shippingCents) * TAX_RATE);
      const estimatedQuote = quoteMarketplaceV4Purchase({items:[{askCents,quantity:1}],shippingCents,taxCents:estimatedTaxCents});
      setPricingBreakdown({
        ...nextBreakdown, listingPrice:(advertisedQuote.totalCents + shippingCents)/100, shippingIncludedAmount:shippingCents/100,
        taxAmount:estimatedTaxCents/100, estimatedCheckoutTotal:estimatedQuote.totalCents/100,
        sellerPayableAmount:(askCents+shippingCents)/100, platformFee:platformFeeCents/100,
        processingFee:advertisedQuote.processingAllowanceCents/100, referralAmount:0,influencerPerSlot:0,
      });
    } else if (useItemPricingV2) {
      const askCents = Math.round(sellerPayout * 100);
      const quote = marketplaceAdvertisedItemPriceV2({
        itemPriceCents: askCents,
        processingAllowanceBasisPoints: Math.round(MARKETPLACE_PROCESSING_RATE * 10_000),
        processingAllowanceFixedCents: Math.round(MARKETPLACE_PROCESSING_FIXED_USD * 100),
      });
      const shipping = isLocalListing || pickupMode === 'pickup' ? 0 : Math.max(0, Number(formData.shipping_price) || 0);
      const listingPrice = (quote.advertisedItemPriceCents + Math.round(shipping * 100)) / 100;
      const tax = Math.round(listingPrice * TAX_RATE * 100) / 100;
      setPricingBreakdown({
        ...nextBreakdown, listingPrice, shippingIncludedAmount: shipping, taxAmount: tax,
        estimatedCheckoutTotal: Math.round((listingPrice + tax) * 100) / 100,
        sellerPayableAmount: Math.round((sellerPayout + shipping) * 100) / 100,
        platformFee: marketplaceItemFeeCents(askCents) / 100, processingFee: quote.processingAllowanceCents / 100,
        referralAmount: 0, influencerPerSlot: 0,
      });
    } else {
      setPricingBreakdown(nextBreakdown);
    }
  }, [formData.affiliate_enabled, formData.shipping_included_in_price, formData.shipping_price, formData.title, pricingSeed, isRestaurantSpecial, isService, isLocalListing, serviceQuote?.sellerCents, useItemPricingV2, useOrderPricingV4, pickupMode]);

  // Use hard navigation from success CTAs to avoid rare router state stalls after save.
  const goTo = (path: string) => {
    window.location.assign(path);
  };

  const updateManualImportPricing = (patch: Partial<Pick<AdminUrlImportSeed, 'wholesalePrice' | 'markupType' | 'markupValue'>>) => {
    if (!adminUrlImport?.manualEntry) return;
    const next = { ...adminUrlImport, ...patch };
    const wholesale = Math.max(0, Number(next.wholesalePrice || 0));
    const markup = Math.max(0, Number(next.markupValue || 0));
    const sellerAmount = Math.round((
      next.markupType === 'percent'
        ? wholesale * (1 + markup / 100)
        : wholesale + markup
    ) * 100) / 100;
    setAdminUrlImport({ ...next, sellerAmount });
    setPricingSeed((current) => ({
      ...current,
      supplierCost: wholesale,
      sellerMarkup: Math.max(0, sellerAmount - wholesale),
    }));
  };
  const resetForm = () => {
    setDistributionScope(null);
    setFormData({
      title: '',
      description: '',
      images: [],
      videos: [],
      tags: [],
      category_id: '',
      stock_quantity: 1,
      is_subscription: false,
      subscription_interval: '',
      affiliate_enabled: (restaurantPickup || serviceOffer) && !directDealOffer && !localListing,
      shipping_options: buildSingleShippingOption(0, true),
      requires_shipping: true,
      shipping_price: 0,
      shipping_included_in_price: true,
      base_weight_oz: 0,
      package_length_in: 0,
      package_width_in: 0,
      package_height_in: 0,
      is_digital: false,
      digital_download_bucket: '',
      digital_download_path: '',
      digital_download_filename: '',
      digital_download_content_type: '',
      digital_download_file_size: 0,
      digital_download_limit: 5,
      digital_download_instructions: '',
      digital_return_policy_notice: DIGITAL_RETURN_POLICY_DEFAULT,
    });
    setPricingBreakdown(null);
    setPricingSeed({
      supplierCost: 0,
      sellerMarkup: 0,
      affiliateAmount: 0,
    });
    setProductImages([]);
    setAdminUrlImport(null);
    setAcceptedListingContactPolicy(false);
    setCurrentProductId(null);
    setCreatedProductId(null);
    setCreatedMarketplaceStatus(null);
    createProductIdRef.current = null;
  };

  const generateCopyWithAI = async () => {
    setAiLoading(true);
    try {
      const prompt = `Write a concise product title, 3 short bullet features, and 8-12 tags for an ecommerce listing. Return as JSON with keys title, bullets (array), tags (array). Use the details:\nTitle: ${formData.title}\nDescription: ${formData.description}\nCategory: ${formData.category_id || 'Uncategorized'}`;
      const reply = await callGPT({
        mode: 'product_copy',
        messages: [{ role: 'user', content: prompt }],
      });
      const parsed = JSON.parse(reply);
      if (parsed.title) handleInputChange('title', parsed.title);
      if (Array.isArray(parsed.bullets)) {
        handleInputChange('description', parsed.bullets.join(' • ') + (formData.description ? `\n\n${formData.description}` : ''));
      }
      if (Array.isArray(parsed.tags)) {
        setFormData(prev => ({ ...prev, tags: parsed.tags.map((t: any) => String(t)) }));
      }
    } catch (err: any) {
      alert(`AI copy generation failed: ${err.message || err}`);
    } finally {
      setAiLoading(false);
    }
  };

  const [productImages, setProductImages] = useState<any[]>([]);
  const [currentProductId, setCurrentProductId] = useState<string | null>(null);
  const submitLockRef = useRef(false);
  // Keep one client-generated ID for the lifetime of this create form. If the
  // product insert succeeds but a later storefront-placement request fails,
  // retrying Save updates the same row instead of creating a duplicate.
  const createProductIdRef = useRef<string | null>(null);
  const editProductId = editMode && looksLikeUuid(routeProductId) ? routeProductId.trim() : null;

  useEffect(() => {
    if (!localListing || editProductId || !profile) return;
    setLocalCity(previous => previous || profile.city || '');
    setPickupState(previous => previous || normalizeUsState(profile.state));
    setPickupZip(previous => previous || (/^\d{5}$/.test(profile.zip_code || '') ? profile.zip_code : '') || '');
  }, [localListing, editProductId, profile]);

  async function enableManagedStock() {
    if (!editProductId || adjustingStock) return;
    setAdjustingStock(true);
    setError(null);
    try {
      const { data, error: stockError } = await supabase.rpc('enable_vendor_stock', { p_product_id: editProductId });
      if (stockError || data !== true) {
        throw new Error(stockError?.message || 'Inventory controls are available for physical items you stock yourself without variants.');
      }
      setManagedStock(true);
    } catch (stockError) {
      setError(stockError instanceof Error ? stockError.message : 'Stock controls could not be enabled.');
    } finally {
      setAdjustingStock(false);
    }
  }

  async function adjustManagedStock(change: number) {
    if (!editProductId || adjustingStock) return;
    setAdjustingStock(true);
    setError(null);
    try {
      const { data, error: stockError } = await supabase.rpc('adjust_vendor_stock', {
        p_product_id: editProductId,
        p_change: change,
      });
      if (stockError) throw stockError;
      setFormData((previous) => ({ ...previous, stock_quantity: Number(data) }));
    } catch (stockError: any) {
      setError(stockError?.message || 'Stock could not be updated.');
    } finally {
      setAdjustingStock(false);
    }
  }

  // Load product for editing
  React.useEffect(() => {
    if (!editProductId || authLoading) return;

    if (!user) {
      setError('Please sign in before editing this product.');
      return;
    }

    setCurrentProductId(editProductId);
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const { data, error: loadError } = await supabase
          .from('products')
          .select('*')
          .eq('id', editProductId)
          .maybeSingle();
        if (loadError) throw loadError;
        if (!data) throw new Error('This product could not be loaded for editing.');
        if (!cancelled) {
          setIsRestaurantSpecial(data.restaurant_special === true);
          const savedMealWindow = parseRestaurantWindow(data.restaurant_window);
          if (savedMealWindow) setMealWindow({
            startsAt: toLocalWindowInput(savedMealWindow.startsAt),
            endsAt: toLocalWindowInput(savedMealWindow.endsAt),
            capacity: savedMealWindow.capacity,
          });
          const savedService = parseServiceDetails(data.service_details);
          setIsService(Boolean(data.service_details));
          if (savedService) {
            setServiceKind(savedService.kind);
            setServiceFunding(savedService.funding);
            setServiceZips(savedService.zipCodes.join(', '));
            setServiceTerms(savedService.terms);
          }
          setIsLocalListing(Boolean(data.local_listing_city));
          setLocalCity(data.local_listing_city || '');
          setLocalStandalone(data.local_listing_standalone !== false || !data.local_listing_city);
          setPickupMode(data.pickup_mode || 'shipping');
          setPickupState(data.pickup_state || '');
          setPickupZip(data.pickup_zip || '');
          setManagedStock(data.vendor_managed_stock === true);
          setItemCondition(data.item_condition || '');
          setConditionNotes(data.condition_notes || '');
          setMerchandiseType(data.merchandise_types?.[0] || '');
          setDirectMarketplace(data.direct_marketplace_listing === true);
          setListingMode(isShowcaseOnlyProduct(data) ? 'showcase' : data.status === 'store_only' ? 'legacy' : 'sell');
          setSavedItemPricingV2(data.marketplace_pricing_version === MARKETPLACE_ITEM_PRICING_V2);
          setSavedOrderPricingV4(data.marketplace_pricing_version === MARKETPLACE_ITEM_PRICING_V4);
          setSavedHasVariants(data.has_variants === true);
          setDistributionScope(readProductDistributionScope(data.distribution_scope));
          setDirectDeal(Array.isArray(data.tags) && data.tags.includes(DIRECT_DEAL_TAG));
          const shippingIncludedInPrice = data.is_digital === true ? false : getShippingIncludedState(data.shipping_options);
          const shippingPrice = getStoredShippingAmount(
            data.shipping_options,
            data.shipping_price ?? data.shipping_cost ?? 0
          );
          const imageUrls = Array.isArray(data.images)
            ? data.images.map((value: unknown) => String(value || '').trim()).filter(Boolean)
            : [];

          setStoredCategory(String(data.category || ''));
          setAcceptedListingContactPolicy(data.listing_contact_policy_accepted_at != null);
          setFormData({
            title: data.title,
            description: data.description,
            images: imageUrls,
            videos: normalizeProductVideos(data.videos),
            tags: Array.isArray(data.tags) ? data.tags.filter((tag: string) => tag !== DIRECT_DEAL_TAG && tag !== SHOWCASE_ONLY_TAG) : [],
            category_id: data.beezio_category_id || data.category_id || '',
            stock_quantity: data.stock_quantity ?? 1,
            is_subscription: data.is_subscription || false,
            subscription_interval: data.subscription_interval || '',
            affiliate_enabled: data.affiliate_enabled !== false,
            shipping_options: normalizeShippingOptions(data.shipping_options, shippingPrice, shippingIncludedInPrice),
            requires_shipping: data.requires_shipping !== false,
            shipping_price: shippingPrice,
            shipping_included_in_price: shippingIncludedInPrice,
            base_weight_oz: Number(data.base_weight_oz || 0) || 0,
            package_length_in: Number((data as any).package_length_in || 0) || 0,
            package_width_in: Number((data as any).package_width_in || 0) || 0,
            package_height_in: Number((data as any).package_height_in || 0) || 0,
            is_digital: data.is_digital === true,
            digital_download_bucket: data.digital_download_bucket || '',
            digital_download_path: data.digital_download_path || '',
            digital_download_filename: data.digital_download_filename || '',
            digital_download_content_type: data.digital_download_content_type || '',
            digital_download_file_size: Number(data.digital_download_file_size || 0) || 0,
            digital_download_limit: Math.max(1, Number((data as any).digital_download_limit || 5)),
            digital_download_instructions: data.digital_download_instructions || '',
            digital_return_policy_notice: data.digital_return_policy_notice || DIGITAL_RETURN_POLICY_DEFAULT,
          });
          setProductImages(
            imageUrls.map((url: string, index: number) => ({
              id: `${editProductId}-${index}`,
              image_url: url,
              display_order: index,
              is_primary: index === 0,
            }))
          );
          const storedSellerPayout = Number(
            data.seller_amount ?? data.seller_ask ?? data.seller_ask_price ?? 0
          );
          const storedSupplierCost = Math.max(
            0,
            Number(data.base_cost_cents || 0) / 100 ||
              Number(data?.supplier_info?.wholesale_price || 0)
          );
          const storedMarkup = Math.max(
            0,
            storedSellerPayout - storedSupplierCost
          );
          const storedAffiliatePayout = data.commission_type === 'flat_rate'
            ? Number(data.flat_commission_amount || data.affiliate_commission_value || 0)
            : Number(
                (storedSellerPayout * Number(data.commission_rate || data.affiliate_commission_value || 0)) /
                  100
              );
          const loadedPricing = calculatePricing({
            supplierCost: storedSupplierCost,
            sellerMarkup: storedMarkup,
            sellerDesiredAmount: storedSellerPayout,
            affiliateRate: storedAffiliatePayout,
            affiliateType: 'flat_rate',
            shippingIncludedAmount: shippingIncludedInPrice ? shippingPrice : 0,
            testItem: isTestItemTitle(data.title),
          });
          setPricingBreakdown({
            ...loadedPricing,
            sellerBaseAmount: storedSellerPayout,
            shippingIncludedAmount: shippingIncludedInPrice ? shippingPrice : 0,
            sellerPayableAmount: storedSellerPayout + (shippingIncludedInPrice ? shippingPrice : 0),
          });
          setPricingSeed({
            supplierCost: savedService ? 0 : storedSupplierCost,
            sellerMarkup: savedService ? savedService.amountCents / 100 : storedMarkup,
            affiliateAmount: savedService ? savedService.commissionCents / 100 : storedAffiliatePayout,
          });
        }
      } catch (error) {
        console.error('Error loading product data:', error);
        if (!cancelled) {
          setError(error instanceof Error ? error.message : 'Unable to load this product for editing.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authLoading, editProductId, user?.id]);

  const [newTag, setNewTag] = useState('');

  // Default categories as fallback
  const defaultCategories = [
    { id: 'electronics', name: 'Electronics' },
    { id: 'home-kitchen', name: 'Home & Kitchen' },
    { id: 'beauty-personal-care', name: 'Beauty & Personal Care' },
    { id: 'apparel', name: 'Apparel' },
    { id: 'clothing', name: 'Clothing' },
    { id: 'sports-outdoors', name: 'Sports & Outdoors' },
    { id: 'beauty-personal-care', name: 'Beauty & Personal Care' },
    { id: 'health-wellness', name: 'Health & Wellness' },
    { id: 'automotive', name: 'Automotive' },
    { id: 'pet-supplies', name: 'Pet Supplies' },
    { id: 'food-beverage', name: 'Food & Beverage' },
    { id: 'horse-equestrian', name: 'Horse & Equestrian' },
    { id: 'christian-gifts', name: 'Christian & Gifts' },
    { id: 'business-services', name: 'Business & Services' },
    { id: 'services', name: 'Services' },
    { id: 'food-beverages', name: 'Food & Beverages' }
  ];

  const dedupeCategories = (input: Array<{ id: string; name: string }>) => {
    const seen = new Set<string>();
    return input.filter((category) => {
      const key = `${normalizeCategoryToken(category.name)}::${normalizeCategoryToken(category.id)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>(
    dedupeCategories([...defaultCategories]).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
  );
  const [categoriesLoadedFromDatabase, setCategoriesLoadedFromDatabase] = useState(false);
  const [createdProductId, setCreatedProductId] = useState<string | null>(null);
  const [createdMarketplaceStatus, setCreatedMarketplaceStatus] = useState<'marketplace' | 'store_only' | null>(null);
  const [ownedStorefronts, setOwnedStorefronts] = useState<Array<{ id: string; name: string; slug: string }>>([]);
  const [selectedStorefrontIds, setSelectedStorefrontIds] = useState<string[]>([]);
  const [storefrontsLoading, setStorefrontsLoading] = useState(false);

  useEffect(() => {
    if (!profile?.id || !user?.id) return;
    let cancelled = false;
    const owners = [...new Set([profile.id, user.id])];
    void supabase.from('store_settings').select('subdomain,layout_config').in('seller_id', owners).then(({ data }) => {
      if (!cancelled) setHasBusinessPage(Boolean(data?.some(row =>
        row.subdomain && readBusinessDirectoryListing(row.layout_config?.business_directory)
      )));
    });
    return () => { cancelled = true; };
  }, [profile?.id, user?.id]);

  const digitalCategoryId = categories.find((category) => isDigitalCategoryOption(category))?.id || DIGITAL_CATEGORY_FALLBACK.id;
  // Digital listings may store only a category name in older database schemas.
  const matchingLegacyCategory = categories.find(category =>
    storedCategory && normalizeCategoryToken(category.name) === normalizeCategoryToken(storedCategory));
  const selectedCategoryId = formData.is_digital ? digitalCategoryId
    : formData.category_id || matchingLegacyCategory?.id || storedCategory;
  const selectedCategoryLabel = categories.find(category => category.id === selectedCategoryId)?.name
    || storedCategory || selectedCategoryId;

  useEffect(() => {
    let cancelled = false;
    const ownerId = String(profile?.id || '').trim();
    if (!ownerId) return;

    setStorefrontsLoading(true);
    void (async () => {
      const { data, error: storefrontError } = await supabase
        .from('storefronts')
        .select('id,name,slug')
        .eq('owner_id', ownerId)
        .eq('is_active', true)
        .order('created_at', { ascending: true });
      if (cancelled) return;
      if (storefrontError) {
        console.warn('[ProductForm] storefront lookup failed:', storefrontError);
        setOwnedStorefronts([]);
        return;
      }

      const rows = ((data as any[]) || [])
        .map((row) => ({ id: String(row.id), name: String(row.name || 'Storefront'), slug: String(row.slug || '') }))
        .filter((row) => row.id);
      setOwnedStorefronts(rows);

      if (editProductId && rows.length > 0) {
        const { data: assigned } = await supabase
          .from('storefront_products')
          .select('storefront_id')
          .eq('product_id', editProductId)
          .in('storefront_id', rows.map((row) => row.id));
        if (!cancelled) setSelectedStorefrontIds(((assigned as any[]) || []).map((row) => String(row.storefront_id)));
      } else if (rows.length === 1) {
        setSelectedStorefrontIds([rows[0].id]);
      }
    })().finally(() => {
      if (!cancelled) setStorefrontsLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [editProductId, profile?.id]);

  useEffect(() => {
    if (error || success) setShowStickyAlert(true);
  }, [error, success]);

  useEffect(() => {
    if (editMode) return;
    const raw = sessionStorage.getItem('beezio-admin-url-import');
    if (!raw) return;
    try {
      const seed = JSON.parse(raw) as AdminUrlImportSeed;
      if (seed?.version !== 1 || !seed?.sourceUrl || (!seed?.manualEntry && !seed?.title)) return;
      const images = Array.isArray(seed.images) ? seed.images.map(String).filter(Boolean).slice(0, MAX_IMAGES) : [];
      const stockFromVariants = (seed.variants || []).reduce((total, variant) => total + Math.max(0, Number(variant.inventory || 0)), 0);
      setAdminUrlImport(seed);
      setFormData((current) => ({
        ...current,
        title: String(seed.title || ''),
        description: String(seed.description || ''),
        images,
        tags: Array.from(new Set([...current.tags, seed.brand, seed.sourcePlatform, 'Admin URL import'].map((value) => String(value || '').trim()).filter(Boolean))),
        category_id: /nutrition|supplement|vitamin|wellness/i.test(`${seed.title} ${seed.description}`) ? 'health-wellness' : current.category_id,
        stock_quantity: stockFromVariants > 0 ? stockFromVariants : 1,
        affiliate_enabled: true,
      }));
      setProductImages(images.map((imageUrl, index) => ({ id: `url-import-${index}`, image_url: imageUrl, display_order: index, is_primary: index === 0 })));
      setPricingSeed({
        supplierCost: Math.max(0, Number(seed.wholesalePrice || 0)),
        sellerMarkup: Math.max(
          0,
          Number(seed.sellerAmount || 0) - Number(seed.wholesalePrice || 0)
        ),
        affiliateAmount: Math.max(0, Number(seed.affiliateValue || 0)),
      });
      setSelectedStorefrontIds(seed.storefrontId ? [String(seed.storefrontId)] : []);
      setVariantConfig((current) => ({ ...current, enabled: Array.isArray(seed.variants) && seed.variants.length > 0 }));
      sessionStorage.removeItem('beezio-admin-url-import');
    } catch (seedError) {
      console.warn('[ProductForm] Invalid admin URL import seed:', seedError);
      sessionStorage.removeItem('beezio-admin-url-import');
    }
  }, [editMode]);

  const SIZE_OPTIONS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'One Size', '5', '6', '7', '8', '9', '10', '11', '12', '13'];
  const COLOR_OPTIONS = ['Black', 'White', 'Gray', 'Red', 'Blue', 'Green', 'Yellow', 'Orange', 'Purple', 'Pink', 'Brown', 'Navy', 'Beige'];
  const visibleSizeOptions = [...SIZE_OPTIONS, ...variantConfig.sizes.filter((size) => !SIZE_OPTIONS.includes(size))];
  const visibleColorOptions = [...COLOR_OPTIONS, ...variantConfig.colors.filter((color) => !COLOR_OPTIONS.includes(color))];

  // Debug: Log categories when they change
  useEffect(() => {
    console.log('📦 Categories state updated:', categories.length, 'categories');
    console.log('Categories:', categories);
  }, [categories]);

  useEffect(() => {
    // Try to load from database, but keep defaults if it fails
    (async () => {
      try {
        // Prefer sort_order when present, but fall back to name ordering for older schemas.
        let { data, error } = await supabase.from('categories').select('id, name').eq('is_active', true).order('sort_order', { ascending: true });
        const msg = String((error as any)?.message || '');
        if (error && /sort_order/i.test(msg)) {
          ({ data, error } = await supabase.from('categories').select('id, name').eq('is_active', true).order('name', { ascending: true }));
        }

        if (!error && data && data.length > 0) {
          console.log('Categories loaded from database:', data.length);
          setCategoriesLoadedFromDatabase(true);
          const listingCategories = data.map((category) => ({
            id: String(category?.id || '').trim(),
            name: String(category?.name || '').trim(),
          }));
          if (!listingCategories.some((category) => normalizeCategoryToken(category.name) === 'clothing')) {
            listingCategories.push({ id: 'clothing', name: 'Clothing' });
          }
          setCategories(
            dedupeCategories(
              listingCategories
            ).sort((a, b) => String(a?.name || '').localeCompare(String(b?.name || ''), undefined, { sensitivity: 'base' }))
          );
        } else {
          console.log('Using fallback categories');
          setCategoriesLoadedFromDatabase(false);
        }
      } catch (e) {
        console.log('Category fetch error, keeping defaults:', e);
        setCategoriesLoadedFromDatabase(false);
      }
    })();
  }, []);

  const toggleVariantValue = (group: 'sizes' | 'colors', value: string) => {
    setVariantConfig((prev) => {
      const existing = prev[group];
      const next = existing.includes(value) ? existing.filter((v) => v !== value) : [...existing, value];
      return { ...prev, [group]: next };
    });
  };

  const addCustomVariantValue = (group: 'sizes' | 'colors') => {
    setVariantConfig((prev) => {
      const raw = group === 'sizes' ? prev.customSize : prev.customColor;
      const cleaned = String(raw || '').trim();
      if (!cleaned) return prev;
      const existing = prev[group];
      if (existing.includes(cleaned)) {
        return { ...prev, ...(group === 'sizes' ? { customSize: '' } : { customColor: '' }) };
      }
      return {
        ...prev,
        [group]: [...existing, cleaned],
        ...(group === 'sizes' ? { customSize: '' } : { customColor: '' }),
      };
    });
  };

  const generateVariantRows = (params: {
    productId: string;
    basePrice: number;
    totalStock: number;
  }) => {
    const sizes = variantConfig.sizes;
    const colors = variantConfig.colors;

    const combos: Array<{ size?: string; color?: string }> = [];
    if (sizes.length && colors.length) {
      for (const size of sizes) for (const color of colors) combos.push({ size, color });
    } else if (sizes.length) {
      for (const size of sizes) combos.push({ size });
    } else if (colors.length) {
      for (const color of colors) combos.push({ color });
    }

    if (!combos.length) return [];

    const count = combos.length;
    const safeStock = Number.isFinite(params.totalStock) ? Math.max(0, Math.floor(params.totalStock)) : 0;
    const baseQty = count > 0 ? Math.floor(safeStock / count) : 0;
    let remainder = count > 0 ? safeStock % count : 0;

    return combos.map((c) => {
      const inventory = baseQty + (remainder-- > 0 ? 1 : 0);
      const optionValues = Object.values(c).filter(Boolean);
      const suffix = optionValues.join('-').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '') || 'default';
      return {
        product_id: params.productId,
        provider: 'manual',
        cj_product_id: `manual:${params.productId}`,
        cj_variant_id: `manual:${params.productId}:${suffix}`,
        sku: `BZO-${params.productId.slice(0, 8)}-${suffix}`.toUpperCase(),
        price: params.basePrice,
        retail_price_cents: Math.round(params.basePrice * 100),
        cost_cents: 0,
        inventory,
        in_stock: inventory > 0,
        is_active: true,
        attributes: c,
        option1_name: c.size ? 'Size' : c.color ? 'Color' : null,
        option1_value: c.size || c.color || null,
        option2_name: c.size && c.color ? 'Color' : null,
        option2_value: c.size && c.color ? c.color : null,
      };
    });
  };

  const generateImportedVariantRows = (productId: string) => {
    if (!adminUrlImport?.variants?.length) return [];
    return adminUrlImport.variants.map((variant, index) => {
      const wholesale = Math.max(0, Number(variant.wholesalePrice ?? adminUrlImport.wholesalePrice) || 0);
      const markup = Math.max(0, Number(adminUrlImport.markupValue || 0));
      const sellerDesiredAmount = adminUrlImport.markupType === 'percent'
        ? wholesale * (1 + markup / 100)
        : wholesale + markup;
      const variantPricing = calculatePricing({
        sellerDesiredAmount,
        affiliateRate: Math.max(0, Number(adminUrlImport.affiliateValue || 0)),
        affiliateType: adminUrlImport.affiliateType,
      });
      const options = Object.entries(variant.options || {}).slice(0, 3);
      const sku = String(variant.sku || `${adminUrlImport.sku || `BZO-${productId.slice(0, 8)}`}-${index + 1}`).trim();
      const inventory = variant.inventory === null || variant.inventory === undefined
        ? (variant.available === false ? 0 : 1)
        : Math.max(0, Math.floor(Number(variant.inventory) || 0));
      return {
        product_id: productId,
        provider: 'manual',
        cj_product_id: `manual:${productId}`,
        cj_variant_id: `manual:${productId}:${index + 1}`,
        sku,
        price: variantPricing.listingPrice,
        retail_price_cents: Math.round(variantPricing.listingPrice * 100),
        cost_cents: Math.round(wholesale * 100),
        image_url: variant.image || formData.images[0] || null,
        inventory,
        in_stock: variant.available !== false && inventory > 0,
        is_active: variant.available !== false,
        attributes: variant.options || {},
        option1_name: options[0]?.[0] || null,
        option1_value: options[0]?.[1] || null,
        option2_name: options[1]?.[0] || null,
        option2_value: options[1]?.[1] || null,
        option3_name: options[2]?.[0] || null,
        option3_value: options[2]?.[1] || null,
      };
    });
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]:
        name === 'stock_quantity' || name === 'digital_download_limit'
          ? parseInt(value) || 0
          : ['shipping_price', 'base_weight_oz', 'package_length_in', 'package_width_in', 'package_height_in'].includes(name)
            ? parseFloat(value) || 0
            : value,
    }));
  };

  const setProductType = (nextIsDigital: boolean) => {
    if (!DIGITAL_COMMERCE_ENABLED && nextIsDigital) return;
    setError(null);
    if (nextIsDigital) setVariantConfig((prev) => ({ ...prev, enabled: false }));
    setFormData((prev) => ({
      ...prev,
      is_digital: nextIsDigital,
      category_id: nextIsDigital ? digitalCategoryId : (isDigitalCategoryOption({ id: prev.category_id, name: prev.category_id }) ? '' : prev.category_id),
      requires_shipping: nextIsDigital ? false : prev.requires_shipping,
      shipping_price: nextIsDigital ? 0 : prev.shipping_price,
      shipping_included_in_price: nextIsDigital ? false : true,
      shipping_options: nextIsDigital
        ? []
        : normalizeShippingOptions(prev.shipping_options, Number(prev.shipping_price) || 0, true),
      digital_download_limit: Math.max(1, Number((prev as any).digital_download_limit || 5)),
      digital_return_policy_notice: String((prev as any).digital_return_policy_notice || '').trim() || DIGITAL_RETURN_POLICY_DEFAULT,
    }));
  };

  const uploadDigitalFile = async (file: File) => {
    if (!DIGITAL_COMMERCE_ENABLED) return;
    if (!user?.id) {
      setError('Sign in again before uploading a digital file.');
      return;
    }

    try {
      setDigitalUploadLoading(true);
      setError(null);
      if (file.size > DIGITAL_MAX_BYTES) throw new Error('Maximum digital file size is 50 MB.');
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) throw new Error('Sign in again before uploading a digital file.');

      const payload = await uploadPrivateDigitalFile(file,token,setDigitalUploadProgress);

      setFormData((prev) => ({
        ...prev,
        is_digital: true,
        category_id: digitalCategoryId,
        requires_shipping: false,
        shipping_price: 0,
        shipping_included_in_price: false,
        shipping_options: [],
        digital_download_bucket: String((payload as any)?.bucket || ''),
        digital_download_path: String((payload as any)?.path || ''),
        digital_download_filename: String((payload as any)?.filename || file.name),
        digital_download_content_type: String((payload as any)?.contentType || file.type || 'application/octet-stream'),
        digital_download_file_size: Number((payload as any)?.fileSize || file.size || 0) || 0,
        digital_return_policy_notice: String(prev.digital_return_policy_notice || '').trim() || DIGITAL_RETURN_POLICY_DEFAULT,
      }));
      setSuccess(`Digital file uploaded: ${file.name}`);
    } catch (err: any) {
      setError(err?.message || 'Digital file upload failed.');
    } finally {
      setDigitalUploadLoading(false);
      setDigitalUploadProgress('');
    }
  };

  const addTag = () => {
    if (newTag.trim() && !formData.tags.includes(newTag.trim())) {
      setFormData(prev => ({
        ...prev,
        tags: [...prev.tags, newTag.trim()],
      }));
      setNewTag('');
    }
  };

  const removeTag = (index: number) => {
    setFormData(prev => ({
      ...prev,
      tags: prev.tags.filter((_, i) => i !== index),
    }));
  };

  const handleImageUploadSuccess = (uploadedImages: string[]) => {
    if (!uploadedImages || uploadedImages.length === 0) {
      return;
    }

    // Clear any prior image validation error when uploads succeed
    setError(null);

    setFormData(prev => {
      const newImages = uploadedImages.filter(url => url && !prev.images.includes(url));
      if (newImages.length === 0) {
        return prev;
      }

      const merged = [...prev.images, ...newImages];
      if (merged.length > MAX_IMAGES) {
        setError(`You can upload up to ${MAX_IMAGES} images per product`);
      }

      return {
        ...prev,
        images: merged.slice(0, MAX_IMAGES),
      };
    });

    if (currentProductId) {
      // For editing mode, allow gallery refresh while Supabase metadata catches up
      setProductImages(prev => {
        const merged = [...prev, ...uploadedImages];
        return merged.slice(0, MAX_IMAGES);
      });
    }
  };

  const handleVideoUploadSuccess = (uploadedVideos: string[]) => {
    if (!uploadedVideos || uploadedVideos.length === 0) {
      return;
    }

    setError(null);

    setFormData(prev => {
      const newVideos = uploadedVideos.filter(url => url && !prev.videos.includes(url));
      if (newVideos.length === 0) {
        return prev;
      }

      const merged = [...prev.videos, ...newVideos];
      if (merged.length > MAX_VIDEOS) {
        setError(`You can upload up to ${MAX_VIDEOS} videos per product`);
      }

      return {
        ...prev,
        videos: merged.slice(0, MAX_VIDEOS),
      };
    });
  };

  const addPlaceholderImage = () => {
    setError(null);
    const placeholderUrl = PRODUCT_PLACEHOLDER_IMAGE;

    setFormData((prev) => {
      const existing = Array.isArray(prev.images) ? prev.images : [];
      // Keep it to one placeholder by default.
      if (existing.some(isProductPlaceholder)) {
        return prev;
      }

      const merged = [placeholderUrl, ...existing].slice(0, MAX_IMAGES);
      return { ...prev, images: merged };
    });

    if (currentProductId) {
      setProductImages((prev) => {
        const existing = Array.isArray(prev) ? prev : [];
        if (existing.some(isProductPlaceholder)) {
          return existing;
        }
        return [placeholderUrl, ...existing].slice(0, MAX_IMAGES);
      });
    }
  };

  const removeImage = (index: number) => {
    setFormData(prev => ({
      ...prev,
      images: prev.images.filter((_, i) => i !== index),
    }));
  };

  const removeVideo = (index: number) => {
    setFormData(prev => ({
      ...prev,
      videos: prev.videos.filter((_, i) => i !== index),
    }));
  };

  const ensureSellerProfileId = async (): Promise<string | null> => {
    if (profile?.id) {
      return profile.id;
    }
    if (!user) {
      return null;
    }

    try {
      const fullName =
        profile?.full_name ||
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        user.email ||
        'Seller';

      const { data, error } = await supabase
        .from('profiles')
        .upsert(
          {
            user_id: user.id,
            email: user.email,
            full_name: fullName,
            role: 'seller',
            primary_role: 'seller',
          },
          { onConflict: 'user_id', returning: 'representation' }
        );

      if (error) {
        console.error('Unable to create seller profile for user:', error);
        return null;
      }

      return data?.[0]?.id || null;
    } catch (error) {
      console.error('Unexpected error while ensuring seller profile:', error);
      return null;
    }
  };

  async function handleSubmit(e?: React.FormEvent, addAnother: boolean = false) {
    if (e) e.preventDefault();
    if (isDigitalCommercePaused(formData)) {
      setError(DIGITAL_COMMERCE_PAUSED);
      return;
    }
    if (!acceptedListingContactPolicy) {
      setError('Please confirm the product image and contact information policy before saving.');
      return;
    }
    // Detect contact details in listing text; images need separate visual review.
    const listingText = [formData.title, formData.description, ...(formData.tags || [])].join(' ');
    if (/(?:https?:\/\/|www\.|wa\.me\/|whatsapp|telegram|@[a-z0-9._-]+\.[a-z]{2,}|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b)/i.test(listingText)) {
      setError('Remove external contact details or purchase links from the product title, description, and tags before saving.');
      return;
    }
    if (submitLockRef.current || loading) return;
    submitLockRef.current = true;
    const abortSubmit = (message: string) => {
      setError(message);
      submitLockRef.current = false;
    };
    
    if (!user) {
      abortSubmit('You must be logged in to create a product');
      return;
    }
    if (digitalUploadLoading) {
      abortSubmit('Wait for the private file upload and validation to finish before saving.');
      return;
    }
    if (buyerOnlyAccount) {
      abortSubmit('Customer accounts can view purchases in the customer dashboard. Open a Beezio business account before creating products.');
      return;
    }

    // Storefront setup and ordering use the profile ID. Production product
    // ownership uses the auth user ID, which can differ from the profile ID.
    let sellerProfileId = await resolveProfileIdForUser(user.id);
    if (!sellerProfileId || sellerProfileId === user.id) {
      const ensured = await ensureSellerProfileId();
      if (ensured) {
        sellerProfileId = ensured;
      }
    }

    if (!sellerProfileId) {
      abortSubmit('We could not find your seller profile. Please refresh or complete your profile.');
      return;
    }

    // Resolve the store at save time too: on mobile the user can finish the form
    // before the initial storefront lookup has finished.
    let storefrontsForSave = ownedStorefronts;
    if (!storefrontsForSave.length && !isLocalListing) {
      const { data: ownedRows, error: ownedError } = await supabase
        .from('storefronts')
        .select('id,name,slug')
        .eq('owner_id', sellerProfileId)
        .eq('is_active', true)
        .order('created_at', { ascending: true });
      if (ownedError) {
        abortSubmit('Could not verify your storefront. Please try saving again.');
        return;
      }
      storefrontsForSave = ((ownedRows as any[]) || []).map((row) => ({
        id: String(row.id),
        name: String(row.name || 'Storefront'),
        slug: String(row.slug || ''),
      }));
    }
    // A single standard store is automatic; owners with multiple brands must
    // select a destination so a product never leaks into the wrong brand.
    const storefrontIdsForSave = selectedStorefrontIds.length
      ? selectedStorefrontIds
      : storefrontsForSave.length === 1 ? [storefrontsForSave[0].id] : [];
    if ((!isLocalListing && storefrontsForSave.length > 0 && storefrontIdsForSave.length === 0) || (showcaseOnly && storefrontsForSave.length > 1 && !selectedStorefrontIds.length)) {
      abortSubmit('Choose which brand storefront should show this product.');
      return;
    }

    const checkoutPricing = pricingBreakdown;
    const showcasePricing = {
      ...calculatePricing({ sellerDesiredAmount: 0, affiliateRate: 0 }),
      listingPrice: 0, taxAmount: 0, estimatedCheckoutTotal: 0, platformFee: 0,
      processingFee: 0, referralAmount: 0, influencerPerSlot: 0,
    };
    const savedPricing = showcaseOnly ? showcasePricing : checkoutPricing;
    if (!savedPricing) {
      abortSubmit('Please configure your pricing first');
      return;
    }
    const serviceDetails = isService ? parseServiceDetails({
      kind: serviceKind, amountCents: serviceAmountCents, commissionCents: serviceCommissionCents,
      funding: serviceFunding, zipCodes: serviceZips.split(/[\s,]+/).filter(Boolean), terms: serviceTerms,
    }) : null;
    if (isService && (!serviceDetails || confirmedServicePrice !== servicePriceKey)) {
      abortSubmit('Enter valid service pricing, ZIP codes and terms, then confirm the commission and seller payout.');
      return;
    }
    if (!showcaseOnly && useItemPricingV2 && (!canSelectItemPricingV2 ||
        savedPricing.affiliateAmount > savedPricing.sellerAmount)) {
      abortSubmit('Use eligible product and delivery settings, and set the affiliate commission no higher than your item price.');
      return;
    }
    if (useOrderPricingV4 && (!canSelectOrderPricingV4 || showcaseOnly ||
      Math.round(savedPricing.listingPrice*100) !== marketplaceV4AdvertisedUnitCents(Math.round(savedPricing.sellerAmount*100)) + Math.round(savedPricing.shippingIncludedAmount*100))) {
      abortSubmit('Review the new checkout pricing and eligible shipping options before saving.');
      return;
    }
    const affiliateEnabled = !showcaseOnly && formData.affiliate_enabled !== false && savedPricing.affiliateAmount > 0;
    const listDirect = !showcaseOnly && !affiliateEnabled && (isLocalListing || (offersListingChoice ? listingMode === 'sell' : directMarketplace));
    const effectivePickupMode = isRestaurantSpecial || isLocalListing ? 'pickup' : formData.is_digital || isService || showcaseOnly ? 'shipping' : pickupMode;
    if (isLocalListing && (!pickupEnabled || !localCity.trim() || !normalizeUsState(pickupState) ||
      (!managedStock && (!Number.isInteger(formData.stock_quantity) || formData.stock_quantity < 1)))) {
      abortSubmit('Enter a pickup city, valid U.S. state, and an available whole-number quantity.');
      return;
    }
    if (pickupEnabled && effectivePickupMode !== 'shipping' &&
      (!/^[A-Z]{2}$/.test(pickupState) || !/^\d{5}$/.test(pickupZip))) {
      abortSubmit('Enter the pickup location’s two-letter state and five-digit ZIP code.');
      return;
    }
    const restaurantWindow = isRestaurantSpecial ? parseRestaurantWindow(mealWindow) : null;
    if (isRestaurantSpecial && !restaurantWindow) {
      const { startsAt, endsAt, capacity } = mealWindow;
      const start = Date.parse(startsAt);
      const end = Date.parse(endsAt);
      abortSubmit(!Number.isFinite(start) || !Number.isFinite(end)
        ? 'Enter both a date and time for the start and end of redemption.'
        : end <= start ? 'Redemption must end after it starts.'
        : end - start > 86400000 ? 'A redemption window can last up to 24 hours. Add another special for a separate window.'
        : !Number.isInteger(capacity) || capacity < 1 || capacity > 1000
          ? 'Enter a meal limit between 1 and 1,000.' : 'Choose valid local dates and times for redemption.');
      return;
    }
    if (restaurantWindow && Date.parse(restaurantWindow.endsAt) <= Date.now()) {
      abortSubmit('Choose a redemption end time in the future.');
      return;
    }
    const pickupDetails = pickupEnabled ? {
      ...(isRestaurantSpecial ? { restaurant_special: true, restaurant_window: restaurantWindow } : {}),
      pickup_mode: effectivePickupMode,
      pickup_state: effectivePickupMode === 'shipping' ? null : pickupState,
      pickup_zip: effectivePickupMode === 'shipping' ? null : pickupZip,
    } : {};
    const appliesDistribution = (listDirect || affiliateEnabled) && !isLocalListing && !isRestaurantSpecial && !isService && !formData.is_digital;
    const selectedDistribution = appliesDistribution
      ? effectivePickupMode === 'pickup' ? 'local' : (distributionScope ?? (offersListingChoice && listingMode === 'sell' ? 'nationwide' : null))
      : null;
    if (selectedDistribution && selectedDistribution !== 'nationwide' && !hasBusinessPage && effectivePickupMode !== 'pickup') {
      abortSubmit('Publish your free business page with its home town before choosing Local or Statewide.');
      return;
    }
    const vendorDetails = {
      ...(useItemPricingV2 ? { marketplace_pricing_version: useOrderPricingV4 ? MARKETPLACE_ITEM_PRICING_V4 : MARKETPLACE_ITEM_PRICING_V2 } : {}),
      ...(selectedDistribution ? { distribution_scope: selectedDistribution } : {}),
      ...(isLocalListing ? { local_listing_city: localCity.trim(), local_listing_standalone: localStandalone } : {}),
      ...(serviceDetails ? { service_details: serviceDetails, track_inventory: false, in_stock: true } : {}),
      item_condition: formData.is_digital ? null : itemCondition || null,
      condition_notes: formData.is_digital ? null : conditionNotes.trim() || null,
      merchandise_types: !formData.is_digital && merchandiseType ? [merchandiseType] : null,
      direct_marketplace_listing: listDirect,
    };
    if (affiliateEnabled && savedPricing.affiliateAmount < MIN_AFFILIATE_PAYOUT) {
      abortSubmit(`Affiliate payout cannot be negative.`);
      return;
    }
    if (!formData.title.trim()) {
      abortSubmit('Please add a product title');
      return;
    }
    if (!formData.description.trim()) {
      abortSubmit('Please add a product description');
      return;
    }
    if (!selectedCategoryId) {
      abortSubmit('Please select a category');
      return;
    }
    if (!formData.images || formData.images.length === 0) {
      abortSubmit('Please upload at least one product image');
      return;
    }
    if (formData.images.length > MAX_IMAGES) {
      abortSubmit(`Please keep product images to ${MAX_IMAGES} or fewer`);
      return;
    }

    const isDigitalProduct = (formData as any).is_digital === true;
    const shipsProduct = !showcaseOnly && !isDigitalProduct && !isService && !isRestaurantSpecial && !isLocalListing && effectivePickupMode !== 'pickup';
    const requiresShipping = shipsProduct && (formData.requires_shipping || (offersListingChoice && listingMode === 'sell'));
    if (shipsProduct && (formData.shipping_options as any)?.[0]?.bundle_shipping === true && !getCombinedShippingPolicy(formData)) {
      abortSubmit('Enter an additional-item shipping cost from $0 up to your single-item shipping cost. Supplier-quoted products cannot use combined shipping.');
      return;
    }

    const normalizedShippingOptions = !shipsProduct
      ? []
      : normalizeShippingOptions(
          (formData as any).shipping_options,
          Number(formData.shipping_price) || 0,
          true
        );

    if (shipsProduct) {
      const termsError = validateProductTerms(normalizedShippingOptions, requiresShipping);
      if (termsError) {
        abortSubmit(termsError);
        return;
      }
    }

    const shippingCharge = !shipsProduct
      ? 0
      : (Number(formData.shipping_price) || 0);
    const adminOnlyPriceError = showcaseOnly ? null : getAdminOnlyLowPriceMessage({
      isAdmin: isAdminUser({ profile, user, userRoles }),
      listingPrice: savedPricing.listingPrice,
      sellerAmount: savedPricing.sellerAmount,
      shippingAmount: shippingCharge,
      flatCommissionAmount:
        savedPricing.affiliateType === 'flat_rate' ? savedPricing.affiliateAmount : 0,
    });
    if (adminOnlyPriceError) {
      abortSubmit(adminOnlyPriceError);
      return;
    }

    // Validate shipping configuration
    if (requiresShipping) {
      if (!normalizedShippingOptions || normalizedShippingOptions.length === 0) {
        abortSubmit('Please add at least one shipping option');
        return;
      }

      // Check that all shipping options have required fields
      for (const option of normalizedShippingOptions) {
        if (!String(option?.name || '').trim()) {
          abortSubmit('All shipping options must have a name');
          return;
        }
        if ((option.cost ?? 0) < 0) {
          abortSubmit('Shipping costs cannot be negative');
          return;
        }
      }
    }

    if (shipsProduct && formData.shipping_price < 0) {
      abortSubmit('Shipping price cannot be negative');
      return;
    }

    if (requiresShipping) {
      if ((Number(formData.shipping_price) || 0) < 0) {
        abortSubmit('Shipping price cannot be negative');
        return;
      }
    }

    if (isDigitalProduct && !String((formData as any).digital_download_path || '').trim()) {
      abortSubmit('Upload the digital file before saving this product.');
      return;
    }

    if (isDigitalProduct && Number((formData as any).digital_download_limit || 0) < 1) {
      abortSubmit('Digital download limit must be at least 1.');
      return;
    }

    const categorySelection = String(selectedCategoryId || '').trim();
    const selectedCategoryName = selectedCategoryLabel || null;

    const listingGuardrailResult = await evaluateListingGuardrails({
      sellerId: sellerProfileId,
      title: formData.title,
      description: formData.description,
      images: formData.images,
      tags: formData.tags,
      categoryId: categorySelection || null,
      categoryName: selectedCategoryName,
      sellerAsk: Number(savedPricing.sellerAmount || 0),
      listingPrice: Number(savedPricing.listingPrice || 0),
      stockQuantity: Number(formData.stock_quantity || 0),
      showcaseOnly,
    });

    if (listingGuardrailResult.action === 'block') {
      abortSubmit(`Listing blocked: ${listingGuardrailResult.hardReasons.join(' ')}`);
      return;
    }

    const requiresManualReview = isService || isRestaurantSpecial;
    const reviewSummary = isService
      ? 'Add appointment times in Manage Services. Customers can book after an administrator approves the listing.'
      : 'An administrator must approve this special before customers can order.';
    const policyAcceptedAt = new Date().toISOString();

    setLoading(true);
    setError(null);
    setSuccess(null);
    setCreatedProductId(null);
    setCreatedMarketplaceStatus(null);

    try {
      let savedProductId: string | null = null;
      const normalizedCategoryId =
        categoriesLoadedFromDatabase && looksLikeUuid(categorySelection) && categories.some((category) => String(category.id) === categorySelection)
          ? categorySelection
          : looksLikeUuid(categorySelection)
            ? categorySelection
            : null;
      const normalizedCategoryName = selectedCategoryName;
      const mergedTags = listingModeTags(formData.tags.filter(tag => tag !== DIRECT_DEAL_TAG), showcaseOnly);
      if (listDirect && directDeal && !isLocalListing && !isRestaurantSpecial && !isService) mergedTags.push(DIRECT_DEAL_TAG);
      const hasVariants = shipsProduct && Boolean(adminUrlImport?.variants?.length || variantConfig.enabled);
      const importedSourcePayload = adminUrlImport ? {
        source_platform: adminUrlImport.sourcePlatform,
        source_url: adminUrlImport.sourceUrl,
        vendor_sku: adminUrlImport.sku,
        supplier_info: {
          source_url: adminUrlImport.sourceUrl,
          source_platform: adminUrlImport.sourcePlatform,
          brand: adminUrlImport.brand,
          wholesale_price: adminUrlImport.wholesalePrice,
          markup_type: adminUrlImport.markupType,
          markup_value: adminUrlImport.markupValue,
          imported_at: adminUrlImport.importedAt,
          reviewed_via: 'admin_url_import',
        },
        currency: adminUrlImport.currency || 'USD',
        primary_image_url: formData.images[0] || null,
        base_cost_cents: Math.round(Math.max(0, Number(adminUrlImport.wholesalePrice || 0)) * 100),
        retail_price_cents: Math.round(Math.max(0, Number(savedPricing.listingPrice || 0)) * 100),
        markup_type: adminUrlImport.markupType,
        markup_value: adminUrlImport.markupType === 'percent'
          ? Math.round(Math.max(0, Number(adminUrlImport.markupValue || 0)))
          : Math.round(Math.max(0, Number(adminUrlImport.markupValue || 0)) * 100),
      } : {};

      if (editMode) {
        // Update product
        const productId = editProductId;
        if (!productId) {
          throw new Error('Missing product id for edit.');
        }
        const updatePayload: any = {
            title: formData.title,
            description: formData.description,
            price: savedPricing.listingPrice,
            commission_rate: 0,
            commission_type: 'flat_rate',
            flat_commission_amount: affiliateEnabled ? savedPricing.affiliateAmount : 0,
            images: formData.images,
            videos: formData.videos,
            tags: mergedTags,
            category: normalizedCategoryName,
            beezio_category_id: normalizedCategoryId,
            listing_contact_policy_accepted_at: policyAcceptedAt,
            ...(!managedStock && {
              stock_quantity: restaurantWindow?.capacity ?? formData.stock_quantity,
              total_inventory: restaurantWindow?.capacity ?? (Number.isFinite(formData.stock_quantity) ? formData.stock_quantity : null),
            }),
            is_subscription: formData.is_subscription,
            subscription_interval: formData.is_subscription ? formData.subscription_interval : null,
            seller_amount: savedPricing.sellerAmount,
            seller_ask: savedPricing.sellerAmount,
            seller_ask_price: savedPricing.sellerAmount,
            supplier_cost_amount: savedPricing.supplierCost,
            seller_markup_amount: savedPricing.sellerMarkup,
            affiliate_payout_amount: affiliateEnabled ? savedPricing.affiliateAmount : 0,
            shipping_reserve_amount: savedPricing.shippingIncludedAmount,
            influencer_allocation_amount: savedPricing.referralAmount,
            paypal_processing_allowance: savedPricing.processingFee,
            base_cost_cents: Math.round(savedPricing.supplierCost * 100),
            markup_type: 'flat',
            markup_value: Math.round(savedPricing.sellerMarkup * 100),
            platform_fee: savedPricing.platformFee,
            processing_fee: savedPricing.processingFee,
            ...vendorDetails,
            ...pickupDetails,
            shipping_options: normalizedShippingOptions,
            requires_shipping: requiresShipping,
            shipping_price: shippingCharge,
            shipping_cost: shippingCharge,
            base_weight_oz: isDigitalProduct ? 0 : Number(formData.base_weight_oz) || 0,
            package_length_in: isDigitalProduct ? null : Number((formData as any).package_length_in) || 0,
            package_width_in: isDigitalProduct ? null : Number((formData as any).package_width_in) || 0,
            package_height_in: isDigitalProduct ? null : Number((formData as any).package_height_in) || 0,
            is_digital: isDigitalProduct,
            digital_download_bucket: isDigitalProduct ? (formData as any).digital_download_bucket : null,
            digital_download_path: isDigitalProduct ? (formData as any).digital_download_path : null,
            digital_download_filename: isDigitalProduct ? (formData as any).digital_download_filename : null,
            digital_download_content_type: isDigitalProduct ? (formData as any).digital_download_content_type : null,
            digital_download_file_size: isDigitalProduct ? (formData as any).digital_download_file_size : null,
            digital_download_limit: isDigitalProduct ? Math.max(1, Number((formData as any).digital_download_limit || 5)) : null,
            digital_download_instructions: isDigitalProduct ? (formData as any).digital_download_instructions : null,
            digital_return_policy_notice: isDigitalProduct ? (formData as any).digital_return_policy_notice : null,
            affiliate_enabled: affiliateEnabled,
            affiliate_commission_type: 'flat',
            affiliate_commission_value: affiliateEnabled ? savedPricing.affiliateAmount : 0,
             calculated_customer_price: savedPricing.listingPrice,
             status: requiresManualReview ? 'draft' : (affiliateEnabled || listDirect) ? 'active' : 'store_only',
             is_promotable: affiliateEnabled && !requiresManualReview,
             is_active: !requiresManualReview,
             has_variants: hasVariants,
             ...importedSourcePayload,
           };

        // Schema-tolerant update: drop missing keys and retry (for staged DB rollouts).
        let lastError: any = null;
        for (let attempt = 0; attempt < 8; attempt++) {
          const { error } = await supabase.from('products').update(updatePayload).eq('id', productId).select().single();
          if (!error) {
            lastError = null;
            break;
          }
          lastError = error;
          const message = String((error as any)?.message || '');
          const missing = extractMissingColumnName(message);
          if (missing && missing !== 'distribution_scope' && missing !== 'marketplace_pricing_version' && (!showcaseOnly || !['tags', 'status', 'is_active', 'affiliate_enabled', 'is_promotable', 'direct_marketplace_listing'].includes(missing)) && !isLocalListing && Object.prototype.hasOwnProperty.call(updatePayload, missing)) {
            delete updatePayload[missing];
            continue;
          }
          break;
        }
        if (lastError) throw lastError;

        // Ensure the item is present in the seller's storefront list + ordering dashboard.
        if (!isLocalListing || !localStandalone) await ensureSellerProductInOrder({ sellerId: sellerProfileId, productId });
        setCreatedProductId(productId);
        savedProductId = productId;

        // Optional: create/update variants for this product (best-effort).
        if (hasVariants) {
          try {
            const variantRows = adminUrlImport?.variants?.length
              ? generateImportedVariantRows(productId)
              : generateVariantRows({
                  productId,
                  basePrice: Number(savedPricing.listingPrice || 0),
                  totalStock: Number(formData.stock_quantity || 0),
                });
            if (variantRows.length) {
              // Clear existing variants first (best effort; ignore if table/RLS differs)
              try {
                await supabase.from('product_variants').delete().eq('product_id', productId);
              } catch {
                // ignore
              }

              let payloadRows: any[] = variantRows.map((r) => ({ ...r }));
              let variantInsertError: any = null;
              for (let attempt = 0; attempt < 12; attempt++) {
                const res = await supabase.from('product_variants').insert(payloadRows).select('id').limit(1);
                if (!res.error) {
                  variantInsertError = null;
                  break;
                }
                variantInsertError = res.error;
                const message = String((res.error as any)?.message || '');
                const missing = extractMissingColumnName(message);
                if (missing) {
                  payloadRows = payloadRows.map((row) => {
                    const next = { ...row };
                    delete (next as any)[missing];
                    return next;
                  });
                  continue;
                }
                break;
              }
              if (variantInsertError) throw variantInsertError;

              // Mark product as having variants when supported.
              try {
                await supabase.from('products').update({ has_variants: true }).eq('id', productId);
              } catch {
                // ignore
              }
            }
          } catch (e) {
            if (adminUrlImport) throw e;
            console.warn('[ProductForm] variant generation failed (non-fatal):', e);
          }
        }
      } else {
        // Create product
        createProductIdRef.current = resolveStableProductSubmissionId(createProductIdRef.current);
        let insertPayload: any = {
            id: createProductIdRef.current,
            title: formData.title,
            description: formData.description,
            price: savedPricing.listingPrice,
            commission_rate: 0,
            commission_type: 'flat_rate',
            flat_commission_amount: affiliateEnabled ? savedPricing.affiliateAmount : 0,
            images: formData.images,
            videos: formData.videos,
            tags: mergedTags,
            category: normalizedCategoryName,
            beezio_category_id: normalizedCategoryId,
            listing_contact_policy_accepted_at: policyAcceptedAt,
            stock_quantity: restaurantWindow?.capacity ?? formData.stock_quantity,
            is_subscription: formData.is_subscription,
            subscription_interval: formData.is_subscription ? formData.subscription_interval : null,
            seller_amount: savedPricing.sellerAmount,
            seller_ask: savedPricing.sellerAmount,
            seller_ask_price: savedPricing.sellerAmount,
            supplier_cost_amount: savedPricing.supplierCost,
            seller_markup_amount: savedPricing.sellerMarkup,
            affiliate_payout_amount: affiliateEnabled ? savedPricing.affiliateAmount : 0,
            shipping_reserve_amount: savedPricing.shippingIncludedAmount,
            influencer_allocation_amount: savedPricing.referralAmount,
            paypal_processing_allowance: savedPricing.processingFee,
            base_cost_cents: Math.round(savedPricing.supplierCost * 100),
            markup_type: 'flat',
            markup_value: Math.round(savedPricing.sellerMarkup * 100),
            platform_fee: savedPricing.platformFee,
            processing_fee: savedPricing.processingFee,
            seller_id: user.id,
            ...vendorDetails,
            ...pickupDetails,
            shipping_options: normalizedShippingOptions,
            requires_shipping: requiresShipping,
            shipping_price: shippingCharge,
            shipping_cost: shippingCharge,
            base_weight_oz: isDigitalProduct ? 0 : Number(formData.base_weight_oz) || 0,
            package_length_in: isDigitalProduct ? null : Number((formData as any).package_length_in) || 0,
            package_width_in: isDigitalProduct ? null : Number((formData as any).package_width_in) || 0,
            package_height_in: isDigitalProduct ? null : Number((formData as any).package_height_in) || 0,
            is_digital: isDigitalProduct,
            digital_download_bucket: isDigitalProduct ? (formData as any).digital_download_bucket : null,
            digital_download_path: isDigitalProduct ? (formData as any).digital_download_path : null,
            digital_download_filename: isDigitalProduct ? (formData as any).digital_download_filename : null,
            digital_download_content_type: isDigitalProduct ? (formData as any).digital_download_content_type : null,
            digital_download_file_size: isDigitalProduct ? (formData as any).digital_download_file_size : null,
            digital_download_limit: isDigitalProduct ? Math.max(1, Number((formData as any).digital_download_limit || 5)) : null,
            digital_download_instructions: isDigitalProduct ? (formData as any).digital_download_instructions : null,
            digital_return_policy_notice: isDigitalProduct ? (formData as any).digital_return_policy_notice : null,
            affiliate_enabled: affiliateEnabled,
            affiliate_commission_type: 'flat',
            affiliate_commission_value: affiliateEnabled ? savedPricing.affiliateAmount : 0,
             calculated_customer_price: savedPricing.listingPrice,
             status: requiresManualReview ? 'draft' : (affiliateEnabled || listDirect) ? 'active' : 'store_only',
             is_promotable: affiliateEnabled && !requiresManualReview,
             is_active: !requiresManualReview,
             has_variants: hasVariants,
             ...importedSourcePayload,
           };

        // Schema-tolerant insert: drop missing keys and retry (for staged DB rollouts).
        let newProduct: any = null;
        let lastError: any = null;
        const insertWithColumnHealing = async (payload: any) => {
          const working = { ...payload };
          let data: any = null;
          let error: any = null;
          for (let attempt = 0; attempt < 8; attempt++) {
            const res = await supabase
              .from('products')
              .upsert([working], { onConflict: 'id' })
              .select()
              .single();
            if (!res.error) {
              data = res.data;
              error = null;
              break;
            }
            error = res.error;
            const message = String((res.error as any)?.message || '');
            const missing = extractMissingColumnName(message);
            if (missing && missing !== 'distribution_scope' && missing !== 'marketplace_pricing_version' && (!showcaseOnly || !['tags', 'status', 'is_active', 'affiliate_enabled', 'is_promotable', 'direct_marketplace_listing'].includes(missing)) && !isLocalListing && Object.prototype.hasOwnProperty.call(working, missing)) {
              delete working[missing];
              continue;
            }
            break;
          }
          return { data, error, payload: working };
        };

        const sellerIdCandidates = Array.from(
          new Set(
            [
              user.id,
              sellerProfileId,
              profile?.id,
            ]
              .map((v) => (v ? String(v).trim() : ''))
              .filter((v) => v.length > 0)
          )
        );

        for (const candidate of sellerIdCandidates) {
          insertPayload.seller_id = candidate;
          const result = await insertWithColumnHealing(insertPayload);
          newProduct = result.data;
          lastError = result.error;
          insertPayload = result.payload;
          if (!lastError) break;
          if (!isSellerIdError(lastError)) break;
        }
        
        if (lastError) throw lastError;
        
        // Set the product ID for image uploads
        if (newProduct?.id) {
          setCurrentProductId(newProduct.id);
          setCreatedProductId(newProduct.id);
          savedProductId = newProduct.id;
          // Ensure the item is present in the seller's storefront list + ordering dashboard.
          if (!isLocalListing || !localStandalone) await ensureSellerProductInOrder({ sellerId: sellerProfileId, productId: newProduct.id });

          // Optional: create variants for this product (best-effort).
          if (hasVariants) {
            try {
              const variantRows = adminUrlImport?.variants?.length
                ? generateImportedVariantRows(newProduct.id)
                : generateVariantRows({
                    productId: newProduct.id,
                    basePrice: Number(savedPricing.listingPrice || 0),
                    totalStock: Number(formData.stock_quantity || 0),
                  });
              if (variantRows.length) {
                let payloadRows: any[] = variantRows.map((r) => ({ ...r }));
                let variantInsertError: any = null;
                for (let attempt = 0; attempt < 12; attempt++) {
                  const res = await supabase.from('product_variants').insert(payloadRows).select('id').limit(1);
                  if (!res.error) {
                    variantInsertError = null;
                    break;
                  }
                  variantInsertError = res.error;
                  const message = String((res.error as any)?.message || '');
                  const missing = extractMissingColumnName(message);
                  if (missing) {
                    payloadRows = payloadRows.map((row) => {
                      const next = { ...row };
                      delete (next as any)[missing];
                      return next;
                    });
                    continue;
                  }
                  break;
                }
                if (variantInsertError) throw variantInsertError;

                // Mark product as having variants when supported.
                try {
                  await supabase.from('products').update({ has_variants: true }).eq('id', newProduct.id);
                } catch {
                  // ignore
                }
              }
            } catch (e) {
              if (adminUrlImport) throw e;
              console.warn('[ProductForm] variant generation failed (non-fatal):', e);
            }
          }
        }
      }

      if (savedProductId && !isLocalListing && storefrontsForSave.length > 0) {
        const ownedIds = storefrontsForSave.map((storefront) => storefront.id);
        const { error: clearStoreError } = await supabase
          .from('storefront_products')
          .delete()
          .eq('product_id', savedProductId)
          .in('storefront_id', ownedIds);
        if (clearStoreError) throw clearStoreError;

        if (storefrontIdsForSave.length > 0) {
          const { error: assignStoreError } = await supabase
            .from('storefront_products')
            .insert(storefrontIdsForSave.map((storefrontId, position) => ({
              storefront_id: storefrontId,
              product_id: savedProductId,
              position,
            })));
          if (assignStoreError) throw assignStoreError;
        }
      }

      if (savedProductId && !isLocalListing && !requiresManualReview && affiliateEnabled) {
        await forceMarketplaceListing(savedProductId);
      }

      const marketplaceStatus = requiresManualReview || (!affiliateEnabled && !listDirect) ? 'store_only' : 'marketplace';
      setCreatedMarketplaceStatus(marketplaceStatus);
      setSuccess(
        requiresManualReview
          ? `${isService ? 'Service' : 'Restaurant special'} saved for review. ${reviewSummary}`
          : showcaseOnly ? 'Showcase saved to your storefront. Shoppers cannot buy it on Beezio.'
          : affiliateEnabled
          ? 'Product saved. Eligible affiliates can find it in Find affiliate offers when it is available.'
          : marketplaceStatus === 'marketplace'
          ? 'Product saved and listed in the marketplace.'
          : 'Product saved to your store (not listed in marketplace).'
      );
      setError(null);

      window.scrollTo({ top: 0, behavior: 'smooth' });

      if (addAnother) {
        setMealWindow({ startsAt: '', endsAt: '', capacity: 1 });
        setPickupMode(restaurantPickup || localListing ? 'pickup' : 'shipping');
        if (!localListing) {
          setPickupState('');
          setPickupZip('');
        }
        setLocalStandalone(true);
        setItemCondition('');
        setConditionNotes('');
        setMerchandiseType('');
        setDirectMarketplace(true);
        setListingMode('sell');
        setDirectDeal(directDealOffer);
        setTimeout(() => {
          resetForm();
        }, 600);
      }

    } catch (err: any) {
      try {
        console.error('Error creating product:', err);
        console.error('Error creating product (serialized):', JSON.stringify(err, Object.getOwnPropertyNames(err)));
      } catch {
        // ignore
      }
      const message =
        (err && (err.message || err.error_description || err.details || err.hint)) ||
        (typeof err === 'string' ? err : null) ||
        'Failed to create product';
      setError(String(message));
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="text-sm font-medium text-gray-600">Loading account access...</div>
      </div>
    );
  }

  if (isDigitalCommercePaused(formData)) {
    return (
      <div className="mx-auto max-w-2xl p-8">
        <h1 className="text-2xl font-bold">{DIGITAL_COMMERCE_PAUSED}</h1>
        <p className="my-3">This listing and past purchases have not been deleted.</p>
        <button type="button" className="underline" onClick={() => navigate('/dashboard')}>Back to dashboard</button>
      </div>
    );
  }

  if (buyerOnlyAccount) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="w-full max-w-xl rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-amber-700">Customer Account</p>
          <h1 className="mt-2 text-2xl font-bold text-gray-900">Business tools are not active on this account</h1>
          <p className="mt-3 text-sm leading-6 text-gray-700">
            This login can still view purchases, receipts, and support in the customer dashboard. To sell products,
            promote products, or refer sellers and affiliates, register for a Beezio business account.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => navigate('/account')}
              className="inline-flex justify-center rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Customer dashboard
            </button>
            <button
              type="button"
              onClick={() => navigate('/signup')}
              className="inline-flex justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Open business account
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Clean Header */}
      <div className="bg-[#ffcc00] border-b border-gray-200">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h1 className="text-2xl font-bold text-black">Add New Product</h1>
                <p className="text-sm text-gray-700">Add your product details and photos, then publish it to your store.</p>
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <button
                  onClick={() => handleSubmit(undefined, true)}
                  disabled={loading || digitalUploadLoading}
                  className="w-full bg-white border border-gray-300 text-gray-900 px-5 py-2.5 rounded-lg font-semibold hover:bg-gray-50 disabled:bg-gray-200 transition-all sm:w-auto"
                >
                  {loading ? 'Saving...' : 'Save & Add Another'}
                </button>
                <button
                  onClick={() => handleSubmit()}
                  disabled={loading || digitalUploadLoading}
                  className="w-full bg-black hover:bg-gray-800 disabled:bg-gray-400 text-white px-6 py-2.5 rounded-lg font-semibold shadow-md hover:shadow-lg transition-all duration-200 sm:w-auto"
                >
                  {loading ? 'Saving...' : editMode ? 'Update Product' : 'Save Product'}
                </button>
              </div>
            </div>
        </div>
      </div>

      {/* Alerts */}
      {(error || success) && (
        <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-6 space-y-3">
          {error && (
            <div className="bg-red-50 border-2 border-red-500 text-red-800 px-6 py-4 rounded-lg">
              <div className="font-semibold">Error</div>
              <div className="mt-1">{error}</div>
            </div>
          )}

          {success && (
            <div className="bg-green-50 border-2 border-green-500 text-green-800 px-6 py-4 rounded-lg">
              <div className="font-semibold">Success</div>
              <div className="mt-1">{success}</div>
              <div className="mt-3 flex flex-wrap gap-2">
                {createdProductId && !isService && !isRestaurantSpecial && (
                  <button
                    type="button"
                    onClick={() => goTo(`/product/${createdProductId}`)}
                    className="px-4 py-2 rounded-lg bg-white border border-green-200 text-green-900 font-semibold hover:bg-green-50"
                  >
                    View product
                  </button>
                )}
                {createdMarketplaceStatus === 'marketplace' && (
                  <button
                    type="button"
                    onClick={() => goTo('/marketplace')}
                    className="px-4 py-2 rounded-lg bg-green-600 text-white font-semibold hover:bg-green-700"
                  >
                    Go to marketplace
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSuccess ? onSuccess() : goTo('/dashboard?section=seller&tab=products')}
                  className="px-4 py-2 rounded-lg bg-white border border-gray-200 text-gray-900 font-semibold hover:bg-gray-50"
                >
                  Go to products
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {showLegacyInlineAlerts && error && (
        <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-6">
          <div className="bg-red-50 border-2 border-red-500 text-red-700 px-6 py-4 rounded-lg">
            ⚠️ {error}
          </div>
        </div>
      )}

      {showLegacyInlineAlerts && success && (
        <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-6">
          <div className="bg-green-50 border-2 border-green-500 text-green-700 px-6 py-4 rounded-lg">
            ✅ {success}
          </div>
        </div>
      )}

      {showStickyAlert && (error || success) && (
        <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] xl:bottom-4 left-1/2 z-50 w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2">
          <div
            className={[
              'rounded-xl border shadow-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3',
              error ? 'bg-red-50 border-red-200' : 'bg-green-50 border-green-200',
            ].join(' ')}
            role="status"
            aria-live="polite"
          >
            <div className="min-w-0 flex-1">
              <div className={['font-semibold', error ? 'text-red-900' : 'text-green-900'].join(' ')}>
                {error ? 'Save failed' : 'Saved'}
              </div>
              <div className={['text-sm break-words', error ? 'text-red-800' : 'text-green-800'].join(' ')}>
                {error || success}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {createdProductId && !error && !isService && !isRestaurantSpecial && (
                <button
                  type="button"
                  onClick={() => goTo(`/product/${createdProductId}`)}
                  className="px-3 py-2 rounded-lg bg-white border border-gray-200 text-gray-900 font-semibold hover:bg-gray-50"
                >
                  View product
                </button>
              )}
              {createdMarketplaceStatus === 'marketplace' && !error && (
                <button
                  type="button"
                  onClick={() => goTo('/marketplace')}
                  className="px-3 py-2 rounded-lg bg-black text-white font-semibold hover:bg-gray-800"
                >
                  Marketplace
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowStickyAlert(false)}
                className="px-3 py-2 rounded-lg bg-white border border-gray-200 text-gray-900 font-semibold hover:bg-gray-50"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Form - Single Column */}
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-24 sm:py-8 sm:pb-28">
        <form onSubmit={handleSubmit} className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-8 space-y-6">
          {adminUrlImport ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="text-sm font-black text-emerald-950">
                {adminUrlImport.manualEntry ? 'Phone Quick Add' : 'Admin URL import ready for final review'}
              </div>
              <p className="mt-1 text-sm leading-6 text-emerald-900">
                Source: {adminUrlImport.supplierName || adminUrlImport.sourcePlatform} · Brand storefront: {adminUrlImport.storefrontName || 'choose below'}
                {!adminUrlImport.manualEntry ? ` · Wholesale: $${Number(adminUrlImport.wholesalePrice || 0).toFixed(2)} · Variants: ${adminUrlImport.variants.length}` : ''}
              </p>
              <p className="mt-2 text-xs leading-5 text-emerald-800">
                {adminUrlImport.manualEntry
                  ? 'Add the title, category, at least one photo, your payout amount, and the affiliate amount. The supplier URL is already saved; optional variants and shipping can stay closed.'
                  : 'Confirm the title, description, images, pricing, affiliate terms, shipping, inventory, claims, labels, and destination brand below. Saving will preserve the supplier URL and reviewed variant data.'}
              </p>
            </div>
          ) : null}
          {adminUrlImport?.manualEntry ? (
            <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <div className="text-sm font-black text-slate-950">Wholesale cost and your markup</div>
              <p className="mt-1 text-xs leading-5 text-slate-700">Enter what the supplier charges and what you want to add. Beezio will carry the resulting seller payout into the pricing section below.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <label className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  Wholesale cost
                  <span className="relative mt-1 block">
                    <span className="absolute left-3 top-3 text-slate-500">$</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={adminUrlImport.wholesalePrice}
                      onChange={(event) => updateManualImportPricing({ wholesalePrice: Math.max(0, Number(event.target.value) || 0) })}
                      className="w-full rounded-lg border border-amber-300 bg-white py-3 pl-8 pr-3 text-base text-slate-950"
                    />
                  </span>
                </label>
                <label className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  Markup type
                  <select
                    value={adminUrlImport.markupType}
                    onChange={(event) => updateManualImportPricing({ markupType: event.target.value === 'flat' ? 'flat' : 'percent' })}
                    className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-3 py-3 text-base normal-case text-slate-950"
                  >
                    <option value="percent">Percentage</option>
                    <option value="flat">Flat dollars</option>
                  </select>
                </label>
                <label className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  Markup
                  <span className="relative mt-1 block">
                    {adminUrlImport.markupType === 'flat' ? <span className="absolute left-3 top-3 text-slate-500">$</span> : null}
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={adminUrlImport.markupValue}
                      onChange={(event) => updateManualImportPricing({ markupValue: Math.max(0, Number(event.target.value) || 0) })}
                      className={`w-full rounded-lg border border-amber-300 bg-white py-3 text-base text-slate-950 ${adminUrlImport.markupType === 'flat' ? 'pl-8 pr-3' : 'px-3 pr-8'}`}
                    />
                    {adminUrlImport.markupType === 'percent' ? <span className="absolute right-3 top-3 text-slate-500">%</span> : null}
                  </span>
                </label>
              </div>
              <div className="mt-3 rounded-lg bg-white px-3 py-2 text-sm font-bold text-slate-900">
                Your seller payout: ${(pricingSeed.supplierCost + pricingSeed.sellerMarkup).toFixed(2)}
              </div>
            </section>
          ) : null}
          {!isLocalListing && ownedStorefronts.length > 0 && (
            <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <div className="text-sm font-bold text-slate-950">Choose the brand storefront</div>
              <p className="mt-1 text-sm text-slate-700">
                This controls which branded store sells the product. Select more than one only when the same product belongs in multiple stores.
              </p>
              {storefrontsLoading ? (
                <p className="mt-3 text-sm text-slate-600">Loading your storefronts...</p>
              ) : (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {ownedStorefronts.map((storefront) => {
                    const checked = selectedStorefrontIds.includes(storefront.id);
                    return (
                      <label key={storefront.id} className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 ${checked ? 'border-amber-500 bg-white' : 'border-amber-200 bg-amber-50/50'}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => setSelectedStorefrontIds((current) =>
                            current.includes(storefront.id)
                              ? current.filter((id) => id !== storefront.id)
                              : [...current, storefront.id]
                          )}
                          className="rounded border-slate-300"
                        />
                        <span>
                          <span className="block text-sm font-semibold text-slate-950">{storefront.name}</span>
                          <span className="block text-xs text-slate-600">beezio.co/store/{storefront.slug}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Product Title */}
          <div>
            <label className="block text-sm font-bold text-gray-900 mb-2">
              Product Title <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="title"
              value={formData.title}
              onChange={handleInputChange}
              required
              placeholder="e.g., Wireless Headphones"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:border-[#ffcc00] focus:ring-2 focus:ring-[#ffcc00]/20"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-bold text-gray-900 mb-2">
              Description
            </label>
            <textarea
              name="description"
              value={formData.description}
              onChange={handleInputChange}
              rows={4}
              placeholder={isRestaurantSpecial ? 'Include what the meal covers, when and where it can be redeemed, and any restrictions.' : 'Describe your product features and benefits...'}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:border-[#ffcc00] focus:ring-2 focus:ring-[#ffcc00]/20 resize-none"
            />
          </div>

          {/* Product Type */}
          {!isLocalListing && !isService && !isRestaurantSpecial && <div>
            <label className="block text-sm font-bold text-gray-900 mb-2">
              Product Type <span className="text-red-500">*</span>
            </label>
            <div className="grid gap-3">
              <button
                type="button"
                onClick={() => setProductType(false)}
                className={`rounded-xl border px-4 py-4 text-left transition ${formData.is_digital ? 'border-gray-200 bg-white text-gray-700 hover:border-gray-300' : 'border-[#ffcb05] bg-amber-50 text-gray-900 shadow-sm'}`}
              >
                <div className="font-semibold">Physical Product</div>
                <div className="mt-1 text-sm text-gray-600">Ships to the buyer and uses fulfillment tracking.</div>
              </button>
              {DIGITAL_COMMERCE_ENABLED && <button type="button" onClick={() => setProductType(true)} className={`rounded-xl border px-4 py-4 text-left ${formData.is_digital ? 'border-[#ffcb05] bg-amber-50' : 'border-gray-200 bg-white'}`}>
                <div className="font-semibold text-gray-900">Digital Download</div>
                <div className="mt-1 text-sm text-gray-600">Deliver a private file after verified payment. Standard Beezio fees and affiliate settings apply; no shipping.</div>
              </button>}
            </div>
          </div>}

          <div>
            <label className="block text-sm font-bold text-gray-900 mb-2">
              Category <span className="text-red-500">*</span>
            </label>
            <select
              name="category_id"
              value={selectedCategoryId}
              onChange={handleInputChange}
              required
              disabled={formData.is_digital === true}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:border-[#ffcc00] focus:ring-2 focus:ring-[#ffcc00]/20"
            >
              <option value="">Select a category...</option>
              {!formData.is_digital && selectedCategoryId && !categories.some(category => category.id === selectedCategoryId) && (
                <option value={selectedCategoryId}>{selectedCategoryLabel}</option>
              )}
              {formData.is_digital && (
                <option value={digitalCategoryId}>Digital Products</option>
              )}
              {categories.filter((c) => !isDigitalCategoryOption(c)).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {formData.is_digital === true && (
              <p className="mt-2 text-xs text-gray-600">
                Publish with affiliate marketing or direct marketplace listing to appear in the Digital Products category.
              </p>
            )}
          </div>

          {!isService && !formData.is_digital && (
            <fieldset className="grid gap-3 rounded-xl border p-4">
              <legend className="px-2 font-bold">Merchandise details</legend>
              <label className="grid gap-1">
                Item condition
                <select className="min-h-11 rounded border p-2" value={itemCondition}
                  onChange={(event) => setItemCondition(event.target.value)}>
                  <option value="">Select condition (optional)</option>
                  {ITEM_CONDITIONS.map((condition) => <option key={condition}>{condition}</option>)}
                </select>
              </label>
              <label className="grid gap-1">
                Merchandise type
                <select className="min-h-11 rounded border p-2" value={merchandiseType}
                  onChange={(event) => setMerchandiseType(event.target.value)}>
                  <option value="">Select type (optional)</option>
                  {MERCHANDISE_TYPES.map((type) => <option key={type}>{type}</option>)}
                </select>
              </label>
              <label className="grid gap-1">
                Condition notes
                <textarea className="rounded border p-2" maxLength={2000} value={conditionNotes}
                  onChange={(event) => setConditionNotes(event.target.value)}
                  placeholder="Describe wear, damage, missing pieces or repairs." />
              </label>
            </fieldset>
          )}

          {offersListingChoice && <fieldset className="grid gap-3 rounded-xl border p-4">
            <legend className="px-2 font-bold">Where should this product appear?</legend>
            <label className="flex items-start gap-2">
              <input type="radio" name="product-listing-mode" value="showcase" checked={showcaseOnly} onChange={() => setListingMode('showcase')} />
              <span><strong>Showcase only</strong><br />Show it in your free storefront. No Beezio checkout or affiliate promotion.</span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="product-listing-mode" value="sell" checked={listingMode === 'sell'} onChange={() => setListingMode('sell')} />
              <span><strong>Sell on Beezio</strong><br />Show it in your storefront and Marketplace. Choose delivery and whether to offer affiliate commission.</span>
            </label>
            {listingMode === 'legacy' && <p>Currently sold through your storefront only. Choose an option to change that.</p>}
          </fieldset>}

          {!showcaseOnly && pickupEnabled && !isService && !formData.is_digital && (
            <fieldset className="grid gap-3 rounded-xl border p-4">
              <legend className="px-2 font-bold">{isLocalListing ? 'Local pickup location' : isRestaurantSpecial ? 'Restaurant location' : 'Delivery options'}</legend>
              {!isLocalListing && !isRestaurantSpecial && <label className="grid gap-1">
                How buyers receive this item
                <select value={pickupMode} onChange={(event) => setPickupMode(event.target.value as PickupMode)} className="min-h-11 rounded-lg border p-2">
                  <option value="shipping">Shipping only</option>
                  <option value="pickup">Local pickup only</option>
                  <option value="both">Shipping or local pickup</option>
                </select>
              </label>}
              {isRestaurantSpecial && <div className="grid gap-3 sm:grid-cols-2">
                {([
                  ['startsAt', 'Redemption starts', '09:00'],
                  ['endsAt', 'Redemption ends', '17:00'],
                ] as const).map(([field, label, defaultTime]) => {
                  const [date, time = ''] = mealWindow[field].split('T');
                  return <fieldset key={field} className="space-y-2">
                    <legend className="font-medium">{label}</legend>
                    <label className="grid gap-1">Date
                      <input required type="date" value={date} className="min-h-11 min-w-0 rounded border p-2"
                        onChange={event => setMealWindow(current => ({
                          ...current, [field]: event.target.value + 'T' + (current[field].split('T')[1] || defaultTime),
                        }))} />
                    </label>
                    <label className="grid gap-1">Time
                      <input required type="time" value={time} className="min-h-11 min-w-0 rounded border p-2"
                        onChange={event => setMealWindow(current => ({
                          ...current, [field]: current[field].split('T')[0] + 'T' + event.target.value,
                        }))} />
                    </label>
                  </fieldset>;
                })}
                <label className="grid gap-1">Maximum meals for this window
                  <input required type="number" min={1} max={1000} value={mealWindow.capacity} className="rounded border p-2"
                    onChange={e => setMealWindow(current => ({ ...current, capacity: Number(e.target.value) }))} />
                </label>
                <p className="text-sm text-slate-600">Times use your device’s time zone. Each redemption window can last up to 24 hours.</p>
              </div>}
              {(isLocalListing || isRestaurantSpecial || pickupMode !== 'shipping') && <>
                {isLocalListing && <label>Pickup city <input required value={localCity} maxLength={80} className="rounded border p-2"
                  onChange={event => setLocalCity(event.target.value)} /></label>}
                <label>Pickup state <input value={pickupState} maxLength={2} className="rounded border p-2"
                  onChange={(event) => setPickupState(event.target.value.toUpperCase().trim())} /></label>
                <label>Pickup ZIP <input value={pickupZip} maxLength={5} inputMode="numeric" className="rounded border p-2"
                  onChange={(event) => setPickupZip(event.target.value.trim())} /></label>
                <p className="text-sm text-gray-600">{isRestaurantSpecial ? 'Include the exact redemption location in the description.' : 'Share the exact meeting location with the buyer after payment.'}</p>
              </>}
            </fieldset>
          )}

          {/* Stock Quantity */}
          {isLocalListing && (hasBusinessPage || !localStandalone) && (
            <label className="flex items-center gap-3 rounded-xl border p-4 text-sm font-semibold">
              <input type="checkbox" checked={!localStandalone} disabled={!hasBusinessPage && localStandalone}
                onChange={event => setLocalStandalone(!event.target.checked)} />
              Show this listing on my business directory page
            </label>
          )}

          {!showcaseOnly && !isService && !formData.is_digital && <div>
            <label className="block text-sm font-bold text-gray-900 mb-2">
              Stock Quantity
            </label>
            <input
              type="number"
              readOnly={managedStock}
              name="stock_quantity"
              value={formData.stock_quantity}
              onChange={handleInputChange}
              min="0"
              placeholder="1"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:border-[#ffcc00] focus:ring-2 focus:ring-[#ffcc00]/20"
            />
          </div>}

          {import.meta.env.VITE_BEEZIO_VENDOR_STOCK_RESERVATIONS === 'true' &&
            editProductId && !managedStock && !formData.is_digital && (
              <button type="button" disabled={adjustingStock} onClick={() => void enableManagedStock()}
                className="min-h-11 rounded-lg border px-3 disabled:opacity-50">
                Enable in-person stock controls
              </button>
            )}
          {!formData.is_digital && managedStock && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={adjustingStock || formData.stock_quantity < 1}
                className="min-h-11 rounded-lg border px-3 disabled:opacity-50"
                onClick={() => void adjustManagedStock(-1)}>
                Mark one sold in person
              </button>
              <button type="button" disabled={adjustingStock}
                className="min-h-11 rounded-lg border px-3 disabled:opacity-50"
                onClick={() => void adjustManagedStock(1)}>
                Restock one
              </button>
              <span role="status" className="text-sm">
                {formData.stock_quantity === 0 ? 'Sold out' : `${formData.stock_quantity} in stock`}
              </span>
            </div>
          )}

          {/* Product Images */}
          <div>
            <label className="block text-sm font-bold text-gray-900 mb-3">
              Product Images
            </label>
            
            {currentProductId && productImages.length > 0 && (
              <div className="mb-4">
                <ImageGallery
                  productId={currentProductId}
                  images={productImages}
                  onImagesChange={setProductImages}
                  canEdit={true}
                />
              </div>
            )}

            <ImageUpload
              bucket="product-images"
              folder="product-form"
              onUploadComplete={handleImageUploadSuccess}
              onUploadError={(message) => setError(message || 'Image upload failed')}
              maxFiles={MAX_IMAGES}
              maxFileSize={10}
            />

            <div className="mt-3 flex flex-col items-start gap-2 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={addPlaceholderImage}
                className="px-3 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
              >
                Use placeholder image
              </button>
              <div className="text-xs text-gray-500">
                Useful if you don't have an image handy.
              </div>
            </div>

            {formData.images.length > 0 && (
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
                {formData.images.map((img, idx) => (
                  <div key={`${img}-${idx}`} className="relative group">
                    <img
                      src={img}
                      alt={`Product ${idx + 1}`}
                      className="w-full h-32 object-cover rounded-lg border border-gray-200"
                    />
                    <button
                      type="button"
                      onClick={() => removeImage(idx)}
                      className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-7 h-7 flex items-center justify-center text-sm opacity-0 group-hover:opacity-100 transition-opacity"
                      aria-label={`Remove image ${idx + 1}`}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {formData.is_digital && (
            <section className="rounded-xl border-2 border-amber-300 bg-amber-50 p-4">
              <label htmlFor="digital-delivery-file" className="mb-2 block text-sm font-bold text-gray-900">
                Digital delivery file <span className="text-red-500">*</span>
              </label>
              <p className="mb-3 text-sm text-gray-600">
                Upload the exact file the buyer should receive. It uploads directly to private storage with progress and automatic retries, then is checked before it can be sold.
              </p>
              <input
                id="digital-delivery-file"
                type="file"
                accept={DIGITAL_ACCEPT}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadDigitalFile(file);
                  e.currentTarget.value = '';
                }}
                disabled={digitalUploadLoading}
                className="block w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm text-gray-900"
              />
              <div className="mt-2 text-xs text-gray-600">
                Private upload limit: 50 MB. PDF, PNG, JPG, TXT, CSV, ZIP, DOCX, XLSX, PPTX. Archives are checked; executable files, macros, nested archives, and active content are blocked.
              </div>
              {digitalUploadLoading && <p className="mt-2 text-sm font-semibold text-amber-800" role="status">{digitalUploadProgress || 'Preparing private upload…'}</p>}
              {formData.digital_download_path ? (
                <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm text-emerald-900">
                  <div className="font-semibold">{formData.digital_download_filename || 'Digital file uploaded'}</div>
                  <div className="mt-1 text-xs">
                    Stored privately and ready for buyer delivery.
                    {Number((formData as any).digital_download_file_size || 0) > 0 ? ` File size: ${Math.max(1, Math.round(Number((formData as any).digital_download_file_size || 0) / 1024))} KB.` : ''}
                  </div>
                </div>
              ) : null}
            </section>
          )}

          {/* Pricing */}
          {!showcaseOnly && <div className="border-t border-gray-200 pt-6">
            <label className="block text-sm font-bold text-gray-900 mb-3">
              Pricing <span className="text-red-500">*</span>
            </label>
              <p className="mb-4 text-sm leading-6 text-gray-600">
                {useItemPricingV2 ? MARKETPLACE_ITEM_PRICING_COPY.affiliate : isService ? 'Set the price and optional affiliate commission for this service tier.' : (formData.is_digital || isRestaurantSpecial || isLocalListing) ? 'Enter your seller ask and the affiliate payout. There is no shipping charge. Review the seller proceeds and the calculated customer price before saving.' : 'Enter your seller ask, the affiliate payout, and the shipping cost. Review the seller proceeds and the calculated customer price before saving.'}
              </p>
              {canSelectItemPricingV2 && !useOrderPricingV4 && (
                <label className="mb-4 flex items-start gap-3 rounded-lg border border-gray-200 p-3 text-sm">
                  <input type="checkbox" checked={useItemPricingV2} disabled={savedItemPricingV2}
                    onChange={event => setItemPricingConsent(event.target.checked)} />
                  <span>Use updated per-item marketplace pricing. {MARKETPLACE_ITEM_PRICING_COPY.fee} {MARKETPLACE_ITEM_PRICING_COPY.affiliate}</span>
                </label>
              )}
              {canSelectOrderPricingV4 && (
                <label className="mb-4 flex items-start gap-3 rounded-lg border border-gray-200 p-3 text-sm">
                  <input type="checkbox" checked={useOrderPricingV4} disabled={savedOrderPricingV4}
                    onChange={event => setOrderPricingV4Consent(event.target.checked)} />
                  <span>Review updated once-per-checkout pricing. First $5 of checkout subtotal is not exempt on larger orders; a checkout totaling $5 or less has no Beezio fee. Payment processing still applies. Review your displayed buyer price before saving.</span>
                </label>
              )}
              {!isService && !formData.is_digital && !isRestaurantSpecial && (
                <p className="mb-4 text-sm text-gray-600">
                  Selling a multipack? List the whole bundle as one product. Put the pack size in the title
                  and count available bundles, not the individual pieces, in inventory.
                </p>
              )}
              <fieldset className="mb-4 space-y-3 rounded-lg border border-gray-200 p-4">
                <legend className="px-2 font-semibold">How to sell this listing</legend>
                <label className="flex items-center gap-3 text-sm font-semibold">
                  <input type="checkbox" checked={formData.affiliate_enabled}
                    onChange={event => setFormData(prev => ({ ...prev, affiliate_enabled: event.target.checked }))} />
                  Offer affiliate commission
                </label>
                <p className="text-sm text-gray-600">Set a payout and save. Once the listing is active and available, it appears automatically in Find affiliate offers. Affiliates can then promote it with a tracked link.</p>
                {(!formData.affiliate_enabled || pricingSeed.affiliateAmount <= 0) && !isLocalListing && !isRestaurantSpecial && !isService && (
                  <>
                    {!offersListingChoice && <label className="flex items-center gap-3 text-sm font-semibold">
                      <input type="checkbox" checked={directMarketplace}
                        onChange={event => setDirectMarketplace(event.target.checked)} />
                      List in the marketplace for direct purchase
                    </label>}
                    {(offersListingChoice ? listingMode === 'sell' : directMarketplace) && (
                      <>
                        <label className="flex items-center gap-3 text-sm font-semibold">
                          <input type="checkbox" checked={directDeal} onChange={event => setDirectDeal(event.target.checked)} />
                          Feature this price on the Direct Deals page
                        </label>
                        <p className="text-sm text-gray-600">Set your seller ask for the deal and check the customer price before publishing.</p>
                      </>
                    )}
                  </>
                )}
                {!formData.is_digital && !isLocalListing && !isRestaurantSpecial && !isService &&
                  ((offersListingChoice ? listingMode === 'sell' : directMarketplace) || (formData.affiliate_enabled && pricingSeed.affiliateAmount > 0)) && (pickupMode === 'pickup' ?
                  <p className="rounded-lg bg-amber-50 p-3 text-sm">Pickup-only listings stay local.</p> :
                  <fieldset className="my-3 rounded-xl border border-amber-200 bg-amber-50/40 p-3">
                    <legend className="px-2 text-sm font-bold">Where shoppers can find this product</legend>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {productMarketChoices.map(choice => <label key={choice.value}
                        className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm">
                        <input type="radio" name="product-market-distribution" value={choice.value}
                          disabled={!hasBusinessPage && choice.value !== 'nationwide'}
                          checked={(distributionScope ?? 'nationwide') === choice.value}
                          onChange={() => setDistributionScope(choice.value)} />
                        <span><strong className="block">{choice.label}</strong><span className="text-slate-600">{choice.description}</span></span>
                      </label>)}
                    </div>
                    <p className="mt-2 text-xs text-slate-600">Market reach is free and doesn’t change your shipping settings.
                      {!hasBusinessPage && <> To choose Local or Statewide, first <a className="underline" href="/business/community">publish your business page</a> with its home town.</>}
                    </p>
                  </fieldset>)}
                {isRestaurantSpecial && <p className="text-sm text-gray-600">Approved pickup offers appear under Restaurant Specials. You choose whether affiliates can promote each offer.</p>}
              </fieldset>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-gray-600 mb-2">
                    {isService ? 'Service amount' : 'Your seller ask'}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-3 text-gray-500">$</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={pricingSeed.supplierCost + pricingSeed.sellerMarkup}
                      onChange={(e) => {
                        const ask = Math.max(0, Number.parseFloat(normalizeMoneyInput(e.target.value)) || 0);
                        setPricingSeed((prev) => ({
                          ...prev,
                          supplierCost: Math.min(prev.supplierCost, ask),
                          sellerMarkup: ask - Math.min(prev.supplierCost, ask),
                        }));
                      }}
                      className="w-full rounded-lg border border-gray-300 py-3 pl-8 pr-3 focus:outline-none focus:border-[#ffcc00] focus:ring-2 focus:ring-[#ffcc00]/20"
                    />
                  </div>
                </div>

                {formData.affiliate_enabled && <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-gray-600 mb-2">
                    Affiliate payout per sale
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-3 text-gray-500">$</span>
                    <input
                      type="number"
                      min={MIN_AFFILIATE_PAYOUT}
                      step="0.01"
                      value={pricingSeed.affiliateAmount}
                      onChange={(e) => setPricingSeed((prev) => ({
                        ...prev,
                        affiliateAmount: Math.max(0, Number.parseFloat(normalizeMoneyInput(e.target.value)) || 0),
                      }))}
                      className="w-full rounded-lg border border-gray-300 py-3 pl-8 pr-3 focus:outline-none focus:border-[#ffcc00] focus:ring-2 focus:ring-[#ffcc00]/20"
                    />
                  </div>
                  <div className="mt-2 text-sm font-semibold text-emerald-700">
                    Affiliate earns ${pricingSeed.affiliateAmount.toFixed(2)} per completed sale.
                  </div>
                  <div className="mt-1 text-xs text-gray-600">You choose the affiliate payout. A worthwhile commission helps affiliates decide to promote your product.</div>
                  {pricingSeed.affiliateAmount <= 0 && <div className="mt-1 text-xs text-gray-600">With no affiliate payout, this item can sell directly but will not be offered for affiliate promotion.</div>}
                </div>}
              </div>
          </div>}

          {!showcaseOnly && (!pickupEnabled || pickupMode !== 'pickup') && !isLocalListing && !isService && !isRestaurantSpecial && !formData.is_digital && (
            <section className="rounded-xl border-2 border-amber-300 bg-amber-50 p-4">
              <div className="font-bold text-gray-950">Shipping cost</div>
              <p className="mt-1 text-sm leading-6 text-gray-700">
                Enter what you need to ship one item. Shipping is added separately at checkout and included in your seller payout.
              </p>
              <div className="mt-4 max-w-xs">
                <label className="mb-2 block text-sm font-semibold text-gray-900" htmlFor="main-shipping-price">
                  Shipping expense per item
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-3 text-gray-500">$</span>
                  <input
                    id="main-shipping-price"
                    type="number"
                    name="shipping_price"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={formData.shipping_price}
                    onChange={handleInputChange}
                    onBlur={(event) =>
                      setFormData((previous) => ({
                        ...previous,
                        shipping_price: parseFloat(normalizeMoneyInput(event.target.value)) || 0,
                      }))
                    }
                    placeholder="4.99"
                    className="w-full rounded-lg border border-gray-300 py-3 pl-8 pr-3 focus:border-[#ffcc00] focus:outline-none focus:ring-2 focus:ring-[#ffcc00]/20"
                  />
                </div>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="item-processing-time" className="block text-sm font-semibold text-gray-900">Processing / production time (optional)</label>
                  <input id="item-processing-time" type="text" maxLength={160}
                    value={(formData.shipping_options as any)?.[0]?.processing_time ?? ''}
                    onChange={event => setFormData(previous => ({ ...previous,
                      shipping_options: [{ ...normalizeShippingOptions(previous.shipping_options, Number(previous.shipping_price) || 0)[0], processing_time: event.target.value }],
                    }))}
                    placeholder="e.g., 2–4 business days before shipping"
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
                </div>
                <div>
                  <label htmlFor="item-shipping-time" className="block text-sm font-semibold text-gray-900">Estimated shipping time *</label>
                  <input id="item-shipping-time" type="text" required maxLength={160}
                    value={(formData.shipping_options as any)?.[0]?.estimated_days ?? ''}
                    onChange={event => setFormData(previous => ({ ...previous,
                      shipping_options: [{ ...normalizeShippingOptions(previous.shipping_options, Number(previous.shipping_price) || 0)[0], estimated_days: event.target.value }],
                    }))}
                    placeholder="e.g., 3–7 business days after shipping"
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
                </div>
              </div>
              <p className="mt-2 text-xs text-gray-600">Set the shipping estimate for this item. Include any made-to-order production time separately. Buyers see these details on the product page.</p>
              <div className="mt-4 space-y-4">
                <p className="text-sm text-gray-700">Set shipping and return terms for this product. Include delivery restrictions, return deadlines, item condition, exceptions, and who pays return shipping.</p>
                {([
                  ['shipping_policy', 'Shipping terms *', 'Where do you ship? Include any restrictions or special delivery instructions.'],
                  ['return_policy', 'Return terms *', 'State whether returns are accepted, the return window, conditions, and who pays return shipping.'],
                ] as const).map(([field, label, placeholder]) => (
                  <div key={field}>
                    <label htmlFor={`item-${field}`} className="block text-sm font-semibold text-gray-900">{label}</label>
                    <textarea id={`item-${field}`} required maxLength={4000} rows={3}
                      value={(formData.shipping_options as any)?.[0]?.[field] ?? ''}
                      onChange={event => setFormData(previous => ({ ...previous,
                        shipping_options: [{ ...normalizeShippingOptions(previous.shipping_options, Number(previous.shipping_price) || 0)[0], [field]: event.target.value }],
                      }))}
                      placeholder={placeholder}
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
                  </div>
                ))}
              </div>
              <details className="mt-4 rounded-lg border border-amber-200 bg-white p-3">
                <summary className="cursor-pointer font-semibold text-gray-900">Cheaper shipping for additional items</summary>
                <label className="mt-3 flex items-start gap-2 text-sm text-gray-800">
                  <input type="checkbox" className="mt-1"
                    checked={(formData.shipping_options as any)?.[0]?.bundle_shipping === true}
                    onChange={(event) => setFormData(previous => ({ ...previous,
                      shipping_options: [{ ...normalizeShippingOptions(previous.shipping_options, Number(previous.shipping_price) || 0)[0],
                        bundle_shipping: event.target.checked,
                        additional_item_cost: (previous.shipping_options as any)?.[0]?.additional_item_cost ?? Number(previous.shipping_price || 0),
                      }],
                    }))} />
                  Offer a lower shipping price when buyers order more eligible items from me
                </label>
                {(formData.shipping_options as any)?.[0]?.bundle_shipping === true && (
                  <div className="mt-3 max-w-xs">
                    <label htmlFor="additional-item-shipping" className="block text-sm font-semibold">Shipping for each additional item ($)</label>
                    <input id="additional-item-shipping" type="number" min="0" max={Number(formData.shipping_price) || 0} step="0.01"
                      value={(formData.shipping_options as any)?.[0]?.additional_item_cost ?? ''}
                      onChange={event => setFormData(previous => ({ ...previous,
                        shipping_options: [{ ...(previous.shipping_options as any)?.[0], additional_item_cost: event.target.value }],
                      }))}
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
                  </div>
                )}
                <p className="mt-3 text-xs leading-5 text-gray-600">Enter what it costs to ship each additional eligible item from your seller account. Buyers pay the normal shipping charge on the first eligible item, then this lower amount for additional eligible items from the same seller. Product prices and commissions do not change. Supplier-quoted shipping is excluded.</p>
              </details>
              <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3">
                <div className="font-semibold text-emerald-900">Customer sees: Shipping at checkout</div>
                <div className="text-sm text-emerald-800">Shipping is calculated at checkout and paid to the seller.</div>
              </div>
            </section>
          )}

          {isService && (
            <fieldset className="grid gap-3 rounded-xl border p-4">
              <legend className="px-2 font-bold">Service area, terms and commissions</legend>
              <label className="grid gap-1">Service type
                <select className="rounded-lg border p-2" value={serviceKind} onChange={event => setServiceKind(event.target.value as ServiceKind)}>
                  {Object.entries(serviceKinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
                </select>
              </label>
              <label className="grid gap-1">Iowa ZIP codes you serve
                <input className="rounded-lg border p-2" required value={serviceZips} onChange={event => setServiceZips(event.target.value)} placeholder="52501, 52553" />
              </label>
              <label className="grid gap-1">Cancellation, refund and rescheduling terms
                <textarea className="rounded-lg border p-2" required maxLength={3000} value={serviceTerms}
                  onChange={event => setServiceTerms(event.target.value)} />
              </label>
              <label className="grid gap-1">Who funds the affiliate commission?
                <select className="rounded-lg border p-2" value={serviceFunding} onChange={event => setServiceFunding(event.target.value as ServiceFunding)}>
                  <option value="buyer_price">Add commission to buyer price</option>
                  <option value="seller_payout">Deduct commission from my payout</option>
                </select>
              </label>
              {serviceQuote ? <label className="flex gap-2 font-semibold">
                <input type="checkbox" checked={confirmedServicePrice === servicePriceKey}
                  onChange={event => setConfirmedServicePrice(event.target.checked ? servicePriceKey : '')} />
                I confirm that I receive {'$'}{(serviceQuote.sellerCents / 100).toFixed(2)}, the qualifying affiliate earns
                {' $'}{(serviceQuote.commissionCents / 100).toFixed(2)}, and the service subtotal before fees and tax is
                {' $'}{(serviceQuote.subtotalCents / 100).toFixed(2)}.
              </label> : <p>Enter a positive service amount. A commission deducted from your payout must be smaller than that amount.</p>}
            </fieldset>
          )}

          {!showcaseOnly && pricingBreakdown && (
            <section className="rounded-xl border-2 border-slate-900 bg-slate-950 p-5 text-white">
              <div className="text-lg font-black">Your listing price</div>
              <p className="mt-1 text-sm text-slate-300">
                {isService ? 'Beezio adds applicable fees to the service subtotal.' : 'Your ask and the affiliate payout stay whole. Beezio handles automatic pricing.'}
              </p>
              <div className="mt-4 rounded-xl bg-[#ffcc00] p-4 text-slate-950">
                <div className="text-sm font-bold uppercase tracking-wide">Final product price</div>
                <div className="mt-1 text-4xl font-black">${Math.max(0, pricingBreakdown.listingPrice - pricingBreakdown.shippingIncludedAmount).toFixed(2)}</div>
                <div className="mt-1 text-sm font-semibold">{(isService || isRestaurantSpecial || isLocalListing || formData.is_digital) ? 'No shipping charge. Applicable tax at checkout.' : 'Shipping & tax at checkout'}</div>
                <div className="mt-2 text-base font-bold">
                  {(isService || isRestaurantSpecial || isLocalListing || formData.is_digital) ? 'Total before tax:' : 'Total including shipping, before tax:'} ${pricingBreakdown.listingPrice.toFixed(2)}
                </div>
                <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-slate-950/20 pt-3 text-sm">
                  <dt>{useItemPricingV2 ? 'Seller gets on a direct sale, before shipping' : 'Seller payout before shipping'}</dt><dd>${pricingBreakdown.sellerAmount.toFixed(2)}</dd>
                  {useItemPricingV2 && pricingBreakdown.affiliateAmount > 0 && <>
                    <dt>Seller gets on an affiliate sale, before shipping</dt>
                    <dd>${Math.max(0, pricingBreakdown.sellerAmount - pricingBreakdown.affiliateAmount).toFixed(2)}</dd>
                  </>}
                  <dt>Affiliate commission</dt><dd>${pricingBreakdown.affiliateAmount.toFixed(2)}</dd>
                  {!useItemPricingV2 && <><dt>Referral allocation</dt><dd>${pricingBreakdown.referralAmount.toFixed(2)}</dd></>}
                  <dt>Beezio fee</dt><dd>${pricingBreakdown.platformFee.toFixed(2)}</dd>
                  <dt>Payment processing allowance</dt><dd>${pricingBreakdown.processingFee.toFixed(2)}</dd>
                  {pricingBreakdown.shippingIncludedAmount > 0 && <>
                    <dt>Included shipping</dt><dd>${pricingBreakdown.shippingIncludedAmount.toFixed(2)}</dd>
                  </>}
                </dl>
                <p className="mt-2 text-sm">
                  Compare this {formData.is_digital || isRestaurantSpecial || isLocalListing ? 'price' : 'delivered total'} with similar products before publishing. Your ask should cover your product costs and profit; choose an affiliate payout that your margin can support.
                </p>
                <div className="mt-2 text-sm">
                  {isService ? 'The final total is shown at checkout.' : <>Estimated checkout total with {(TAX_RATE * 100).toLocaleString('en-US')}% sales tax: <strong>{'$'}{pricingBreakdown.estimatedCheckoutTotal.toFixed(2)}</strong>. Actual tax depends on the customer’s location.</>}
                </div>
              </div>
            </section>
          )}

          {!isService && !formData.is_digital && (
          <div className="border border-gray-200 rounded-xl bg-white p-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <div className="font-bold text-gray-900">Variants</div>
                <div className="text-sm text-gray-600">
                  {adminUrlImport?.variants?.length
                    ? `${adminUrlImport.variants.length} supplier variant${adminUrlImport.variants.length === 1 ? '' : 's'} will be saved with SKU, cost, stock, options, and matching images.`
                    : 'Check this if the product has sizes, colors, or other options.'}
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-sm font-semibold text-gray-900">
                <input
                  type="checkbox"
                  checked={variantConfig.enabled}
                  disabled={Boolean(adminUrlImport?.variants?.length)}
                  onChange={(e) => setVariantConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
                />
                This product has variants
              </label>
            </div>

            {variantConfig.enabled && !adminUrlImport?.variants?.length && (
              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white border border-gray-200 rounded-lg p-4">
                  <div className="font-semibold text-gray-900 mb-2">Sizes</div>
                  <div className="grid grid-cols-3 gap-2 text-sm">
                    {visibleSizeOptions.map((size) => (
                      <label key={size} className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={variantConfig.sizes.includes(size)}
                          onChange={() => toggleVariantValue('sizes', size)}
                        />
                        <span>{size}</span>
                      </label>
                    ))}
                  </div>
                  {variantConfig.sizes.length > 0 && (
                    <div className="mt-2 text-xs text-gray-700">
                      Selected: {variantConfig.sizes.join(', ')}
                    </div>
                  )}
                  <div className="mt-3 flex flex-col sm:flex-row gap-2">
                    <input
                      value={variantConfig.customSize}
                      onChange={(e) => setVariantConfig((prev) => ({ ...prev, customSize: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomVariantValue('sizes');
                        }
                      }}
                      placeholder="Custom size (e.g. 14, 3T)"
                      className="w-full min-w-0 flex-1 px-3 py-2 border border-gray-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => addCustomVariantValue('sizes')}
                      disabled={!variantConfig.customSize.trim()}
                      className="w-full sm:w-auto flex-shrink-0 px-4 py-2 rounded-lg bg-white border border-gray-300 font-semibold hover:bg-gray-50 whitespace-nowrap"
                    >
                      Add custom
                    </button>
                  </div>
                </div>

                <div className="bg-white border border-gray-200 rounded-lg p-4">
                  <div className="font-semibold text-gray-900 mb-2">Colors</div>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    {visibleColorOptions.map((color) => (
                      <label key={color} className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={variantConfig.colors.includes(color)}
                          onChange={() => toggleVariantValue('colors', color)}
                        />
                        <span>{color}</span>
                      </label>
                    ))}
                  </div>
                  {variantConfig.colors.length > 0 && (
                    <div className="mt-2 text-xs text-gray-700">
                      Selected: {variantConfig.colors.join(', ')}
                    </div>
                  )}
                  <div className="mt-3 flex flex-col sm:flex-row gap-2">
                    <input
                      value={variantConfig.customColor}
                      onChange={(e) => setVariantConfig((prev) => ({ ...prev, customColor: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomVariantValue('colors');
                        }
                      }}
                      placeholder="Custom color (e.g. Teal)"
                      className="w-full min-w-0 flex-1 px-3 py-2 border border-gray-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => addCustomVariantValue('colors')}
                      disabled={!variantConfig.customColor.trim()}
                      className="w-full sm:w-auto flex-shrink-0 px-4 py-2 rounded-lg bg-white border border-gray-300 font-semibold hover:bg-gray-50 whitespace-nowrap"
                    >
                      Add custom
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          )}

          <details className="rounded-xl border border-gray-200 bg-gray-50">
            <summary className="cursor-pointer list-none px-4 py-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-bold text-gray-900">Optional selling details</div>
                  <div className="mt-1 text-sm text-gray-600">Open this for {formData.is_digital ? 'download settings, videos, and affiliate settings' : isRestaurantSpecial || isLocalListing ? 'videos and affiliate settings' : 'shipping, videos, and affiliate settings'}.</div>
                </div>
                <div className="shrink-0 rounded-full bg-white px-3 py-1 text-xs font-semibold text-gray-600">
                  Optional
                </div>
              </div>
            </summary>
            <div className="space-y-6 border-t border-gray-200 p-4">
              <div>
                <label className="block text-sm font-bold text-gray-900 mb-3">
                  Product Videos
                </label>
                <p className="mb-3 text-sm text-gray-600">
                  Upload short videos for this product so sellers and affiliates can promote it with motion as well as photos.
                </p>

                <ImageUpload
                  bucket="product-images"
                  folder="product-videos"
                  onUploadComplete={handleVideoUploadSuccess}
                  onUploadError={(message) => setError(message || 'Video upload failed')}
                  maxFiles={MAX_VIDEOS}
                  maxFileSize={15}
                  allowedTypes={PRODUCT_VIDEO_TYPES}
                  preview={false}
                  title="Upload Videos"
                  description="Drag & drop videos here, or click to browse"
                />

                <div className="mt-3 text-xs text-gray-500">
                  Supported formats: MP4, WebM, MOV, and M4V. Keep each video under 15MB.
                </div>

                {formData.videos.length > 0 && (
                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {formData.videos.map((video, idx) => (
                      <div key={`${video}-${idx}`} className="relative group">
                        <video
                          src={video}
                          className="w-full h-48 rounded-lg border border-gray-200 bg-black object-cover"
                          controls
                          playsInline
                          preload="metadata"
                        />
                        <button
                          type="button"
                          onClick={() => removeVideo(idx)}
                          className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-7 h-7 flex items-center justify-center text-sm opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                          aria-label={`Remove video ${idx + 1}`}
                        >
                          x
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {(formData as any).is_digital === true && (
                <div className="border-t border-gray-200 pt-6">
                  <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <label className="mb-2 block text-sm font-semibold text-gray-900">Download limit per purchase</label>
                      <input
                        type="number"
                        name="digital_download_limit"
                        min="1"
                        step="1"
                        value={(formData as any).digital_download_limit}
                        onChange={handleInputChange}
                        className="w-full rounded-lg border border-gray-300 px-4 py-3 focus:outline-none focus:border-[#ffcc00] focus:ring-2 focus:ring-[#ffcc00]/20"
                      />
                      <p className="mt-2 text-xs text-gray-600">
                        Default is 5 downloads per unit purchased. Quantity purchased increases the total available downloads.
                      </p>
                    </div>

                    <div>
                      <label className="mb-2 block text-sm font-semibold text-gray-900">Buyer instructions</label>
                      <textarea
                        name="digital_download_instructions"
                        value={(formData as any).digital_download_instructions}
                        onChange={handleInputChange}
                        rows={4}
                        placeholder="Example: unzip the file, open the PDF first, then follow the setup steps."
                        className="w-full rounded-lg border border-gray-300 px-4 py-3 focus:outline-none focus:border-[#ffcc00] focus:ring-2 focus:ring-[#ffcc00]/20"
                      />
                    </div>
                  </div>

                  <div className="mt-4">
                    <label className="mb-2 block text-sm font-semibold text-gray-900">Digital refund policy notice</label>
                    <textarea
                      name="digital_return_policy_notice"
                      readOnly
                      value={(formData as any).digital_return_policy_notice}
                      onChange={handleInputChange}
                      rows={3}
                      className="w-full rounded-lg border border-gray-300 px-4 py-3 focus:outline-none focus:border-[#ffcc00] focus:ring-2 focus:ring-[#ffcc00]/20"
                    />
                    <p className="mt-2 text-xs text-gray-600">
                      Buyers should be told clearly that downloads are non-refundable after download unless the file is broken or not what was sold.
                    </p>
                  </div>
                </div>
              )}

              {/* Shipping Setup */}
              {!isLocalListing && !isService && !isRestaurantSpecial && !formData.is_digital && (
                <div className="border-t border-gray-200 pt-6">
                  <label className="block text-sm font-bold text-gray-900 mb-2">
                    Advanced shipping details (optional)
                  </label>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <label className="mb-2 block text-sm font-semibold text-gray-900">Package weight (oz)</label>
                      <input
                        type="number"
                        name="base_weight_oz"
                        min="0"
                        step="0.1"
                        value={(formData as any).base_weight_oz}
                        onChange={handleInputChange}
                        placeholder="12"
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:border-[#ffcc00] focus:ring-2 focus:ring-[#ffcc00]/20"
                      />
                      <p className="mt-2 text-xs text-gray-600">
                        Optional for now. Keep this if you want package details on the product record.
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div>
                      <label className="mb-2 block text-sm font-semibold text-gray-900">Package length (in)</label>
                      <input
                        type="number"
                        name="package_length_in"
                        min="0"
                        step="0.1"
                        value={(formData as any).package_length_in}
                        onChange={handleInputChange}
                        placeholder="10"
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:border-[#ffcc00] focus:ring-2 focus:ring-[#ffcc00]/20"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block text-sm font-semibold text-gray-900">Package width (in)</label>
                      <input
                        type="number"
                        name="package_width_in"
                        min="0"
                        step="0.1"
                        value={(formData as any).package_width_in}
                        onChange={handleInputChange}
                        placeholder="8"
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:border-[#ffcc00] focus:ring-2 focus:ring-[#ffcc00]/20"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block text-sm font-semibold text-gray-900">Package height (in)</label>
                      <input
                        type="number"
                        name="package_height_in"
                        min="0"
                        step="0.1"
                        value={(formData as any).package_height_in}
                        onChange={handleInputChange}
                        placeholder="4"
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:border-[#ffcc00] focus:ring-2 focus:ring-[#ffcc00]/20"
                      />
                    </div>
                  </div>
                  <p className="mt-3 text-xs text-gray-600">
                    The customer shipping price is entered in the main pricing section above.
                  </p>
                </div>
              )}

            </div>
          </details>


          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-gray-900">
            <p className="font-semibold">Product images and off-platform contact policy</p>
            <p className="mt-2">Do not put phone numbers, WhatsApp details, email addresses, QR codes, external purchase links, or instructions to buy elsewhere in your product photos, descriptions, or videos. Buyers who find your product on Beezio must complete their purchases through Beezio checkout. Listings that violate this rule may be flagged for review and sellers may be asked to replace an image.</p>
            <p className="mt-2 text-xs text-amber-900">Please check the images themselves, including any text printed on them. Automatic image-text detection is not yet available.</p>
            <label className="mt-3 flex items-start gap-2 font-medium">
              <input type="checkbox" checked={acceptedListingContactPolicy} onChange={(event) => setAcceptedListingContactPolicy(event.target.checked)} required className="mt-1 h-4 w-4" />
              <span>I confirm my listing follows this policy and understand Beezio may request corrections.</span>
            </label>
          </div>

          {/* Bottom submit action */}
          <div className="pt-4">
            <button
              type="submit"
              disabled={loading || digitalUploadLoading}
              className="w-full bg-black text-white rounded-lg py-3 font-semibold shadow-md hover:shadow-lg hover:bg-gray-800 disabled:bg-gray-400 transition-all"
            >
              {loading ? 'Saving...' : editMode ? 'Update Product' : 'Add Product'}
            </button>
          </div>

        </form>
      </div>
    </div>
  );
};

export default ProductForm;
