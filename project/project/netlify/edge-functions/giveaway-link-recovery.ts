// Old share composers sometimes attached the actual deal URL directly to the
// last URL of the caption. Recover only that exact malformed Beezio path, not
// arbitrary pasted URLs. A redirect lets the destination's own availability,
// town navigation, and social metadata run normally (including expired deals).
export default function recoverGiveawayLink(request: Request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return;
  const incoming = new URL(request.url);
  if (!new RegExp(config.pattern).test(incoming.pathname)) return;
  const destination = incoming.pathname.replace(/^\/giveawayshttps:\/{1,2}beezio[.]co/, '');
  if (destination.length > 240) return;

  // Retain legitimate attribution/share options; drop unrelated control or
  // redirect parameters. Build a relative Location, never a user-supplied host.
  const query = new URLSearchParams();
  for (const [key, value] of incoming.searchParams) {
    if (value.length <= 512 && /^(?:utm_[a-z_]{1,30}|ref|ambassador|affiliate|uid|code|recruit|influencer|ic|bzshare|bzsv|fbclid|gclid|dclid|msclkid|ttclid)$/.test(key)) {
      query.append(key, value);
    }
  }
  const search = query.toString();
  return new Response(null, {
    status: 302,
    headers: { Location: destination + (search ? '?' + search : ''), 'Cache-Control': 'no-store' },
  });
}

// Netlify may normalize duplicate path slashes before invoking the handler.
// Scope deployment to invalid giveaway-plus-deal paths, never /giveaways itself.
export const config = {
  pattern: '^/giveawayshttps:/{1,2}beezio[.]co/directory/[a-z]{2}/[a-z0-9]+(?:-[a-z0-9]+)*/deals/[a-z0-9]+(?:-[a-z0-9]+)*/?$',
  onError: 'bypass',
};
