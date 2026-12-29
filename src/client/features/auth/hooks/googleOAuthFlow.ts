import { useState } from 'react';
import { googleOAuthSsoParams } from '#/client/features/auth/helpers/google-oauth-sso';
import type {
  AuthFlowMode,
  UseGoogleOAuthResult,
} from '#/client/features/auth/types/auth-flows';

type SsoResource = {
  sso: (
    params: typeof googleOAuthSsoParams,
  ) => Promise<{ error: { message?: string } | null }>;
};

export function useGoogleOAuthFlow(
  mode: AuthFlowMode,
  signIn: SsoResource | null | undefined,
  signUp: SsoResource | null | undefined,
): UseGoogleOAuthResult {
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
      setError(await googleSsoError(resource, fallbackMessage));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error.');
    } finally {
      setSubmitting(false);
    }
  };

  return { start, submitting, error, ready: Boolean(resource) };
}

async function googleSsoError(resource: SsoResource, fallbackMessage: string) {
  const { error: ssoError } = await resource.sso(googleOAuthSsoParams);
  if (!ssoError) return null;
  return ssoError.message ?? fallbackMessage;
}
