import { sendTransactionalEmail } from './email';
import { WELCOME_SUPPORT } from '../../../src/content/signupWelcome';
import { buildWelcomeEmail } from '../../../src/content/signupWelcomeEmail';

const WELCOME_EMAIL_VERSION = 4;
const BUSINESS_WELCOME_LAUNCHED_AT = Date.parse('2026-11-13T00:00:00Z');

type WelcomeJob = {
  user_id: string;
  lease_id: string;
  recipient_email: string;
  recipient_type: 'buyer' | 'seller' | 'affiliate' | 'influencer';
  recipient_name: string;
};

type DeliveryResult = { sent: boolean; reason?: string };

export const buildBusinessWelcomeEmail = (name: string) => buildWelcomeEmail(name, 'business');
export const buildShopperWelcomeEmail = (name: string) => buildWelcomeEmail(name, 'shopper');

async function deliverWelcome(db: any, job: WelcomeJob): Promise<DeliveryResult> {
  const audience = job.recipient_type === 'buyer' ? 'shopper' : 'business';
  const template = buildWelcomeEmail(job.recipient_name, audience);
  let providerId: string | undefined;
  let reason: string | undefined;
  try {
    const delivery = await sendTransactionalEmail({
      to: job.recipient_email, ...template,
      from: 'Beezio Welcome <welcome@beezio.co>',
      replyTo: WELCOME_SUPPORT,
      idempotencyKey: `${audience}-welcome/${job.user_id}`,
      timeoutMs: 6000,
    });
    providerId = delivery.providerId;
    if (!delivery.sent) reason = delivery.reason?.split(':')[0] || 'delivery_failed';
  } catch {
    reason = 'provider_response_unknown';
  }

  const { data: recorded, error } = await db.rpc('finish_signup_welcome', {
    p_user_id: job.user_id,
    p_lease_id: job.lease_id,
    p_provider_id: providerId ?? null,
    p_error: reason ?? null,
    p_subject: template.subject,
    p_version: WELCOME_EMAIL_VERSION,
    p_ambiguous: /^(provider_response_unknown|resend_error_(408|409|5[0-9]{2}))$/.test(reason || ''),
  });
  if (error || !recorded) throw new Error('Could not record welcome delivery');
  if (reason) return { sent: false, reason };

  const { error: markerError } = await db.auth.admin.updateUserById(job.user_id, {
    app_metadata: {
      [`${audience}_welcome_sent_at`]: new Date().toISOString(),
      [`${audience}_welcome_version`]: WELCOME_EMAIL_VERSION,
      [`${audience}_welcome_provider_id`]: providerId,
    },
  });
  if (markerError) console.warn('[business-welcome] Could not update account marker');
  return { sent: true };
}

export async function sendBusinessWelcome(db: any, user: any): Promise<DeliveryResult> {
  if (!user?.email_confirmed_at || !user.email) return { sent: false, reason: 'unconfirmed' };
  if (!(Date.parse(user.created_at) >= BUSINESS_WELCOME_LAUNCHED_AT)) {
    return { sent: false, reason: 'before_tutorial_launch' };
  }
  if (user.app_metadata?.business_welcome_sent_at || user.app_metadata?.shopper_welcome_sent_at) {
    return { sent: false, reason: 'already_sent' };
  }
  try {
    const { data, error } = await db.rpc('claim_signup_welcomes', { p_user_id: user.id, p_limit: 1 });
    if (error) throw error;
    return data?.length ? await deliverWelcome(db, data[0]) : { sent: false, reason: 'queued' };
  } catch {
    console.warn('[business-welcome] Could not process welcome');
    return { sent: false, reason: 'delivery_pending' };
  }
}

export async function retrySignupWelcomes(db: any) {
  const { data, error } = await db.rpc('claim_signup_welcomes');
  if (error) throw error;
  const results = await Promise.allSettled((data as WelcomeJob[]).map(job => deliverWelcome(db, job)));
  return {
    attempted: results.length,
    accepted: results.filter(result => result.status === 'fulfilled' && result.value.sent).length,
    recordingFailures: results.filter(result => result.status === 'rejected').length,
  };
}
