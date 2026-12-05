// Resolve immutable signup attribution from a server-only RPC. The resolver
// recognizes canonical profile and auth user IDs and never reads request ref.
export async function resolveLifetimeAffiliate(db: { rpc: (...args: any[]) => any }, owner: string | null, asOf?: string): Promise<string | null> {
  if (!owner) return null;
  const { data, error } = await db.rpc('resolve_lifetime_affiliate_referrer', { owner, ...(asOf ? { as_of: asOf } : {}) });
  // Allow the preceding production schema during build/deploy order or old test
  // fixtures; never turn an actual database outage into a zero commission.
  if (error && error.code !== 'PGRST202' && error.code !== '42883') throw new Error('Could not verify permanent affiliate attribution.');
  return typeof data === 'string' && data !== owner ? data : null;
}

export function directoryMembershipAgent(permanent: string | null, claimAgent: string | null | undefined) {
  // A new upgrade cannot add or substitute a referrer. Existing PayPal
  // checkout contracts are independently frozen by the insert-once ledger.
  return permanent || claimAgent || null;
}
