import { getProductShipping, priceBeforeShipping } from './productShipping.ts';
import { productShareImage } from './productShareMetadata.ts';

export const SEARCH_ORIGIN = 'https://beezio.co';
export const DEFAULT_PUBLIC_SHARE_IMAGE = SEARCH_ORIGIN + '/share/beezio-local-wordmark-v1.jpg';
// A crawler needs a public absolute image URL. Use real media first, and an
// honest branded fallback only for page types that have no listing photo.
export function publicSocialImage(...candidates: unknown[]): string | undefined {
  for (const value of candidates) {
    if (typeof value !== 'string' || !/^(?:https:\/\/|\/(?!\/))/i.test(value.trim())) continue;
    try {
      const u = new URL(value.trim(), SEARCH_ORIGIN);
      if (u.protocol !== 'https:' || u.username || u.password) continue;
      const path=decodeURIComponent(u.pathname);
      if (/(?:^|\/)(?:placeholder(?:[.\/-]|$)|bumblebee\.svg$|no[-_]image(?:[.\/-]|$))/i.test(path) || /\.svg$/i.test(path)) continue;
      return u.href;
    } catch { /* Try next real photo. */ }
  }
}

export const escapeHtml = (value: unknown) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export const plainText = (value: unknown) => String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
export const storeSearchUrl = (slug: string) => `${SEARCH_ORIGIN}/store/${encodeURIComponent(slug)}`;
const jsonLd = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

