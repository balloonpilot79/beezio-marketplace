import {NATIONAL_GIVEAWAY_PUBLIC_ACTIVE} from '../../shared/nationalGiveaway';
import {localShareFacts as snippets,localShareUrl} from '../../shared/localShareCard';
const key = 'beezio:giveaway-share-caption-next';
export const giveawayShareCaptionCount = snippets.length;
export function giveawayShareCaption(index: number, business: string) {
  if(!NATIONAL_GIVEAWAY_PUBLIC_ACTIVE)return businessShareCaption(index,business);
  const normalized = Number.isSafeInteger(index) && index >= 0 ? index % snippets.length : 0;
  return `Discover ${business} on Beezio! ${snippets[normalized]}\nEnter free for a chance to win one nationwide $25 gift card. No purchase, sharing or following required. Free entry & official rules: https://beezio.co/giveaways\nTell your friends to enter, too!`;
}
/** Ordinary business links can outlive a campaign. Don't advertise an expired prize.
 * Keep the rules URL away from the end of text: some native share targets
 * splice the separate item URL directly after the caption. */
export function businessShareCaption(index: number, business: string) {
  const normalized = Number.isSafeInteger(index) && index >= 0 ? index % snippets.length : 0;
  return `Discover ${business} on Beezio! ${snippets[normalized]}\nShop Local, Sell Everywhere.`;
}

function nextCaptionIndex(storage?: Pick<Storage,'getItem'|'setItem'>) {
  let index=0;
  try { const val=Number(storage?.getItem(key)); if(Number.isSafeInteger(val)&&val>=0) index=val%snippets.length; } catch {}
  try { storage?.setItem(key,String((index+1)%snippets.length)); } catch {}
  return index;
}

export function nextGiveawayShareCaption(business: string, storage?: Pick<Storage,'getItem'|'setItem'>) {
  return giveawayShareCaption(nextCaptionIndex(storage), business);
}

export function nextBusinessSharePackage(title:string,url:string,storage?:Pick<Storage,'getItem'|'setItem'>){
 const index=nextCaptionIndex(storage);
 return {index,caption:businessShareCaption(index,title),url:localShareUrl(url,index)};
}
export function nextBusinessShareCaption(business: string, storage?: Pick<Storage,'getItem'|'setItem'>) {
  return businessShareCaption(nextCaptionIndex(storage), business);
}

export function businessShareStorage() {
  try { return typeof window !== 'undefined' ? window.sessionStorage : undefined; } catch { return undefined; }
}

/** Restrict promotional captions to public individual Beezio business pages, not products or private routes. */
export function isBeezioBusinessShareUrl(value: string) {
  try {
    const u = new URL(value, 'https://beezio.co');
    if (u.origin !== 'https://beezio.co') return false;
    return /^\/(?:store|local-business)\/[^/]+\/?$/.test(u.pathname) ||
      /^\/directory\/[a-z]{2}\/[a-z0-9-]+\/(?:node|way|relation)-[0-9]+\/?$/.test(u.pathname);
  } catch { return false; }
}

