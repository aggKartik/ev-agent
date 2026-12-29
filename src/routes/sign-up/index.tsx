import { createFileRoute } from '@tanstack/react-router';
import Header from '#/components/layout/Header';
import AuthModeCard from '#/features/auth/components/AuthModeCard';
import EmailCodeFormStart from '#/features/auth/components/EmailCodeFormStart';
import { useGoogleOAuth } from '#/features/auth/hooks/useGoogleOAuth';

export const Route = createFileRoute('/sign-up/')({ component: SignUpRoute });

function SignUpRoute() {
  const { start, submitting, error } = useGoogleOAuth('sign-up');
  return (
    <AuthModeCard
      mode="sign-up"
      header={<Header showMeta={false} />}
      start={start}
      submitting={submitting}
      error={error}
      EmailForm={EmailCodeFormStart}
    />
  );
}
