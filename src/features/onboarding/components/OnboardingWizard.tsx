import { useStore } from '@tanstack/react-form';
import { useCallback } from 'react';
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
import { useOnboardingForm } from '#/features/onboarding/hooks/useOnboardingForm';
import { useOnboardingPersist } from '#/features/onboarding/hooks/useOnboardingPersist';
import { useOnboardingStepChrome } from '#/features/onboarding/hooks/useOnboardingStepChrome';
import { useOnboardingStepper } from '#/features/onboarding/hooks/useOnboardingStepper';
import type { OnboardingWizardProps } from '#/features/onboarding/types/fleet';
import { steps } from '#/features/onboarding/types/steps';

export default function OnboardingWizard({
  search,
  initialStep,
  defaultValues,
  header,
  useFleet,
  useSubmit,
  ConnectStepComponent,
}: OnboardingWizardProps) {
  const form = useOnboardingForm(defaultValues);
  const { currentStep, direction, transitionKey, goNext, goPrev, goTo } =
    useOnboardingStepper(initialStep);

  useOnboardingPersist(form, currentStep);

  const formValues = useStore(form.store, (state) => state.values);
  const fleet = useFleet(formValues.teslaVehicleId);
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
  } = useSubmit();

  useKeyboardStepNavigation({
    enabled: chrome.showPinnedFormNav,
    canAdvance: chrome.canAdvance,
    onPrev: goPrev,
    onNext: goNext,
  });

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
      header={header(
        `SESSION · ${String(chrome.stepIndex + 1).padStart(2, '0')}/${String(steps.length).padStart(2, '0')}`,
      )}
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
          ConnectStepComponent={ConnectStepComponent}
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
