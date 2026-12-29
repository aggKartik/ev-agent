import AuthModeCard from '#/client/auth/components/AuthModeCard';
import EmailCodeForm from '#/client/auth/components/EmailCodeForm';
import { useGoogleOAuthRest } from '#/client/auth/hooks/useGoogleOAuthRest';
import CandidateHeader from '#/client/CandidateHeader';

export function SignInPage() {
  const { start, submitting, error } = useGoogleOAuthRest('sign-in');
  return (
    <AuthModeCard
      mode="sign-in"
      header={<CandidateHeader showMeta={false} />}
      start={start}
      submitting={submitting}
      error={error}
      EmailForm={EmailCodeForm}
    />
  );
}
