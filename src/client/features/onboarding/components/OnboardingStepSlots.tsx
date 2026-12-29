import type { ComponentType } from 'react';
import ConnectStep, {
  type ConnectStepProps,
} from '#/client/features/onboarding/components/ConnectStep';
import NameStep from '#/client/features/onboarding/components/NameStep';
import OnboardingConnectNotice from '#/client/features/onboarding/components/OnboardingConnectNotice';
import SuccessStep from '#/client/features/onboarding/components/SuccessStep';
import type { OnboardingForm } from '#/client/features/onboarding/hooks/useOnboardingForm';
import type { OnboardingWizardFleet } from '#/client/features/onboarding/types/fleet';
import type { OnboardingFormValues } from '#/client/features/onboarding/types/steps';

type WizardFleet = OnboardingWizardFleet;

export function NameStepSlot({
  visible,
  form,
  onNext,
}: {
  visible: boolean;
  form: OnboardingForm;
  onNext: () => void;
}) {
  if (!visible) return null;
  return (
    <form.Field name="name">
      {(field) => (
        <NameStep
          value={field.state.value}
          onChange={field.handleChange}
          onNext={() => {
            field.handleBlur();
            onNext();
          }}
        />
      )}
    </form.Field>
  );
}

export function ConnectStepSlot({
  visible,
  form,
  formValues,
  fleet,
  connectErrorReason,
  ConnectStepComponent = ConnectStep,
}: {
  visible: boolean;
  form: OnboardingForm;
  formValues: OnboardingFormValues;
  fleet: WizardFleet;
  connectErrorReason: string | null;
  ConnectStepComponent?: ComponentType<ConnectStepProps>;
}) {
  if (!visible) return null;
  const noticeKind = pickConnectNoticeKind(fleet);
  return (
    <>
      <form.Field name="connect">
        {(field) => (
          <ConnectStepComponent
            value={field.state.value}
            onChange={field.handleChange}
            errorReason={connectErrorReason ?? undefined}
            connectedDetails={{ tesla: fleet.teslaConnectedDetail }}
            isTeslaLinked={fleet.teslaLinked}
            teslaFleetVehicles={fleet.fleetVehicles}
            teslaFleetLoading={fleet.fleetLoading}
            selectedTeslaVehicleId={formValues.teslaVehicleId}
            onTeslaVehicleIdChange={(id) =>
              form.setFieldValue('teslaVehicleId', id)
            }
          />
        )}
      </form.Field>
      {noticeKind ? <OnboardingConnectNotice kind={noticeKind} /> : null}
    </>
  );
}

export function SuccessStepSlot({
  visible,
  fleet,
  submitError,
  isSubmitting,
  onSubmit,
}: {
  visible: boolean;
  fleet: WizardFleet;
  submitError: string | null;
  isSubmitting: boolean;
  onSubmit: () => void;
}) {
  if (!visible) return null;
  return (
    <SuccessStep
      carSummary={fleet.trimmedTeslaSummary || undefined}
      errorMessage={submitError}
      isSubmitting={isSubmitting}
      onNext={onSubmit}
    />
  );
}

function pickConnectNoticeKind(
  fleet: WizardFleet,
): 'noVehicle' | 'vinIdentity' | null {
  if (fleet.linkedWithoutVehicleSlot) return 'noVehicle';
  if (fleet.linkedButNoVinIdentity) return 'vinIdentity';
  return null;
}
