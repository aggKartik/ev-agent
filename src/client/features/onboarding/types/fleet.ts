import type { ComponentType, ReactNode } from 'react';
import type { ConnectStepProps } from '#/client/features/onboarding/components/ConnectStep';
import type { OnboardingSearch } from '#/client/features/onboarding/helpers/search';
import type {
  OnboardingFormValues,
  Step,
} from '#/client/features/onboarding/types/steps';
import type { TeslaVehicleClientRow } from '#/shared/tesla/client';

export type OnboardingSubmitApi = {
  submit: (
    firstName: string,
    formValues: { teslaVehicleId: string },
  ) => Promise<void> | void;
  isSubmitting: boolean;
  error: string | null;
};

export type OnboardingWizardFleet = {
  teslaLinked: boolean;
  identityReady: boolean;
  linkedButNoVinIdentity: boolean;
  linkedWithoutVehicleSlot: boolean;
  trimmedTeslaSummary: string;
  teslaConnectedDetail: string | null;
  resolveProviderLabel: (slug: string) => string;
  fleetVehicles: TeslaVehicleClientRow[] | null;
  fleetLoading: boolean;
  fleetFetchSucceeded: boolean;
};

export type OnboardingWizardProps = {
  search: OnboardingSearch;
  initialStep: Step;
  defaultValues: OnboardingFormValues;
  header: (sessionLabel: string) => ReactNode;
  useFleet: (selectedTeslaVehicleId: string) => OnboardingWizardFleet;
  useSubmit: () => OnboardingSubmitApi;
  ConnectStepComponent?: ComponentType<ConnectStepProps>;
};
