import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBusinessWelcomeEmail, sendBusinessWelcome } from './business-welcome';
import { sendTransactionalEmail } from './email';
import { SIGNUP_GUIDE_LAUNCHED_AT, signupWelcomeGuides } from '../../../src/content/signupWelcome';

vi.mock('./email', () => ({ sendTransactionalEmail: vi.fn() }));

function fixture(roles = ['seller', 'affiliate', 'influencer']) {
  const user: any = {
    id: 'signup-user', email: 'business@example.com',
    created_at: new Date().toISOString(), email_confirmed_at: new Date().toISOString(),
    user_metadata: { full_name: 'New Business' }, app_metadata: { provider: 'email' },
  };
  const query: any = { select: () => query, eq: () => query, then: (resolve: any) => Promise.resolve({ data: roles.map(role => ({ role })) }).then(resolve) };
  const updateUserById = vi.fn(async (_id, changes) => {
    user.app_metadata = { ...user.app_metadata, ...changes.app_metadata };
    return { data: { user }, error: null };
  });
  const db: any = {
    auth: { admin: { getUserById: vi.fn(async () => ({ data: { user }, error: null })), updateUserById } },
    from: vi.fn(() => ({ ...query, insert: vi.fn(async () => ({ error: null })) })),
  };
  return { user, db, updateUserById };
}

beforeEach(() => { vi.clearAllMocks(); vi.mocked(sendTransactionalEmail).mockResolvedValue({ sent: true }); });

describe('automatic business welcome tutorial', () => {
  it.each(['seller', 'affiliate', 'influencer'])('sends the tutorial for a new %s using the registered email', async role => {
    const { user, db, updateUserById } = fixture([role]);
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
    const { user, db } = fixture(['buyer']);
    user.user_metadata.account_type = 'buyer';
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
  it('keeps existing shoppers outside the new-signup welcome', async () => {
    const { user, db } = fixture(['buyer']);
    user.user_metadata.account_type = 'buyer';
    user.created_at = new Date(SIGNUP_GUIDE_LAUNCHED_AT - 1).toISOString();
    expect(await sendBusinessWelcome(db, user)).toEqual({ sent: false, reason: 'not_business' });
    expect(sendTransactionalEmail).not.toHaveBeenCalled();
  });
  it('does not send twice when confirmation is followed by account bootstrap', async () => {
    const { user, db } = fixture();
    const staleSnapshot = structuredClone(user);
    await sendBusinessWelcome(db, user);
    expect(await sendBusinessWelcome(db, staleSnapshot)).toEqual({ sent: false, reason: 'already_sent' });
    expect(sendTransactionalEmail).toHaveBeenCalledTimes(1);
  });
  it('does not treat a user-editable role as a business grant', async () => {
    const { user, db } = fixture(['buyer']);
    user.user_metadata.role = 'seller';
    expect(await sendBusinessWelcome(db, user)).toEqual({ sent: false, reason: 'not_business' });
    expect(sendTransactionalEmail).not.toHaveBeenCalled();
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
  it('records provider acceptance and failures in the production email history schema', async () => {
    const { user, db } = fixture();
    const insert = vi.fn(async () => ({ error: null }));
    const base = db.from;
    db.from = vi.fn((table) => table === 'email_notifications' ? { insert } : base(table));
    vi.mocked(sendTransactionalEmail).mockResolvedValueOnce({ sent: false, reason: 'provider_error' });
    await sendBusinessWelcome(db, user);
    expect(insert).toHaveBeenLastCalledWith(expect.objectContaining({
      notification_type: 'business_welcome', status: 'failed', sent_at: null, error_message: 'provider_error',
    }));
    vi.mocked(sendTransactionalEmail).mockResolvedValueOnce({ sent: true, providerId: 'provider-123' });
    await sendBusinessWelcome(db, user);
    expect(insert).toHaveBeenLastCalledWith(expect.objectContaining({
      status: 'sent', email_data: expect.objectContaining({ provider_id: 'provider-123' }),
    }));
    expect(user.app_metadata.business_welcome_provider_id).toBe('provider-123');
  });
  it('allows a failed delivery to retry without marking it sent', async () => {
    const { user, db, updateUserById } = fixture();
    vi.mocked(sendTransactionalEmail).mockResolvedValueOnce({ sent: false, reason: 'provider_error' });
    expect((await sendBusinessWelcome(db, user)).sent).toBe(false);
    expect(updateUserById).not.toHaveBeenCalled();
    expect((await sendBusinessWelcome(db, user)).sent).toBe(true);
    expect(sendTransactionalEmail).toHaveBeenCalledTimes(2);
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
