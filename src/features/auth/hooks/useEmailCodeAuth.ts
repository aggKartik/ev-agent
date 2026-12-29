import { useSignIn, useSignUp } from '@clerk/tanstack-react-start';
import { useRouter } from '@tanstack/react-router';
import type { AuthFlowMode } from '#/features/auth/types/auth-flows';
import {
  type EmailSignInResource,
  type EmailSignUpResource,
  navigateToOnboarding,
  useEmailCodeAuthFlow,
} from './emailCodeAuthFlow';

export function useEmailCodeAuth(initialMode: AuthFlowMode = 'sign-in') {
  const signInState = useSignIn();
  const signUpState = useSignUp();
  const router = useRouter();

  return useEmailCodeAuthFlow({
    complete: async (_mode, resource) => {
      const startResource = resource as {
        finalize?: (args: {
          navigate: () => Promise<void>;
        }) => Promise<unknown>;
      } | null;
      await startResource?.finalize?.({
        navigate: () => navigateToOnboarding(router),
      });
    },
    signIn: signInState.signIn as EmailSignInResource | null | undefined,
    signUp: signUpState.signUp as EmailSignUpResource | null | undefined,
    initialMode,
  });
}
