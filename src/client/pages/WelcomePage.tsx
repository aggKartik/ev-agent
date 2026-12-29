import { useNavigate } from '@tanstack/react-router';
import AppShell, { StageInner } from '#/client/components/layout/AppShell';
import WelcomeStep from '#/client/features/onboarding/components/WelcomeStep';
import { emptyOnboardingSearch } from '#/client/features/onboarding/helpers/search';
import CandidateHeader from '../CandidateHeader';

export function WelcomePage() {
  const navigate = useNavigate();

  const handleContinue = () => {
    void navigate({ to: '/onboarding', search: emptyOnboardingSearch });
  };

  return (
    <AppShell
      header={
        <CandidateHeader
          sessionLabel="SESSION · 00/08"
          buildLabel="v1.0 BETA"
          showMeta
        />
      }
    >
      <StageInner>
        <WelcomeStep onContinue={handleContinue} />
      </StageInner>
    </AppShell>
  );
}
