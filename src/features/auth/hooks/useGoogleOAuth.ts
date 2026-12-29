import { useSignIn, useSignUp } from '@clerk/tanstack-react-start';
import type { AuthFlowMode } from '#/features/auth/types/auth-flows';
import { useGoogleOAuthFlow } from './googleOAuthFlow';

export function useGoogleOAuth(mode: AuthFlowMode) {
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  return useGoogleOAuthFlow(mode, signIn, signUp);
}
