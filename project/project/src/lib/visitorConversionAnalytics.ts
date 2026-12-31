// These are funnel actions, not completed conversions unless explicitly confirmed.
// No free-form text, names, URLs, contact information, user or ticket IDs.
export type VisitorAction =
  | 'town_cta_click' | 'local_offer_click' | 'coupon_code_copied' | 'local_event_click' | 'share_preview_open'
  | 'share_channel_click' | 'share_link_copied' | 'giveaway_entry_open'
  | 'giveaway_email_requested' | 'giveaway_email_verified' | 'giveaway_entry_confirmed' | 'business_signup_start' | 'business_claim_start'
  | 'business_claim_submitted';
type Detail = {
  action_kind?: 'explore' | 'shop' | 'sell' | 'earn' | 'business_list' | 'business_claim' | 'official_offer' | 'organizer' | 'facebook' | 'x' | 'native' | 'copy' | 'share' | 'free_entry';
  item_kind?: 'deal' | 'event' | 'business' | 'product';
};
export function trackVisitorAction(event: VisitorAction, fields: Detail = {}) {
  try {
    if (typeof window === 'undefined') return;
    const actions = ['explore','shop','sell','earn','business_list','business_claim','official_offer','organizer','facebook','x','native','copy','share','free_entry'];
    const itemKinds = ['deal','event','business','product'];
    const safe: Record<string,string> = {};
    if (fields.action_kind && actions.includes(fields.action_kind)) safe.action_kind = fields.action_kind;
    if (fields.item_kind && itemKinds.includes(fields.item_kind)) safe.item_kind = fields.item_kind;
    (window as Window & { gtag?: (...args: unknown[]) => void }).gtag?.('event', event, safe);
  } catch { /* Never obstruct a visitor action. */ }
}

// Daytona home is rendered in a shadow root; its existing raw anchors don't
// pass through React's link handlers. Only classify known navigation controls.
export function trackTownActionClick(event: Event) {
  const link=event.composedPath().find(node=>node instanceof HTMLAnchorElement) as HTMLAnchorElement|undefined;
  if(!link)return;
  const raw=link.getAttribute('href')||'';
  const post=link.closest('.deal-post,.event-post');
  if(post && /^https?:\/\//i.test(raw)) {
    const item_kind=post.classList.contains('deal-post')?'deal':'event';
    try {
      if(new URL(raw).hostname!=='beezio.co') trackVisitorAction(item_kind==='deal'?'local_offer_click':'local_event_click',{item_kind,action_kind:item_kind==='deal'?'official_offer':'organizer'});
      else trackVisitorAction('town_cta_click',{item_kind,action_kind:'explore'});
    } catch {}
    return;
  }
  try {
    const url=new URL(raw,location.origin);
    if(url.origin!==location.origin && url.hostname!=='beezio.co')return;
    let action_kind:Detail['action_kind'];
    if(raw==='#sell-a-product'||url.pathname==='/business/products/add'||url.pathname==='/signup'&&url.searchParams.get('intent')==='sell')action_kind='sell';
    else if(raw==='#promote'||url.pathname==='/business/promotions'||url.pathname==='/signup'&&url.searchParams.get('intent')==='community')action_kind='business_list';
    else if(url.pathname==='/marketplace')action_kind='shop';
    else if(url.pathname==='/earn')action_kind='earn';
    else if(/^(?:\/directory\/|\/stores(?:\/|$)|\/events(?:\/|$)|\/deals(?:\/|$))/.test(url.pathname))action_kind='explore';
    else if(url.pathname==='/business/claim')action_kind='business_claim';
    if(action_kind)trackVisitorAction('town_cta_click',{action_kind});
  } catch { /* Unrecognized links are not tracked as conversion actions. */ }
}
