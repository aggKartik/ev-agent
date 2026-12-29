import { useNavigate } from '@tanstack/react-router';
import CandidateHeader from '#/client/CandidateHeader';
import AppShell, { StageInner } from '#/client/components/layout/AppShell';
import WelcomeStep from '#/client/home/components/WelcomeStep';
import { emptyOnboardingSearch } from '#/client/navigation/onboardingSearch';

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
