import { AuthenticateWithRedirectCallback } from '@clerk/tanstack-react-start';
import { createFileRoute } from '@tanstack/react-router';
import Header from '#/components/layout/Header';
import SsoCallbackView from '#/features/auth/components/SsoCallbackView';

export const Route = createFileRoute('/sso-callback/')({
  component: SsoCallbackRoute,
});

function SsoCallbackRoute() {
  return (
    <SsoCallbackView
      header={<Header showMeta={false} />}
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
