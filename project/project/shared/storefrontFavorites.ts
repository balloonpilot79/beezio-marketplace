import { plainText, publicSocialImage, SEARCH_ORIGIN, storeSearchUrl } from './searchMetadata.ts';

export type StorefrontFavorite = { id:string; name:string; description:string; photo:string; shareImage:string };
export const FAVORITE_SHARE_FACT = 'Local businesses, come join us for FREE! Create your free Beezio store. Check back daily for new deals.';
const slugPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function image(value:unknown) {
  const normalized=publicSocialImage(value);
  if(!normalized) return '';
  const url=new URL(normalized);
  if(url.origin===SEARCH_ORIGIN && /^\/(?:images|share|local|storefront-media)\//.test(url.pathname)) return url.href;
  if(url.hostname==='jzciypbdqkuwrepbfipx.supabase.co' && url.pathname.startsWith('/storage/v1/object/public/')) return url.href;
  return '';
}
export function readStorefrontFavorites(config:unknown):StorefrontFavorite[] {
  const raw=(config as { store_favorites?:unknown }|null)?.store_favorites;
  if(!Array.isArray(raw)) return [];
  const seen=new Set<string>();
  return raw.slice(0,6).flatMap(entry=>{
    if(!entry || typeof entry!=='object')return [];
    const id=typeof entry.id==='string'?entry.id:'';
    const name=plainText(entry.name).slice(0,100);
    const description=plainText(entry.description).slice(0,220);
    const photo=image(entry.photo),shareImage=image(entry.shareImage);
    if(!slugPattern.test(id)||id.length>70||seen.has(id)||!name||!photo)return [];
    seen.add(id);
    return [{id,name,description,photo,shareImage}];
  });
}
export const favoriteUrl=(slug:string,id:string)=>storeSearchUrl(slug)+'?favorite='+encodeURIComponent(id);
export function favoriteShareMetadata(store:{slug:string; name:string; location?:string}, item:StorefrontFavorite) {
  const description=[item.description, store.location || '', FAVORITE_SHARE_FACT].filter(Boolean).join(' · ');
  return {title:item.name+' at '+store.name+' | Beezio',description,canonical:favoriteUrl(store.slug,item.id),image:item.shareImage||item.photo};
}

/** An owner may link their current external menu; never imply Beezio checkout. */
export function normalizePublicMenuLink(value:unknown):string|null {
 if(typeof value!=='string'||value.length>2048)return null;
 try{const url=new URL(value.trim());return url.protocol==='https:'&&!url.username&&!url.password&&!url.port?url.href:null;}catch{return null;}
}
