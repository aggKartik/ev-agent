import type { ReactNode } from 'react';
import { Box } from 'styled-system/jsx';
import AppShell from '#/client/components/layout/AppShell';
import OnboardingWizard from '#/client/features/onboarding/components/OnboardingWizard';
import type { OnboardingSearch } from '#/client/features/onboarding/helpers/search';
import type { OnboardingWizardProps } from '#/client/features/onboarding/types/fleet';
import type {
  OnboardingFormValues,
  Step,
} from '#/client/features/onboarding/types/steps';
import { onboarding } from '#/styled-system/recipes';

function onboardingDefaultValues(
  initial: OnboardingFormValues,
  firstName: string | null | undefined,
): OnboardingFormValues {
  return {
    ...initial,
    name: initial.name.trim() || (firstName?.trim() ?? ''),
  };
}

export default function OnboardingProfileGate({
  fetched,
  firstName,
  initial,
  search,
  header,
  useFleet,
  useSubmit,
  ConnectStepComponent,
}: {
  fetched: boolean;
  firstName: string | null | undefined;
  initial: { step: Step; values: OnboardingFormValues };
  search: OnboardingSearch;
  header: (sessionLabel: string) => ReactNode;
} & Pick<
  OnboardingWizardProps,
  'useFleet' | 'useSubmit' | 'ConnectStepComponent'
>) {
  const o = onboarding();
  if (!fetched) {
    return (
      <AppShell
        header={header('SESSION · --/--')}
        background="horizon-only"
        stage="onboarding"
        stageTopAlign={false}
      >
        <Box className={o.loading}>Loading your profile…</Box>
      </AppShell>
    );
  }

  return (
    <OnboardingWizard
      search={search}
      initialStep={initial.step}
      defaultValues={onboardingDefaultValues(initial.values, firstName)}
      header={header}
      useFleet={useFleet}
      useSubmit={useSubmit}
      ConnectStepComponent={ConnectStepComponent}
    />
  );
}