export function injectSearchPage(html: string, page: { title: string; description: string; canonical: string; content: string; schema?: unknown; noindex?: boolean; image?: string | null; social?: {url:string;title:string;description:string;image:string;width:number;height:number}; shareLabel?:string }) {
  const image=publicSocialImage(page.social?.image ?? page.image);
  const imageType=page.social?'image/jpeg':image&&/\.jpe?g(?:[?#]|$)/i.test(image)?'image/jpeg':image&&/\.png(?:[?#]|$)/i.test(image)?'image/png':undefined;
  const tags = `<title>${escapeHtml(page.title)}</title>\n<meta name="description" content="${escapeHtml(page.description)}" />\n<link rel="canonical" href="${escapeHtml(page.canonical)}" />\n<meta name="robots" content="${page.noindex ? 'noindex,follow' : 'index,follow'}" />\n` +
    Object.entries({ 'og:type': 'website', 'og:site_name': page.social?'Beezio Directory & Marketplace':'Beezio', 'og:title': page.social?.title ?? page.title, 'og:description': page.social?.description ?? page.description, 'og:url': page.social?.url ?? page.canonical, ...(image ? { 'og:image': image, 'og:image:secure_url':image, 'og:image:alt':page.title, ...(imageType?{'og:image:type':imageType}:{}), ...(page.social||image===DEFAULT_PUBLIC_SHARE_IMAGE?{'og:image:width':'1200','og:image:height':'630'}:{})} : {}) }).map(([k,v]) => `<meta property="${k}" content="${escapeHtml(v)}" />`).join('\n')+'\n'+
    Object.entries({'twitter:card':image?'summary_large_image':'summary','twitter:title':page.social?.title??page.title,'twitter:description':page.social?.description??page.description,...(image?{'twitter:image':image,'twitter:image:alt':page.title}:{})}).map(([k,v])=>`<meta name="${k}" content="${escapeHtml(v)}" />`).join('\n') +
    (page.shareLabel?`\n<meta property="beezio:listing-label" content="${escapeHtml(page.shareLabel)}" />`:'') +
    (page.schema ? `\n<script type="application/ld+json" id="beezio-search-schema">${jsonLd(page.schema)}</script>` : '');
  let result = html.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\b[^>]*(?:name|property)\s*=\s*["'](?:description|robots|og:[^"']*|twitter:[^"']*|beezio:listing-label)["'][^>]*>/gi, '')
    .replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/gi, '')
    .replace(/<script\b[^>]*id=["']beezio-search-schema["'][^>]*>[\s\S]*?<\/script>/gi, '')
    .replace('</head>', `${tags}\n</head>`);
  // Replace only the React root's initial contents. React mounts the full store normally.
  const root = /<div\b[^>]*id=["']root["'][^>]*>/i.exec(result);
  if (root?.index != null) {
    const start = root.index + root[0].length;
    const divs = /<div\b[^>]*>|<\/div\s*>/gi;
    divs.lastIndex = start;
    let depth = 1, match;
    while ((match = divs.exec(result))) {
      depth += /^<\//.test(match[0]) ? -1 : 1;
      if (depth === 0) {
        result = result.slice(0, start) + `<main style="max-width:1100px;margin:0 auto;padding:32px;font-family:system-ui;color:#18202b;background:white"><a href="/">Beezio</a> · <a href="/stores">Browse stores</a>${page.content}</main>` + result.slice(match.index);
        break;
      }
    }
  }
  return result;
}

export function productSearchData(product: any, id: string, storageOrigin: string) {
  const canonical = `${SEARCH_ORIGIN}/product/${encodeURIComponent(id)}`;
  const title = plainText(product.title || 'Product');
  const description = plainText(product.description || `Shop ${title} on Beezio.`);
  const image = productShareImage(product, SEARCH_ORIGIN, storageOrigin);
  // The public API's normalized price includes shipping; the UI shows it separately.
  const price = priceBeforeShipping(Number(product.calculated_customer_price ?? product.price), getProductShipping(product));
  const currency = /^[A-Z]{3}$/.test(String(product.currency || '').toUpperCase()) ? String(product.currency).toUpperCase() : 'USD';
  const productSchema: any = { '@type': 'Product', '@id': canonical + '#product', name: title, description, url: canonical, ...(image ? { image: [image] } : {}) };
  if (Number.isFinite(price) && price > 0) productSchema.offers = { '@type': 'Offer', url: canonical, price: price.toFixed(2), priceCurrency: currency, availability: 'https://schema.org/InStock' };
  const seller = plainText(product.seller_name || product.profiles?.full_name);
  const content = `<h1>${escapeHtml(title)}</h1>${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(title)}" style="max-width:100%;max-height:400px" />` : ''}<p>${escapeHtml(description)}</p>${Number.isFinite(price) && price > 0 ? `<p>${escapeHtml(currency)} ${price.toFixed(2)} · Shipping calculated at checkout</p>` : ''}${seller ? `<p>Sold by ${escapeHtml(seller)}</p>` : ''}<p><a href="/marketplace">Explore the marketplace</a></p>`;
  return { title: `${title} | Beezio`, shareLabel: seller ? `Sold by: ${seller}` : undefined, description: description.slice(0,300), canonical, image, content,
    schema: { '@context': 'https://schema.org', '@graph': [productSchema, { '@type':'BreadcrumbList', itemListElement:[{ '@type':'ListItem',position:1,name:'Beezio',item:SEARCH_ORIGIN+'/' },{ '@type':'ListItem',position:2,name:'Marketplace',item:SEARCH_ORIGIN+'/marketplace' },{ '@type':'ListItem',position:3,name:title,item:canonical }] }] } };
}

// All concrete top-level app routes take precedence over custom store slugs.
export const SEARCH_APP_ROUTES = new Set(['', 'about', 'account', 'add-product', 'add-product-old', 'admin', 'affiliate', 'affiliate-dashboard-preview', 'affiliate-guide', 'affiliate-signup', 'affiliates', 'ambassadors', 'auth', 'business', 'business-updates', 'buyer-dashboard-preview', 'cart', 'change-password', 'checkout', 'contact', 'contact-support', 'dashboard', 'dashboard-preview', 'debug-sw', 'demo-town', 'digital-products', 'digital-world', 'directory', 'earn', 'earn-by-referring', 'earnings', 'events', 'faq', 'get-started', 'giveaways', 'help-center', 'home', 'how-it-works', 'inbox', 'influencers', 'insurance', 'join', 'join-business', 'local-business', 'local-plan', 'marketplace', 'messages', 'messaging-smoke', 'newsletter', 'onboarding', 'order-confirmation', 'orders', 'picks', 'privacy', 'pricing', 'plans', 'products', 'promoters', 'profile', 'real-estate', 'reset-password', 'returns', 'referrals', 'revolutionary', 'search', 'sell', 'sellers', 'services', 'restaurant-specials', 'deals', 'national-deals', 'following', 'shipping', 'signup', 'start-earning', 'store-builder', 'stores', 'site-index', 'support', 'terms', 'vehicles']);
