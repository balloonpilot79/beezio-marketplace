import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  freeHosting: false,
  reset: vi.fn(),
}));
vi.mock('../utils/freeHostingSignup', () => ({
  get freeHostingSignup() { return mocks.freeHosting; },
}));
vi.mock('../lib/supabase', () => ({ supabase: { auth: { resetPasswordForEmail: mocks.reset } } }));
import { requestBeezioPasswordReset } from './passwordResetClient';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  mocks.reset.mockReset();
  mocks.freeHosting = false;
});

describe('password reset during hosting migration', () => {
  it('uses the first-party auth endpoint and same-domain recovery link in free hosting', async () => {
    mocks.freeHosting = true;
    mocks.reset.mockResolvedValue({ data: {}, error: null });
    vi.stubGlobal('window', { location: { origin: 'https://beezio.co' } });
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(requestBeezioPasswordReset(' SHOP@BEEZIO.CO ')).resolves.toEqual({});
    expect(mocks.reset).toHaveBeenCalledWith('shop@beezio.co', { redirectTo: 'https://beezio.co/reset-password' });
    expect(fetch).not.toHaveBeenCalled();
  });
  it('does not issue password-reset emails from a read-only preview', async () => {
    mocks.freeHosting = true;
    vi.stubEnv('VITE_RELEASE_PREVIEW', 'true');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(requestBeezioPasswordReset('shop@beezio.co')).rejects.toThrow('read-only preview');
    expect(mocks.reset).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('surfaces provider failure without retrying or falling through to another email sender', async () => {
    mocks.freeHosting = true;
    mocks.reset.mockResolvedValue({ data: null, error: new Error('Rate limit reached') });
    vi.stubGlobal('window', { location: { origin: 'https://beezio.co' } });
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(requestBeezioPasswordReset('shop@beezio.co')).rejects.toThrow('Rate limit reached');
    expect(fetch).not.toHaveBeenCalled();
  });
});
