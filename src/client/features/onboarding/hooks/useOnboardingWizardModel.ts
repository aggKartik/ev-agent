import { useStore } from '@tanstack/react-form';
import { useCallback } from 'react';
import type { OnboardingSearch } from '#/client/features/onboarding/helpers/search';
import { useKeyboardStepNavigation } from '#/client/features/onboarding/hooks/useKeyboardStepNavigation';
import { useOAuthCallbackResult } from '#/client/features/onboarding/hooks/useOAuthCallbackResult';
import { useOnboardingAutofillSingleTeslaVehicle } from '#/client/features/onboarding/hooks/useOnboardingAutofillSingleTeslaVehicle';
import {
  type OnboardingForm,
  useOnboardingForm,
} from '#/client/features/onboarding/hooks/useOnboardingForm';
import { useOnboardingPersist } from '#/client/features/onboarding/hooks/useOnboardingPersist';
import { useOnboardingStepChrome } from '#/client/features/onboarding/hooks/useOnboardingStepChrome';
import { useOnboardingStepper } from '#/client/features/onboarding/hooks/useOnboardingStepper';
import type {
  OnboardingWizardFleet,
  OnboardingWizardProps,
} from '#/client/features/onboarding/types/fleet';
import { type Step, steps } from '#/client/features/onboarding/types/steps';

export function onboardingSessionLabel(stepIndex: number) {
  return `SESSION · ${String(stepIndex + 1).padStart(2, '0')}/${String(steps.length).padStart(2, '0')}`;
}

function useWizardFleet(
  form: OnboardingForm,
  teslaVehicleId: string,
  useFleet: OnboardingWizardProps['useFleet'],
) {
  const fleet = useFleet(teslaVehicleId);
  useOnboardingAutofillSingleTeslaVehicle({
    teslaLinked: fleet.teslaLinked,
    fleetLoading: fleet.fleetLoading,
    fleetVehicles: fleet.fleetVehicles,
    teslaVehicleId,
    form,
  });
  return fleet;
}

function useWizardConnectResult(args: {
  search: OnboardingSearch;
  currentStep: Step;
  form: OnboardingForm;
  fleet: OnboardingWizardFleet;
  goTo: (step: Step, direction?: 'forward' | 'back') => void;
}) {
  const { search, currentStep, form, fleet, goTo } = args;
  const { errorReason } = useOAuthCallbackResult({
    search,
    currentStep,
    goToConnect: useCallback(() => goTo('CONNECT'), [goTo]),
    onConnected: useCallback(
      (slug) => {
        form.setFieldValue('connect', fleet.resolveProviderLabel(slug));
      },
      [form, fleet],
    ),
  });
  return errorReason ?? null;
}

export function useOnboardingWizardModel({
  search,
  initialStep,
  defaultValues,
  useFleet,
  useSubmit,
}: Pick<
  OnboardingWizardProps,
  'search' | 'initialStep' | 'defaultValues' | 'useFleet' | 'useSubmit'
>) {
  const form = useOnboardingForm(defaultValues);
  const stepper = useOnboardingStepper(initialStep);
  useOnboardingPersist(form, stepper.currentStep);

  const formValues = useStore(form.store, (state) => state.values);
  const fleet = useWizardFleet(form, formValues.teslaVehicleId, useFleet);
  const connectErrorReason = useWizardConnectResult({
    search,
    currentStep: stepper.currentStep,
    form,
    fleet,
    goTo: stepper.goTo,
  });
  const chrome = useOnboardingStepChrome({
    currentStep: stepper.currentStep,
    formValues,
    identityReady: fleet.identityReady,
  });
  const submit = useSubmit();

  useKeyboardStepNavigation({
    enabled: chrome.showPinnedFormNav,
    canAdvance: chrome.canAdvance,
    onPrev: stepper.goPrev,
    onNext: stepper.goNext,
  });

  return {
    chrome,
    connectErrorReason,
    currentStep: stepper.currentStep,
    direction: stepper.direction,
    fleet,
    form,
    formValues,
    goNext: stepper.goNext,
    goPrev: stepper.goPrev,
    isSubmitting: submit.isSubmitting,
    submitError: submit.error,
    submitOnboarding: submit.submit,
    transitionKey: stepper.transitionKey,
  };
}
