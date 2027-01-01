// Pure host policy shared by the browser and Cloudflare Worker. Production-capable mirror artifacts can be checked on an immutable Pages
// preview domain. The same bytes allow account actions only on exact Beezio
// custom domains. Baked protected review artifacts remain permanently read-only.
export const isBeezioProductionHost = (host:string) => host==='beezio.co' || host==='www.beezio.co';
export const isImmutableBeezioReviewHost = (host:string) => /^[a-z0-9-]+\.beezio-coupon-review\.pages\.dev$/.test(host);
export const isBeezioMainPagesHost = (host:string) => /^(?:[a-z0-9-]+\.)?beezio-main\.pages\.dev$/.test(host);
export function releasePreviewPolicy(host:string,baked:boolean,productionMirror:boolean){
 return baked || (productionMirror && !isBeezioProductionHost(host));
}
