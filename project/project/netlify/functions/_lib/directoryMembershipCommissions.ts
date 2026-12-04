import type { createSupabaseAdmin } from './supabase';
import { isUuid } from './directoryClaims';

type Db = ReturnType<typeof createSupabaseAdmin>;

export async function membershipAgentProfile(db: Db, token: unknown, buyer: string) {
  const ref = typeof token === 'string' ? token.trim() : '';
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,95}$/.test(ref)) return null;
  let lookup = db.from('profiles').select('id,user_id');
  lookup = isUuid(ref) ? lookup.or(`id.eq.${ref},user_id.eq.${ref}`) : lookup.ilike('referral_code', ref);
  const { data, error } = await lookup.limit(2);
  if (error) throw error;
  const agents = [...new Map((data || []).map(row => [row.id, row])).values()];
  if (agents.length !== 1 || !agents[0].user_id || agents[0].user_id === buyer) return null;
  const { data: role, error: roleError } = await db.from('user_roles').select('role')
    .eq('user_id', agents[0].user_id).eq('is_active', true)
    .in('role', ['affiliate','partner','influencer','ambassador']).limit(1).maybeSingle();
  if (roleError) throw roleError;
  return role ? agents[0].id : null;
}

export function moneyCents(currency: unknown, amount: unknown) {
  if (currency !== 'USD' || typeof amount !== 'string' || !/^\d{1,7}(\.\d{1,2})?$/.test(amount)) return null;
  return Math.round(Number(amount) * 100);
}

export function originalMembershipSaleId(resource: any) {
  const id = resource?.sale_id || resource?.links?.find((link: any) =>
    link?.rel === 'sale' || link?.rel === 'up' && /\/payments\/sale\//.test(link.href || '')
  )?.href?.split('/')?.pop();
  return typeof id === 'string' && /^[A-Z0-9-]{8,80}$/i.test(id) ? id : null;
}
