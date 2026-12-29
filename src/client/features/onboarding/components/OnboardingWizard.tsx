import AppShell from '#/client/components/layout/AppShell';
import OnboardingPinnedNav from '#/client/features/onboarding/components/OnboardingPinnedNav';
import OnboardingProgressStrip from '#/client/features/onboarding/components/OnboardingProgressStrip';
import {
  ConnectStepSlot,
  NameStepSlot,
  SuccessStepSlot,
} from '#/client/features/onboarding/components/OnboardingStepSlots';
import OnboardingStepStage from '#/client/features/onboarding/components/OnboardingStepStage';
import {
  onboardingSessionLabel,
  useOnboardingWizardModel,
} from '#/client/features/onboarding/hooks/useOnboardingWizardModel';
import type { OnboardingWizardProps } from '#/client/features/onboarding/types/fleet';

export default function OnboardingWizard(props: OnboardingWizardProps) {
  const model = useOnboardingWizardModel(props);
  const { chrome } = model;

  return (
    <AppShell
      header={props.header(onboardingSessionLabel(chrome.stepIndex))}
      progress={
        chrome.showProgress ? (
          <OnboardingProgressStrip
            label={chrome.progressLabel}
            percent={chrome.progressValue}
          />
        ) : null
      }
      footer={
        chrome.showPinnedFormNav ? (
          <OnboardingPinnedNav
            canAdvance={chrome.canAdvance}
            primaryLabel={chrome.primaryActionLabel}
            onPrev={model.goPrev}
            onNext={model.goNext}
          />
        ) : null
      }
      background="horizon-only"
      stage="onboarding"
      stageTopAlign={false}
    >
      <OnboardingStepStage
        transitionKey={model.transitionKey}
        direction={model.direction}
      >
        <NameStepSlot
          visible={model.currentStep === 'NAME'}
          form={model.form}
          onNext={model.goNext}
        />
        <ConnectStepSlot
          visible={model.currentStep === 'CONNECT'}
          form={model.form}
          formValues={model.formValues}
          fleet={model.fleet}
          connectErrorReason={model.connectErrorReason}
          ConnectStepComponent={props.ConnectStepComponent}
        />
        <SuccessStepSlot
          visible={model.currentStep === 'SUCCESS'}
          fleet={model.fleet}
          submitError={model.submitError}
          isSubmitting={model.isSubmitting}
          onSubmit={() => {
            void model.submitOnboarding(model.formValues.name.trim(), {
              teslaVehicleId: model.formValues.teslaVehicleId,
            });
          }}
        />
      </OnboardingStepStage>
    </AppShell>
  );
}
