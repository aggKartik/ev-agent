import { useSignIn, useSignUp } from '@clerk/react';
import { useRouter } from '@tanstack/react-router';
import type { AuthFlowMode } from '#/client/features/auth/types/auth-flows';
import {
  type EmailSignInResource,
  type EmailSignUpResource,
  mapClerkError,
  navigateToOnboarding,
  useEmailCodeAuthFlow,
} from './emailCodeAuthFlow';

export function useEmailCodeAuthRest(initialMode: AuthFlowMode = 'sign-in') {
  const clerkSignIn = useSignIn();
  const clerkSignUp = useSignUp();
  const router = useRouter();
  const complete = async (
    _mode: AuthFlowMode,
    resource: EmailSignInResource | EmailSignUpResource | null | undefined,
  ) => {
    const finalized = await (
      resource as {
        finalize?: () => Promise<{ error?: unknown } | null>;
      } | null
    )?.finalize?.();
    if (finalized?.error) {
      throw new Error(mapClerkError(finalized.error));
    }
    await navigateToOnboarding(router);
  };

  return useEmailCodeAuthFlow({
    initialMode,
    complete,
    signIn: clerkSignIn.signIn as EmailSignInResource | null | undefined,
    signUp: clerkSignUp.signUp as EmailSignUpResource | null | undefined,
  });
}
