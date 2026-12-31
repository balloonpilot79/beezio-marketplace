import { paymentsAvailable } from '../utils/freeHostingSignup';
import { isShowcaseOnlyProduct } from '../../shared/productListingMode';
import { getCombinedShippingTotal, getCombinedShippingPolicy, type CombinedShippingPolicy } from '../../shared/combinedShipping';
import { getCartUnitPrice as getOrderCartUnitPrice } from '../../shared/orderPricing';
import { productWithSelectedVariant } from '../../shared/productShipping';
import { getBuyerFacingProductPrice, getProductShipping } from '../utils/buyerPrice';
import { isPublicTestProduct } from '../../shared/publicProductVisibility';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { trackShoppingEvent } from '../lib/shoppingAnalytics';

export interface CartItem {
  id: string;
  productId: string;
  title: string;
  price: number;
  sellerAsk?: number;
  currency?: string;
  affiliateRate?: number;
  quantity: number;
  image: string;
  sellerId: string;
  sellerName: string;
  shippingCost?: number;
  combinedShipping?: CombinedShippingPolicy | null;
  maxQuantity?: number;
  commission_rate?: number;
  commission_type?: 'percentage' | 'flat_rate';
  flat_commission_amount?: number;
  affiliateId?: string;
  storefrontScope?: string;
  affiliateCommissionRate?: number;
  variantId?: string;
  variantName?: string;
  variantAttributes?: Record<string, string>;
  shippingOptionId?: string;
  shippingOptionName?: string;
  shippingOptionCost?: number;
  isSample?: boolean;
  isDigital?: boolean;
}

export interface ShippingOptionSelection {
  id: string;
  name: string;
  cost: number;
  methodCode?: string;
  destinationCountry?: string;
}

interface CartContextType {
  items: CartItem[];
  isCartHydrated: boolean;
  addToCart: (item: Omit<CartItem, 'id'>) => void;
  removeFromCart: (itemId: string) => void;
  updateQuantity: (itemId: string, quantity: number) => void;
  clearCart: () => void;
  getTotalItems: () => number;
  getTotalPrice: () => number;
  getShippingTotal: () => number;
  isInCart: (productId: string) => boolean;
  shippingOption: ShippingOptionSelection | null;
  setShippingOption: (option: ShippingOptionSelection | null) => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export const useCart = () => {
  const context = useContext(CartContext);
  if (context === undefined) {
    // During development/initialization, return safe defaults to prevent crashes
    console.warn('useCart called outside of CartProvider or during initialization, returning safe defaults');
    return {
      items: [],
      isCartHydrated: false,
      addToCart: () => {},
      removeFromCart: () => {},
      updateQuantity: () => {},
      clearCart: () => {},
      getTotalItems: () => 0,
      getTotalPrice: () => 0,
      getShippingTotal: () => 0,
      isInCart: () => false,
      shippingOption: null,
      setShippingOption: () => {},
    };
  }
  return context;
};

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<CartItem[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [shippingOption, setShippingOption] = useState<ShippingOptionSelection | null>(null);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);

  const STORE_SCOPE_KEY = 'beezio-store-scope';
  const LEGACY_CART_KEY = 'beezio-cart';
  const LAST_CART_SCOPE_KEY = 'beezio-last-cart-scope';
  const [storeScope, setStoreScope] = useState<string>(() => localStorage.getItem(STORE_SCOPE_KEY) || 'global');

  const resolveCartKey = (userId: string | null, scope: string) =>
    userId ? `beezio-cart-${scope}-${userId}` : `beezio-cart-${scope}-guest`;
  const resolveShippingKey = (userId: string | null, scope: string) =>
    userId ? `beezio-shipping-${scope}-${userId}` : `beezio-shipping-${scope}-guest`;

  const isCartHydrated = hydratedKey === resolveCartKey(currentUserId, storeScope);

  const loadStoredShippingOption = (userId: string | null, scope: string) => {
    const storageKey = resolveShippingKey(userId, scope);
    const stored = localStorage.getItem(storageKey);
    if (stored) {
      try {
        setShippingOption(JSON.parse(stored));
      } catch {
        setShippingOption(null);
      }
    } else {
      setShippingOption(null);
    }
  };

