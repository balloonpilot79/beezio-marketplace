/** Resolve the explicitly requested buyer from the authenticated user using
 * authoritative profile ownership. Read only; no registration, metadata, email
 * fallback, or arbitrary body profile lookup is allowed to grant purchase authority. */
export async function resolveVerifiedCheckoutBuyerProfileId(
  db: any, authUserId: unknown, requestedBuyerId: unknown
): Promise<string | null> {
  const authId = String(authUserId || '').trim();
  const requested = typeof requestedBuyerId === 'string' ? requestedBuyerId.trim() : '';
  if (!authId || !requested) return null;

  try {
    const direct = await db.from('profiles').select('id,user_id').eq('id', requested).maybeSingle();
    if (direct.error) return null;
    // If the caller named a profile explicitly, it must belong to their verified
    // auth user. Never fall through from a mismatched or ambiguous profile row.
    if (direct.data) {
      return String(direct.data.id || '').trim() === requested &&
        String(direct.data.user_id || '').trim() === authId ? requested : null;
    }
    // Legacy UI may send its own authenticated user ID instead of profile ID.
    // Only allow this exact self-ID with a unique profile owned by that user.
    if (requested !== authId) return null;
    const owned = await db.from('profiles').select('id,user_id').eq('user_id', authId).maybeSingle();
    const profileId = String(owned.data?.id || '').trim();
    return !owned.error && profileId && String(owned.data?.user_id || '').trim() === authId ? profileId : null;
  } catch { return null; }
}
