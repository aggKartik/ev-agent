import AuthModeCard from '#/features/auth/components/AuthModeCard';
import EmailCodeForm from '#/features/auth/components/EmailCodeForm';
import { useGoogleOAuthRest } from '#/features/auth/hooks/useGoogleOAuthRest';
import CandidateHeader from '../CandidateHeader';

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
