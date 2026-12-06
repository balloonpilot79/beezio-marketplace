import { readBusinessDirectoryListing, type BusinessDirectoryListing } from '../../../shared/businessDirectoryListing';
import { SEARCH_APP_ROUTES } from '../../../shared/searchMetadata';
import { isPublicAffiliateProduct, isPublicStoreProduct } from '../../../shared/publicProductVisibility';
import { normalizeStoreSlug } from '../../../src/utils/normalizeStoreSlug';
import { RESERVED_STORE_SLUGS } from '../../../src/utils/storeSlug';

export type SearchStore = { slug: string; name: string; description: string; image: string | null; cover?: string; gallery?: string[]; productCount?: number; previews?: {id:string;title:string;image:string}[]; directory?: BusinessDirectoryListing; directoryOnly?: boolean; listingId?: string; storePath?: string; businessOwnerId?: string };

// Page storefronts and their catalog sources independently.
export async function loadPublicSearchStores(db: any, { ownListingsOnly = false } = {}): Promise<SearchStore[]> {
  const read = async (table: string, fields: string, order: string) => {
    const rows: any[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await db.from(table).select(fields).order(order, { ascending: true }).range(offset, offset + 499);
      if (error) throw new Error(`Public store directory unavailable (${table})`);
      rows.push(...(data || []));
      if (!data || data.length < 500) return rows;
    }
  };
  const [brands, sellers, affiliates, profiles, products, brandProducts, sellerOrder, affiliateProducts] = await Promise.all([
    read('storefronts','id,owner_id,slug,name,description,logo_url,is_active','id'),
    read('store_settings','seller_id,subdomain,store_name,store_description,store_logo,store_banner,layout_config','seller_id'),
    read('affiliate_store_settings','affiliate_id,subdomain,store_name,store_description,store_logo,is_active','affiliate_id'),
    read('profiles','id,user_id,subdomain,full_name,bio,role,primary_role,store_logo_url,avatar_url','id'),
    read('products','id,seller_id,title,images,is_active,status,is_promotable,affiliate_enabled,is_digital,stock_quantity,total_inventory,in_stock,track_inventory,local_listing_standalone','id'),
    read('storefront_products','storefront_id,product_id,placement_source','id'),
    ownListingsOnly ? [] : read('seller_product_order','seller_id,product_id','id'),
    ownListingsOnly ? [] : read('affiliate_products','affiliate_id,product_id,is_active','id'),
  ]);
  const profileByOwner = new Map<string, any>();
  profiles.forEach(profile => {
    if (profile.id) profileByOwner.set(profile.id, profile);
    if (profile.user_id) profileByOwner.set(profile.user_id, profile);
  });
  const canonicalOwner = (id: string) => profileByOwner.get(id)?.id || id;
  const sellerProfile = (row: any) => [row?.role, row?.primary_role].some(role =>
    role === 'seller' || role === 'admin' || role === 'business'
  );
  const directoryCandidates = new Map<string, BusinessDirectoryListing>();
  const candidateRoleIds = new Set<string>();
  sellers.forEach(row => {
    const directory = readBusinessDirectoryListing(row.layout_config?.business_directory);
    const profile = profileByOwner.get(row.seller_id);
    if (!directory || !profile) return;
    directoryCandidates.set(row.seller_id, directory);
    if (!sellerProfile(profile) && profile.user_id) candidateRoleIds.add(profile.user_id);
  });
  const sellerRoleIds = new Set<string>();
  const roleIds = [...candidateRoleIds];
  for (let offset = 0; offset < roleIds.length; offset += 100) {
    const { data, error } = await db.from('user_roles').select('user_id')
      .eq('role', 'seller').eq('is_active', true).in('user_id', roleIds.slice(offset, offset + 100));
    if (error) throw new Error('Could not verify business directory eligibility');
    for (const row of data || []) sellerRoleIds.add(row.user_id);
  }
  const publicProducts = new Map(products.filter(isPublicStoreProduct).map(product => [product.id, product]));
  const previewsByOwner = new Map<string,{id:string;title:string;image:string}[]>();
  const previewsByBrand = new Map<string,{id:string;title:string;image:string}[]>();
  const addPreview = (map:Map<string,{id:string;title:string;image:string}[]>,key:string,product:any) => { const image=Array.isArray(product?.images)?product.images.find((v:any)=>typeof v==='string'&&/^https?:\/\//i.test(v)):null; if(!key||!image)return; const list=map.get(key)||[]; if(list.length<4&&!list.some(p=>p.id===product.id))list.push({id:product.id,title:String(product.title||''),image});map.set(key,list); };
  const memberStoresWithProducts = new Set<string>();
  const brandStoresWithProducts = new Set<string>();

  publicProducts.forEach(product => {
    if (product.seller_id && product.local_listing_standalone !== true) { memberStoresWithProducts.add(canonicalOwner(product.seller_id)); addPreview(previewsByOwner,canonicalOwner(product.seller_id),product); }
  });
  sellerOrder.forEach(row => {
    const product = publicProducts.get(row.product_id);
    const owner = canonicalOwner(row.seller_id);
    if (owner && (canonicalOwner(product?.seller_id) === owner ? product?.local_listing_standalone !== true : isPublicAffiliateProduct(product))) {
      memberStoresWithProducts.add(owner);
    }
  });
  affiliateProducts.forEach(row => {
    if (row.affiliate_id && row.is_active === true && isPublicAffiliateProduct(publicProducts.get(row.product_id))) {
      memberStoresWithProducts.add(canonicalOwner(row.affiliate_id));
    }
  });
  const brandOwnerById = new Map(brands.map(brand => [brand.id, canonicalOwner(brand.owner_id)]));
  brandProducts.forEach(row => {
    const product = publicProducts.get(row.product_id);
    const owner = brandOwnerById.get(row.storefront_id);
    const ownsListing = canonicalOwner(product?.seller_id) === owner && row.placement_source !== 'affiliate' && product?.local_listing_standalone !== true;
    if (owner && (ownsListing || (!ownListingsOnly && isPublicAffiliateProduct(product)))) {
      brandStoresWithProducts.add(row.storefront_id); if(ownsListing)addPreview(previewsByBrand,row.storefront_id,product);
    }
  });
  const logoFor = (row: any, brand: boolean) => {
    if (brand) return row.logo_url || null;
    const profile = profileByOwner.get(row.seller_id || row.affiliate_id || row.id || row.user_id);
    return row.store_logo || row.store_logo_url || profile?.store_logo_url || profile?.avatar_url || row.avatar_url || null;
  };
  const photosFor = (row:any) => ({cover:typeof row.store_banner==='string'&&/^https?:\/\//i.test(row.store_banner)?row.store_banner:undefined,gallery:Array.isArray(row.layout_config?.business_gallery)?row.layout_config.business_gallery.filter((v:any)=>typeof v==='string'&&/^https?:\/\//i.test(v)).slice(0,4):[]});
  const result = new Map<string, SearchStore | null>();
  const unlinked: SearchStore[] = [];
  const inactiveBrands = new Set(brands.filter(r => r.is_active === false).map(r => normalizeStoreSlug(r.slug)));
  const add = (row: any, brand = false) => {
    const rawSlug = String((brand ? row.slug : row.subdomain) || '').trim();
    const slug = normalizeStoreSlug(rawSlug);
    const owner = profileByOwner.get(row.seller_id);
    const directory = owner && (sellerProfile(owner) || sellerRoleIds.has(owner.user_id))
      ? directoryCandidates.get(row.seller_id) : null;
    const validPage = rawSlug === slug && /^[a-z0-9][a-z0-9-]{0,99}$/.test(slug) &&
      !RESERVED_STORE_SLUGS.has(slug) && !SEARCH_APP_ROUTES.has(slug) && !inactiveBrands.has(slug);
    if (!validPage || row.is_active === false || result.has(slug)) {
      if (ownListingsOnly && directory && row.is_active !== false) {
        unlinked.push({ slug: '', listingId: 'directory:' + row.seller_id, name: row.store_name || owner.full_name || directory.category,
          description: row.store_description || '', image: logoFor(row, brand), ...photosFor(row), directory, directoryOnly: true });
      }
      return;
    }
    const hasProducts = brand
      ? brandStoresWithProducts.has(row.id)
      : memberStoresWithProducts.has(canonicalOwner(row.seller_id || row.affiliate_id || row.id));
    result.set(slug, (hasProducts || directory)
      ? { slug, storePath: '/store/' + encodeURIComponent(slug), name: String((brand ? row.name : row.store_name || row.full_name) || slug), description: String((brand ? row.description : row.store_description || row.bio) || ''), image: logoFor(row, brand), ...photosFor(row), previews: brand ? previewsByBrand.get(row.id)||[] : previewsByOwner.get(canonicalOwner(row.seller_id || row.affiliate_id || row.id))||[], ...(directory ? { directory, directoryOnly: !hasProducts, businessOwnerId: owner.user_id || owner.id } : {}) }
      : null);
  };
  // Match the public slug resolver's precedence; never turn buyer profiles into stores.
  brands.forEach(r => add(r,true));
  sellers.forEach(r => add(r));
  if (!ownListingsOnly) affiliates.forEach(r => add(r));
  const settingsOwners = new Set([
    ...sellers.map(r => canonicalOwner(r.seller_id)),
    ...affiliates.map(r => canonicalOwner(r.affiliate_id)),
  ]);
  profiles.filter(r => !settingsOwners.has(r.id) &&
    (sellerProfile(r) || (!ownListingsOnly && String(r.primary_role || r.role).toLowerCase() === 'affiliate')))
    .forEach(r => add(r));
  return [...result.values(), ...unlinked].filter((store): store is SearchStore => store !== null).sort((a,b) => a.name.localeCompare(b.name));
}
