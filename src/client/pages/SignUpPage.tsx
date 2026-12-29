import AuthModeCard from '#/features/auth/components/AuthModeCard';
import EmailCodeForm from '#/features/auth/components/EmailCodeForm';
import { useGoogleOAuthRest } from '#/features/auth/hooks/useGoogleOAuthRest';
import CandidateHeader from '../CandidateHeader';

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
