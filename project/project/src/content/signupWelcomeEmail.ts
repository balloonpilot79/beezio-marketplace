import { signupWelcomeGuides, WELCOME_SUPPORT, type SignupGuideAudience } from './signupWelcome';

const SITE = 'https://beezio.co';

const escapeHtml = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#039;');

export function buildWelcomeEmail(name: string, audience: SignupGuideAudience) {
  const guide = signupWelcomeGuides[audience];
  const steps = guide.steps.map(step => `
    <section style="margin:24px 0;padding-top:16px;border-top:1px solid #e5e7eb">
      <h2 style="font-size:22px;line-height:1.3;margin:0 0 12px">${escapeHtml(step.heading)}</h2>
      <ol style="padding-left:22px">${step.instructions.map(instruction => `<li style="margin:6px 0">${escapeHtml(instruction)}</li>`).join('')}</ol>
      <p><a href="${SITE}${escapeHtml(step.path)}" style="color:#765400;font-weight:bold">${escapeHtml(step.action)}</a></p>
    </section>`).join('');
  return {
    subject: guide.subject,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(guide.subject)}</title></head><body style="margin:0;background:#f4f4f4;color:#171717;font-family:Arial,sans-serif;line-height:1.6">
    <div style="max-width:640px;margin:0 auto;background:white">
      <header style="background:#ffcb05;padding:24px"><h1 style="margin:0;color:#101820">Welcome to Beezio!</h1></header>
      <main style="padding:24px">
        <p>Hi ${escapeHtml(name || 'there')},</p><p>${escapeHtml(guide.intro)}</p>
        ${steps}
        <p><a href="${SITE}${guide.dashboard}" style="display:inline-block;background:#101820;color:#ffcb05;padding:12px 18px;border-radius:6px;text-decoration:none;font-weight:bold">Open your Beezio account</a></p>
        <p>Need help? Email <a href="mailto:${WELCOME_SUPPORT}">${WELCOME_SUPPORT}</a>.</p>
        <p>Jason Loving<br>Founder, Beezio</p>
      </main>
    </div></body></html>`,
  };
}
