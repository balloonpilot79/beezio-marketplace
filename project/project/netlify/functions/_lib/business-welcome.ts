import { sendTransactionalEmail } from './email';
import { SIGNUP_GUIDE_LAUNCHED_AT, WELCOME_SUPPORT } from '../../../src/content/signupWelcome';
import { buildWelcomeEmail } from '../../../src/content/signupWelcomeEmail';

const WELCOME_EMAIL_VERSION = 4;

export const buildBusinessWelcomeEmail = (name: string) => buildWelcomeEmail(name, 'business');
export const buildShopperWelcomeEmail = (name: string) => buildWelcomeEmail(name, 'shopper');

// Earlier accounts predate the visual tutorial rollout. Failed onboarding for
// accounts created since launch remains eligible on later sign-ins.
export const BUSINESS_WELCOME_LAUNCHED_AT = Date.parse('2026-11-13T00:00:00Z');

/** One welcome email per verified signup, even across callback retries. */
export async function sendBusinessWelcome(db: any, user: any): Promise<{ sent: boolean; reason?: string; providerId?: string }> {
  try {
    // Refresh first: caller snapshots may predate confirmation or a successful send.
    const fresh = await db.auth.admin.getUserById(user.id);
    if (fresh.error || !fresh.data?.user) return { sent: false, reason: 'user_lookup_failed' };
    user = fresh.data.user;
    if (!user?.email_confirmed_at || !user.email) return { sent: false, reason: 'unconfirmed' };
    const createdAt = Date.parse(user.created_at);
    if (!Number.isFinite(createdAt) || createdAt > Date.now() || createdAt < BUSINESS_WELCOME_LAUNCHED_AT) {
      return { sent: false, reason: 'before_tutorial_launch' };
    }
    if (user.app_metadata?.business_welcome_sent_at || user.app_metadata?.shopper_welcome_sent_at) {
      return { sent: false, reason: 'already_sent' };
    }
    const roles = await db.from('user_roles').select('role').eq('user_id', user.id).eq('is_active', true);
    if (roles.error) return { sent: false, reason: 'role_lookup_failed' };
    const activeRoles: string[] = (roles.data || []).map((row: { role: string }) => row.role);
    const businessRole = ['seller', 'affiliate', 'influencer'].find(role => activeRoles.includes(role));
    const shopper = activeRoles.includes('buyer') && user.user_metadata?.account_type === 'buyer'
      && createdAt >= SIGNUP_GUIDE_LAUNCHED_AT;
    if (!businessRole && !shopper) {
      const waitsForRoles = createdAt >= SIGNUP_GUIDE_LAUNCHED_AT
        && ['business', 'buyer'].includes(user.user_metadata?.account_type);
      return { sent: false, reason: waitsForRoles ? 'role_lookup_failed' : 'not_business' };
    }
    const audience = shopper ? 'shopper' : 'business';
    const sentMarker = shopper ? 'shopper_welcome_sent_at' : 'business_welcome_sent_at';
    const template = buildWelcomeEmail(String(user.user_metadata?.full_name || 'there'), audience);
    const result = await sendTransactionalEmail({
      to: user.email, ...template,
      from: 'Beezio Welcome <welcome@beezio.co>',
      replyTo: WELCOME_SUPPORT,
      // Resend deduplicates concurrent attempts; trusted metadata prevents later duplicates.
      idempotencyKey: `${audience}-welcome/${user.id}`,
      timeoutMs: 10000,
    });
    const logged = await db.from('email_notifications').insert({
      recipient_email: user.email,
      recipient_type: shopper ? 'buyer' : businessRole,
      notification_type: 'business_welcome',
      status: result.sent ? 'sent' : 'failed',
      sent_at: result.sent ? new Date().toISOString() : null,
      error_message: result.sent ? null : result.reason || 'delivery_failed',
      email_data: { user_id: user.id, subject: template.subject, version: WELCOME_EMAIL_VERSION, audience,
        provider: 'resend', provider_id: result.providerId || null },
    });
    if (logged.error) console.warn('[business-welcome] email history failed', { userId: user.id });
    if (!result.sent) {
      console.warn('[business-welcome] delivery failed', { userId: user.id, reason: result.reason });
      return result;
    }
    const marked = await db.auth.admin.updateUserById(user.id, {
      app_metadata: {
        [sentMarker]: new Date().toISOString(),
        [`${audience}_welcome_version`]: WELCOME_EMAIL_VERSION,
        [`${audience}_welcome_provider_id`]: result.providerId,
      },
    });
    if (marked.error) console.warn('[business-welcome] delivery marker failed', { userId: user.id });
    console.info('[business-welcome] tutorial accepted by email provider', { userId: user.id });
    return result;
  } catch (error) {
    // Email must not prevent registration; confirmation/bootstrap retries can retry delivery.
    console.warn('[business-welcome] delivery pending', error instanceof Error ? error.message : 'unknown');
    return { sent: false, reason: 'delivery_pending' };
  }
}
