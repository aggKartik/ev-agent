import AuthModeCard from '#/client/auth/components/AuthModeCard';
import EmailCodeForm from '#/client/auth/components/EmailCodeForm';
import { useGoogleOAuthRest } from '#/client/auth/hooks/useGoogleOAuthRest';
import CandidateHeader from '#/client/CandidateHeader';

export function SignUpPage() {
  const { start, submitting, error } = useGoogleOAuthRest('sign-up');
  return (
    <AuthModeCard
      mode="sign-up"
      header={<CandidateHeader showMeta={false} />}
      start={start}
      submitting={submitting}
      error={error}
      EmailForm={EmailCodeForm}
    />
  );
}
