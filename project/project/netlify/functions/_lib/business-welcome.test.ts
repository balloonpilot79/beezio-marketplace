import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBusinessWelcomeEmail, retrySignupWelcomes, sendBusinessWelcome } from './business-welcome';
import { sendTransactionalEmail } from './email';
import { SIGNUP_GUIDE_LAUNCHED_AT, signupWelcomeGuides } from '../../../src/content/signupWelcome';

vi.mock('./email', () => ({ sendTransactionalEmail: vi.fn() }));

function fixture(recipient_type = 'seller') {
  const user: any = {
    id: 'signup-user', email: 'business@example.com',
    created_at: new Date().toISOString(), email_confirmed_at: new Date().toISOString(),
    app_metadata: { provider: 'email' },
  };
  const job = {
    user_id: user.id, lease_id: 'lease', recipient_email: user.email,
    recipient_type, recipient_name: 'New Business',
  };
  let leased = false;
  const rpc = vi.fn(async (operation: string, args?: Record<string, unknown>) => {
    if (operation === 'claim_signup_welcomes') {
      if (leased) return { data: [], error: null };
      leased = true;
      return { data: [job], error: null };
    }
    if (args?.p_error) leased = false;
    return { data: true, error: null };
  });
  const updateUserById = vi.fn(async (_id, changes) => {
    user.app_metadata = { ...user.app_metadata, ...changes.app_metadata };
    return { data: { user }, error: null };
  });
  return { user, db: { rpc, auth: { admin: { updateUserById } } }, updateUserById };
}

beforeEach(() => { vi.clearAllMocks(); vi.mocked(sendTransactionalEmail).mockResolvedValue({ sent: true }); });

describe('automatic business welcome tutorial', () => {
  it.each(['seller', 'affiliate', 'influencer'])('sends the tutorial for a new %s using the registered email', async role => {
    const { user, db, updateUserById } = fixture(role);
    expect(await sendBusinessWelcome(db, user)).toEqual({ sent: true });
    expect(sendTransactionalEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: user.email, from: 'Beezio Welcome <welcome@beezio.co>', replyTo: 'support@beezio.co',
      idempotencyKey: 'business-welcome/signup-user',
    }));
    expect(updateUserById).toHaveBeenCalledWith(user.id, expect.objectContaining({
      app_metadata: expect.objectContaining({ business_welcome_sent_at: expect.any(String) }),
    }));
    expect(user.app_metadata.provider).toBe('email');
  });
  it('sends the shared Shopper Account guide once to a new, confirmed shopper', async () => {
    const { user, db } = fixture('buyer');
    user.created_at = new Date(SIGNUP_GUIDE_LAUNCHED_AT).toISOString();
    expect(await sendBusinessWelcome(db, user)).toEqual({ sent: true });
    const payload = vi.mocked(sendTransactionalEmail).mock.calls[0][0];
    expect(payload).toMatchObject({ subject: signupWelcomeGuides.shopper.subject });
    for (const step of signupWelcomeGuides.shopper.steps) expect(payload.html).toContain(step.heading.replaceAll('&', '&amp;'));
    expect(payload.html).toContain('Local, Statewide, and Nationwide');
    expect(payload.html).toContain('Upcoming Events');
    expect(payload.html).not.toContain('/affiliate/products');
    expect(await sendBusinessWelcome(db, user)).toEqual({ sent: false, reason: 'already_sent' });
    expect(sendTransactionalEmail).toHaveBeenCalledTimes(1);
  });
  it('does not send twice when callbacks run concurrently with the scheduled worker', async () => {
    const { user, db } = fixture();
    const results = await Promise.all([
      sendBusinessWelcome(db, user),
      sendBusinessWelcome(db, structuredClone(user)),
      retrySignupWelcomes(db),
    ]);
    expect(results).toEqual([
      { sent: true }, { sent: false, reason: 'queued' },
      { attempted: 0, accepted: 0, recordingFailures: 0 },
    ]);
    expect(sendTransactionalEmail).toHaveBeenCalledTimes(1);
  });
  it('does not email unconfirmed accounts or accounts predating the tutorial', async () => {
    const { user, db } = fixture();
    user.email_confirmed_at = null;
    expect((await sendBusinessWelcome(db, user)).reason).toBe('unconfirmed');
    user.email_confirmed_at = new Date().toISOString();
    user.created_at = '2026-11-12T12:00:00Z';
    expect((await sendBusinessWelcome(db, user)).reason).toBe('before_tutorial_launch');
    expect(sendTransactionalEmail).not.toHaveBeenCalled();
  });
  it('recovers a missed welcome more than 24 hours after registration', async () => {
    const { user, db } = fixture();
    user.created_at = '2026-11-14T07:25:51Z';
    expect((await sendBusinessWelcome(db, user)).sent).toBe(true);
  });
  it('records a provider failure and retries it automatically with the same key', async () => {
    const { user, db, updateUserById } = fixture();
    vi.mocked(sendTransactionalEmail)
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ sent: true, providerId: 'provider-123' });
    expect(await sendBusinessWelcome(db, user)).toEqual({ sent: false, reason: 'provider_response_unknown' });
    expect(db.rpc).toHaveBeenLastCalledWith('finish_signup_welcome', expect.objectContaining({
      p_error: 'provider_response_unknown', p_ambiguous: true,
    }));
    expect(updateUserById).not.toHaveBeenCalled();
    expect(await retrySignupWelcomes(db)).toEqual({ attempted: 1, accepted: 1, recordingFailures: 0 });
    expect(db.rpc).toHaveBeenLastCalledWith('finish_signup_welcome', expect.objectContaining({
      p_error: null, p_provider_id: 'provider-123',
    }));
    expect(user.app_metadata.business_welcome_provider_id).toBe('provider-123');
    const keys = vi.mocked(sendTransactionalEmail).mock.calls.map(([payload]) => payload.idempotencyKey);
    expect(keys).toEqual(['business-welcome/signup-user', 'business-welcome/signup-user']);
  });
  it('escapes names and includes real dashboard actions for all business roles', () => {
    const { html } = buildBusinessWelcomeEmail('<img src=x onerror=alert(1)>');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;img');
    for (const label of ['Customize My Store', 'Seller', 'Affiliate', 'Referral Program', 'Add to my store', 'Financials', 'support@beezio.co']) expect(html).toContain(label);
    const guide = signupWelcomeGuides.business;
    for (const step of guide.steps) {
      expect(html).toContain(step.heading);
      expect(html).toContain(`https://beezio.co${step.path}`);
    }
    expect(html).toContain('Publish this business in the directory');
    expect(html).toContain('https://beezio.co/affiliate/products');
    expect(html).toContain('https://beezio.co/business/promotions');
    expect(html).toContain('View My Store');
    expect(html).not.toContain('/marketplace?view=business');
    expect(html).not.toContain('/tutorial/business-v2/');
  });
});
