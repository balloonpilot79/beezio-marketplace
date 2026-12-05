export const claimPlans = {
  free: { name: 'Free', price: 0, features: ['Basic directory profile and contact link', 'Standard map placement', 'No credit card required'] },
  growth: { name: 'Growth', price: 29, features: ['Everything in Free', 'Full storefront with unlimited products', 'Featured placement eligibility', 'Bulk property and vehicle inventory import', 'Automated Daily Town Deal eligibility'] },
  dominance: { name: 'Dominance', price: 99, features: ['Everything in Growth', 'Verified badge after business verification', 'Top-of-Town placement eligibility'] },
} as const;

export type ClaimPlan = keyof typeof claimPlans;

export function isClaimPlan(value: unknown): value is ClaimPlan {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(claimPlans, value);
}

export function isMapListingId(value: unknown): value is string {
  return typeof value === 'string' && /^(?:node|way|relation)-[0-9]{1,20}$/.test(value);
}

export type ClaimSummary = {
  id: string;
  business: { source_id: string; market: string; listing: { name: string; address?: string; directory?: { website?: string; phone?: string } }; owner_profile_id?: string };
  status: 'pending' | 'approved' | 'rejected';
  requested_plan: ClaimPlan;
  created_at: string;
  contact_email?: string;
  verification_details?: string;
};
