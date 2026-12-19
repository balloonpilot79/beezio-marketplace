export const MESSENGER_COMPOSE_URL = 'https://www.messenger.com/new';

export function buildReferralInviteMessage(message: string, referralUrl: string): string {
  const cleanMessage = String(message || '').trim();
  const cleanUrl = String(referralUrl || '').trim();

  return [cleanMessage, cleanUrl].filter(Boolean).join('\n\n');
}

export function buildSmsShareHref(
  message: string,
  referralUrl: string,
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : ''
): string {
  const body = encodeURIComponent(buildReferralInviteMessage(message, referralUrl));
  const separator = /iPad|iPhone|iPod/i.test(userAgent) ? '&' : '?';
  return `sms:${separator}body=${body}`;
}

export function withRecruitCode(path: '/join' | '/account/signup' | '/signup' | '/signup?intent=sell' | '/signup?intent=earn' | '/signup?intent=community', code: string | null | undefined): string {
  const cleanCode = code?.trim();
  const separator = path.includes('?') ? '&' : '?';
  return cleanCode ? `${path}${separator}${new URLSearchParams({ recruit: cleanCode })}` : path;
}

export function buildAmbassadorPrintInvite(code: string): string {
  const cleanCode = code.trim();
  return cleanCode ? `https://beezio.co/i/${encodeURIComponent(cleanCode)}?intent=sell` : '';
}

// Official invite routes carry the legacy recruitment code as well as the
// explicit marker for the separate server-verified lifetime attribution.
export function withAmbassadorCapture(path: string, code: string | null | undefined): string {
  const cleanCode = code?.trim() || '';
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(cleanCode)) return path;
  const separator = path.includes('?') ? '&' : '?';
  return path + separator + new URLSearchParams({ ambassador: cleanCode });
}

export function getRecruitSignupPath(code: string | undefined, intent: string | null): string {
  const cleanCode = code?.trim();
  const path = intent === 'sell' && cleanCode
    ? `/signup?${new URLSearchParams({ intent: 'sell', recruit: cleanCode })}`
    : withRecruitCode('/join', cleanCode);
  return withAmbassadorCapture(path, cleanCode);
}
