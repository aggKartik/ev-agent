import { useAuth } from '@clerk/react';
import { useStore } from '@tanstack/react-form';
import { useQuery } from '@tanstack/react-query';
import { useSearch } from '@tanstack/react-router';
import { useCallback } from 'react';
import { Box } from 'styled-system/jsx';
import AppShell from '#/components/layout/AppShell';
import OnboardingPinnedNav from '#/features/onboarding/components/OnboardingPinnedNav';
import OnboardingProgressStrip from '#/features/onboarding/components/OnboardingProgressStrip';
import {
  ConnectStepSlot,
  NameStepSlot,
  SuccessStepSlot,
} from '#/features/onboarding/components/OnboardingStepSlots';
import OnboardingStepStage from '#/features/onboarding/components/OnboardingStepStage';
import { useKeyboardStepNavigation } from '#/features/onboarding/hooks/useKeyboardStepNavigation';
import { useOAuthCallbackResult } from '#/features/onboarding/hooks/useOAuthCallbackResult';
import { useOnboardingAutofillSingleTeslaVehicle } from '#/features/onboarding/hooks/useOnboardingAutofillSingleTeslaVehicle';
import { useOnboardingFleetContextRest } from '#/features/onboarding/hooks/useOnboardingFleetContextRest';
import { useOnboardingForm } from '#/features/onboarding/hooks/useOnboardingForm';
import { useOnboardingInitialState } from '#/features/onboarding/hooks/useOnboardingInitialState';
import { useOnboardingPersist } from '#/features/onboarding/hooks/useOnboardingPersist';
import { useOnboardingStepChrome } from '#/features/onboarding/hooks/useOnboardingStepChrome';
import { useOnboardingStepper } from '#/features/onboarding/hooks/useOnboardingStepper';
import { useOnboardingSubmitRest } from '#/features/onboarding/hooks/useOnboardingSubmitRest';
import type {
  OnboardingFormValues,
  Step,
} from '#/features/onboarding/types/steps';
import { steps } from '#/features/onboarding/types/steps';
import {
  type OnboardingSearch,
  parseOnboardingSearch,
} from '#/features/onboarding/utils/search';
import { getMe } from '#/lib/api';
import { queryKeys } from '#/lib/queryKeys';
import { onboarding } from '#/styled-system/recipes';
import CandidateHeader from '../CandidateHeader';

export function OnboardingPage() {
  const search = parseOnboardingSearch(
    useSearch({ strict: false }) as Record<string, unknown>,
  );
  const { userId } = useAuth();
  const initial = useOnboardingInitialState();
  const profileQuery = useQuery({
    queryKey: queryKeys.me(userId ?? 'anonymous'),
    queryFn: ({ signal }) => getMe(signal),
    enabled: Boolean(userId),
    staleTime: 5 * 60_000,
  });

  const o = onboarding();

  if (!profileQuery.isFetched) {
    return (
      <AppShell
        header={
          <CandidateHeader
            sessionLabel="SESSION · --/--"
            buildLabel="v1.0 BETA"
            showMeta
          />
        }
        background="horizon-only"
        stage="onboarding"
        stageTopAlign={false}
      >
        <Box className={o.loading}>Loading your profile…</Box>
      </AppShell>
    );
  }

  const clerkFirst = profileQuery.data?.firstName?.trim() ?? '';
  const defaultValues: OnboardingFormValues = {
    ...initial.values,
    name: initial.values.name.trim() || clerkFirst,
  };

  return (
    <OnboardingWizard
      search={search}
      initialStep={initial.step}
      defaultValues={defaultValues}
      userId={userId ?? 'anonymous'}
    />
  );
}

function OnboardingWizard({
  search,
  initialStep,
  defaultValues,
  userId,
}: {
  search: OnboardingSearch;
  initialStep: Step;
  defaultValues: OnboardingFormValues;
  userId: string;
}) {
  const form = useOnboardingForm(defaultValues);
  const { currentStep, direction, transitionKey, goNext, goPrev, goTo } =
    useOnboardingStepper(initialStep);

  useOnboardingPersist(form, currentStep);

  const formValues = useStore(form.store, (state) => state.values);

  const fleet = useOnboardingFleetContextRest({
    userId,
    selectedTeslaVehicleId: formValues.teslaVehicleId,
  });
  const { resolveProviderLabel } = fleet;

  useOnboardingAutofillSingleTeslaVehicle({
    teslaLinked: fleet.teslaLinked,
    fleetLoading: fleet.fleetLoading,
    fleetVehicles: fleet.fleetVehicles,
    teslaVehicleId: formValues.teslaVehicleId,
    form,
  });

  const { errorReason: connectErrorReason } = useOAuthCallbackResult({
    search,
    currentStep,
    goToConnect: useCallback(() => goTo('CONNECT'), [goTo]),
    onConnected: useCallback(
      (slug) => {
        form.setFieldValue('connect', resolveProviderLabel(slug));
      },
      [form, resolveProviderLabel],
    ),
  });

  const chrome = useOnboardingStepChrome({
    currentStep,
    formValues,
    identityReady: fleet.identityReady,
  });

  const {
    submit: submitOnboarding,
    isSubmitting,
    error: submitError,
  } = useOnboardingSubmitRest(userId);

  useKeyboardStepNavigation({
    enabled: chrome.showPinnedFormNav,
    canAdvance: chrome.canAdvance,
    onPrev: goPrev,
    onNext: goNext,
  });

  const headerNode = (
    <CandidateHeader
      sessionLabel={`SESSION · ${String(chrome.stepIndex + 1).padStart(2, '0')}/${String(steps.length).padStart(2, '0')}`}
      buildLabel="v1.0 BETA"
      showMeta
    />
  );

  const progressNode = chrome.showProgress ? (
    <OnboardingProgressStrip
      label={chrome.progressLabel}
      percent={chrome.progressValue}
    />
  ) : null;

  const footerNode = chrome.showPinnedFormNav ? (
    <OnboardingPinnedNav
      canAdvance={chrome.canAdvance}
      primaryLabel={chrome.primaryActionLabel}
      onPrev={goPrev}
      onNext={goNext}
    />
  ) : null;

  return (
    <AppShell
      header={headerNode}
      progress={progressNode}
      footer={footerNode}
      background="horizon-only"
      stage="onboarding"
      stageTopAlign={false}
    >
      <OnboardingStepStage transitionKey={transitionKey} direction={direction}>
        <NameStepSlot
          visible={currentStep === 'NAME'}
          form={form}
          onNext={goNext}
        />
        <ConnectStepSlot
          visible={currentStep === 'CONNECT'}
          form={form}
          formValues={formValues}
          fleet={fleet}
          connectErrorReason={connectErrorReason ?? null}
        />
        <SuccessStepSlot
          visible={currentStep === 'SUCCESS'}
          fleet={fleet}
          submitError={submitError}
          isSubmitting={isSubmitting}
          onSubmit={() => {
            void submitOnboarding(formValues.name.trim(), {
              teslaVehicleId: formValues.teslaVehicleId,
            });
          }}
        />
      </OnboardingStepStage>
    </AppShell>
  );
}
