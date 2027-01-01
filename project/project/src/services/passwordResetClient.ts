import { isReadOnlyReleasePreview } from '../utils/releasePreviewHost';
import { freeHostingSignup } from '../utils/freeHostingSignup';
import { supabase } from '../lib/supabase';

export const requestBeezioPasswordReset = async (email: string) => {
  if (isReadOnlyReleasePreview()) {
    throw new Error('Password reset is not enabled in this read-only preview.');
  }
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (freeHostingSignup) {
    // Use the same first-party auth provider; no paid host function or proxy.
    const { data, error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
      redirectTo: new URL('/reset-password', window.location.origin).toString(),
    });
    if (error) throw error;
    return data;
  }
  const response = await fetch('/api/auth/password-reset/request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: normalizedEmail }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(String((data as any)?.error || 'Failed to send password reset email.'));
  }

  return data;
};
