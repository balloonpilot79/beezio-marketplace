export function localNewsletterEnabled() {
  return process.env.BEEZIO_NEWSLETTER_OWNER_APPROVED === 'true' &&
    Boolean(process.env.NEWSLETTER_MAILING_ADDRESS?.trim() && process.env.RESEND_API_KEY?.trim());
}
