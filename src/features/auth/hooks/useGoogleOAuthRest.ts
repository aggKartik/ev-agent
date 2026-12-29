import { useSignIn, useSignUp } from '@clerk/react';
import { useState } from 'react';
import type {
  AuthFlowMode,
  UseGoogleOAuthResult,
} from '#/features/auth/types/auth-flows';
import { googleOAuthSsoParams } from '#/features/auth/utils/google-oauth-sso';

export function useGoogleOAuthRest(mode: AuthFlowMode): UseGoogleOAuthResult {
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const resource = mode === 'sign-in' ? signIn : signUp;
  const fallbackMessage =
    mode === 'sign-in'
      ? 'Unable to start Google sign-in.'
      : 'Unable to start Google sign-up.';

  const start = async () => {
    if (!resource) return;
    setError(null);
    setSubmitting(true);
    try {
      const { error: ssoError } = await resource.sso(googleOAuthSsoParams);
      if (ssoError) {
        setError(ssoError.message ?? fallbackMessage);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error.');
    } finally {
      setSubmitting(false);
    }
  };

  return { start, submitting, error, ready: Boolean(resource) };
}
