import { AuthenticateWithRedirectCallback } from '@clerk/react';
import SsoCallbackView from '#/client/auth/sso-callback/components/SsoCallbackView';
import CandidateHeader from '#/client/CandidateHeader';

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
