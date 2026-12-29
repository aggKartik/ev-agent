import { useSignIn, useSignUp } from '@clerk/react';
import type { AuthFlowMode } from '#/client/features/auth/types/auth-flows';
import { useGoogleOAuthFlow } from './googleOAuthFlow';

export function useGoogleOAuthRest(mode: AuthFlowMode) {
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  return useGoogleOAuthFlow(mode, signIn, signUp);
}
