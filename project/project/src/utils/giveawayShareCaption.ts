const snippets = [
  "Discover eligible ways to earn commissions through Beezio marketplace referrals.",
  "Own a business? Claim your free Beezio business page.",
  "Find local deals and explore businesses before you head out.",
  "Want to sell online? Open a free Beezio storefront.",
  "Want more people discovering your business? Provide a gift card, and Beezio will promote your giveaway.",
] as const;

const key = 'beezio:giveaway-share-caption-next';
export const giveawayShareCaptionCount = snippets.length;
export function giveawayShareCaption(index: number, business: string) {
  const normalized = Number.isSafeInteger(index) && index >= 0 ? index % snippets.length : 0;
  return `Discover ${business} on Beezio! ${snippets[normalized]}\nEnter free for a chance to win one nationwide $25 gift card. No purchase, sharing or following required. Tell your friends to enter, too! https://beezio.co/giveaways`;
}
export function nextGiveawayShareCaption(business: string, storage?: Pick<Storage,'getItem'|'setItem'>) {
  let index=0;
  try { const val=Number(storage?.getItem(key)); if(Number.isSafeInteger(val)&&val>=0) index=val%snippets.length; } catch {}
  try { storage?.setItem(key,String((index+1)%snippets.length)); } catch {}
  return giveawayShareCaption(index,business);
}