  const tryParseCart = (raw: string | null): CartItem[] | null => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as CartItem[]) : null;
    } catch {
      return null;
    }
  };

  const loadCartFromKeys = (keys: string[], preferNonEmpty = false) => {
    let firstParsed: { found: true; items: CartItem[]; sourceKey: string } | null = null;

    for (const key of keys) {
      const raw = localStorage.getItem(key);
      if (raw === null) continue;
      const parsed = tryParseCart(raw);
      if (parsed !== null) {
        if (!firstParsed) {
          firstParsed = { found: true as const, items: parsed, sourceKey: key };
        }

        if (!preferNonEmpty || parsed.length > 0) {
          return { found: true as const, items: parsed, sourceKey: key };
        }
      }
    }

    if (firstParsed) {
      return firstParsed;
    }

    return { found: false as const, items: [] as CartItem[], sourceKey: null as string | null };
  };

  useEffect(() => {
    const handleScopeChange = () => {
      const nextScope = localStorage.getItem(STORE_SCOPE_KEY) || 'global';
      setStoreScope(prev => (prev === nextScope ? prev : nextScope));
    };

    window.addEventListener('beezio-store-scope-changed', handleScopeChange);
    window.addEventListener('storage', handleScopeChange);

    return () => {
      window.removeEventListener('beezio-store-scope-changed', handleScopeChange);
      window.removeEventListener('storage', handleScopeChange);
    };
  }, []);

  // Track signed-in user
  useEffect(() => {
    const checkUser = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const userId = session?.user?.id || null;
      if (userId !== currentUserId) {
        setCurrentUserId(userId);
      }
    };

    checkUser();
  }, [currentUserId]);

  // Load cart whenever user or store scope changes
  useEffect(() => {
    setHydratedKey(null);

    const userId = currentUserId;
    const userCartKey = resolveCartKey(userId, storeScope);
    const guestCartKey = resolveCartKey(null, storeScope);
    const lastScope = localStorage.getItem(LAST_CART_SCOPE_KEY);

    if (userId) {
      const candidateKeys = [
        userCartKey,
        guestCartKey,
        ...(lastScope && lastScope !== storeScope ? [resolveCartKey(userId, lastScope), resolveCartKey(null, lastScope)] : []),
        LEGACY_CART_KEY,
      ];
      const loaded = loadCartFromKeys(candidateKeys);
      setItems(loaded.items.filter(item => !isPublicTestProduct({ id: item.productId })));

      // Migrate guest/legacy/previous-scope carts into the current signed-in scope key.
      if (loaded.found && loaded.sourceKey && loaded.sourceKey !== userCartKey) {
        localStorage.setItem(userCartKey, JSON.stringify(loaded.items));
        if (loaded.sourceKey !== LEGACY_CART_KEY) {
          localStorage.removeItem(loaded.sourceKey);
        }
      }
    } else {
      const candidateKeys = [
        guestCartKey,
        ...(lastScope && lastScope !== storeScope ? [resolveCartKey(null, lastScope)] : []),
        LEGACY_CART_KEY,
      ];
      const loaded = loadCartFromKeys(candidateKeys);
      setItems(loaded.items.filter(item => !isPublicTestProduct({ id: item.productId })));

      // Keep guest cart aligned to current scope for stable refresh behavior.
      if (loaded.found && loaded.sourceKey && loaded.sourceKey !== guestCartKey) {
        localStorage.setItem(guestCartKey, JSON.stringify(loaded.items));
      }
    }

    loadStoredShippingOption(userId, storeScope);
    setHydratedKey(resolveCartKey(userId, storeScope));
  }, [currentUserId, storeScope]);

  const baseProductIds = Array.from(new Set(items.filter(item => !item.isSample).map(item => item.productId))).sort().join(',');
  useEffect(() => {
    if (!isCartHydrated || !baseProductIds) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    Promise.all(baseProductIds.split(',').map(async productId => {
      try {
        const response = await fetch(`/api/public/product/get?id=${encodeURIComponent(productId)}&pricing=published`, { signal: controller.signal });
        if (!response.ok) return null;
        const payload = await response.json();
        if (!payload?.product) return null;
        if (items.some(item => item.productId === productId && item.variantId)) {
          const variantResponse = await fetch(`/.netlify/functions/product-variants-public?productId=${encodeURIComponent(productId)}`, { signal: controller.signal });
          if (variantResponse.ok) {
            const variantPayload = await variantResponse.json();
            payload.product.variants = variantPayload.variants || [];
          }
        }
        return [productId, payload.product] as const;
      } catch { return null; }
    })).then(results => {
      if (controller.signal.aborted) return;
      const products = new Map<string, any>();
      for (const row of results) if (row) products.set(row[0], row[1]);
      setItems(current => current.filter(item => !isShowcaseOnlyProduct(products.get(item.productId))).map(item => {
        const product = products.get(item.productId);
        if (!product || item.isSample) return item;
        const variant = item.variantId ? (product.variants || product.product_variants || []).find((v: any) => v.id === item.variantId) : null;
        if (item.variantId && !variant) return item;
        const selected = productWithSelectedVariant(product, variant);
        return { ...item, price: getBuyerFacingProductPrice(selected), shippingCost: getProductShipping(selected), combinedShipping: getCombinedShippingPolicy(selected) };
      }));
    }).finally(() => window.clearTimeout(timeout));
    return () => { controller.abort(); window.clearTimeout(timeout); };
  }, [baseProductIds, currentUserId, storeScope, isCartHydrated]);

  // Save cart to localStorage whenever items change - PER USER + STORE
  useEffect(() => {
    if (!isCartHydrated) return;

    const key = resolveCartKey(currentUserId, storeScope);
    localStorage.setItem(key, JSON.stringify(items));
    localStorage.setItem(LEGACY_CART_KEY, JSON.stringify(items));
    localStorage.setItem(LAST_CART_SCOPE_KEY, storeScope);
  }, [items, currentUserId, storeScope, isCartHydrated]);

  useEffect(() => {
    if (!isCartHydrated) return;

    const key = resolveShippingKey(currentUserId, storeScope);
    if (shippingOption) {
      localStorage.setItem(key, JSON.stringify(shippingOption));
    } else {
      localStorage.removeItem(key);
    }
  }, [shippingOption, currentUserId, storeScope, isCartHydrated]);

  const addToCart = (newItem: Omit<CartItem, 'id'>) => {
    if (!paymentsAvailable) return;
    // Persist origin with the item before navigation or sign-in changes browser scope.
    newItem = { ...newItem, storefrontScope: newItem.storefrontScope || localStorage.getItem(STORE_SCOPE_KEY) || undefined };
    const hasMaxQuantity = typeof newItem.maxQuantity === 'number' && Number.isFinite(newItem.maxQuantity);
    const maxQuantity = hasMaxQuantity ? Math.max(0, Math.floor(newItem.maxQuantity as number)) : null;
    if (maxQuantity === 0) return;

    const matchesLine = (item: CartItem) =>
      item.productId === newItem.productId && item.variantId === newItem.variantId &&
      item.affiliateId === newItem.affiliateId && item.storefrontScope === newItem.storefrontScope;

    const existingQuantity = items.find(matchesLine)?.quantity ?? 0;
    const addedQuantity = maxQuantity === null ? newItem.quantity : Math.min(newItem.quantity, maxQuantity - existingQuantity);
    if (addedQuantity > 0) {
      trackShoppingEvent('add_to_cart', [{ ...newItem, price: getOrderCartUnitPrice(newItem, items), quantity: addedQuantity }], newItem.currency);
    }

    setItems(prevItems => {
      const existingItemIndex = prevItems.findIndex(matchesLine);
      if (existingItemIndex === -1) {
        return [...prevItems, {
          ...newItem,
          ...(maxQuantity !== null ? { maxQuantity } : {}),
          id: `cart-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
        }];
      }

      const updatedItems = [...prevItems];
      const existingItem = updatedItems[existingItemIndex];
      const requestedQuantity = existingItem.quantity + newItem.quantity;
      updatedItems[existingItemIndex] = {
        ...existingItem,
        price: newItem.price,
        quantity: maxQuantity === null ? requestedQuantity : Math.min(requestedQuantity, maxQuantity),
      };
      return updatedItems;
    });
  };

  const removeFromCart = (itemId: string) => {
    setItems(prevItems => prevItems.filter(item => item.id !== itemId));
  };

  const updateQuantity = (itemId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(itemId);
      return;
    }

    setItems(prevItems =>
      prevItems.map(item => {
        if (item.id === itemId) {
          // Check max quantity constraint
          const finalQuantity = item.maxQuantity 
            ? Math.min(quantity, item.maxQuantity) 
            : quantity;
          
          return { ...item, quantity: finalQuantity };
        }
        return item;
      })
    );
  };

  const clearCart = () => {
    setItems([]);
    setShippingOption(null);
    // Also clear from localStorage
    localStorage.setItem(resolveCartKey(currentUserId, storeScope), '[]');
    localStorage.removeItem(resolveShippingKey(currentUserId, storeScope));
    localStorage.setItem(LEGACY_CART_KEY, '[]');
  };

  const getTotalItems = () => {
    return items.reduce((total, item) => total + item.quantity, 0);
  };

  const getTotalPrice = () => {
    return items.reduce((total, item) => total + (getOrderCartUnitPrice(item, items) * item.quantity), 0);
  };

  const getShippingTotal = () => {
    return getCombinedShippingTotal(items);
  };

  const isInCart = (productId: string) => {
    return items.some(item => item.productId === productId);
  };

  const value: CartContextType = {
    items,
    isCartHydrated,
    addToCart,
    removeFromCart,
    updateQuantity,
    clearCart,
    getTotalItems,
    getTotalPrice,
    getShippingTotal,
    isInCart
    ,
    shippingOption,
    setShippingOption
  };

  return (
    <CartContext.Provider value={value}>
      {children}
    </CartContext.Provider>
  );
};
