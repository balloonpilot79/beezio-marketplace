import { expect, it, vi } from 'vitest';
import { directoryMembershipAgent, resolveLifetimeAffiliate } from './lifetimeAffiliate';

it('uses server-only signup attribution as of the order, not an incoming referral', async () => {
  const rpc = vi.fn().mockResolvedValue({ data: 'profile-agent', error: null });
  await expect(resolveLifetimeAffiliate({ rpc }, 'profile-buyer', '2026-12-05T20:00:00Z')).resolves.toBe('profile-agent');
  expect(rpc).toHaveBeenCalledWith('resolve_lifetime_affiliate_referrer', {
    owner: 'profile-buyer', as_of: '2026-12-05T20:00:00Z',
  });
});

it('honors permanent directory attribution over legacy claim metadata', () => {
  expect(directoryMembershipAgent('signup-referrer', 'later-claim-referrer')).toBe('signup-referrer');
  expect(directoryMembershipAgent(null, 'legacy-claim-referrer')).toBe('legacy-claim-referrer');
  expect(directoryMembershipAgent(null, null)).toBeNull();
});

it('does not suppress real database failures', async () => {
  const rpc = vi.fn().mockResolvedValue({ error: { code: '57014' } });
  await expect(resolveLifetimeAffiliate({ rpc }, 'profile-buyer')).rejects.toThrow('Could not verify');
  rpc.mockResolvedValueOnce({ error: { code: 'PGRST202' }, data: null });
  await expect(resolveLifetimeAffiliate({ rpc }, 'profile-buyer')).resolves.toBeNull();
});
