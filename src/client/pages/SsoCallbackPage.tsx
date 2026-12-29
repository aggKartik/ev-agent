import { AuthenticateWithRedirectCallback } from '@clerk/react';
import SsoCallbackView from '#/client/features/auth/components/SsoCallbackView';
import CandidateHeader from '../CandidateHeader';

export function SsoCallbackPage() {
  return (
    <SsoCallbackView
      header={<CandidateHeader showMeta={false} />}
      callback={
        <AuthenticateWithRedirectCallback
          signInUrl="/sign-in"
          signUpUrl="/sign-up"
          signInForceRedirectUrl="/onboarding"
          signUpForceRedirectUrl="/onboarding"
        />
      }
    />
  );
}
