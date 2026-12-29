import {
  onboardingSubmitErrorMessage,
  onboardingSubmitGuard,
} from '#/client/features/onboarding/helpers/onboardingSubmitGuard';

export async function runOnboardingSubmit(args: {
  firstNameRaw: string;
  teslaVehicleId: string;
  setSubmitError: (error: string | null) => void;
  write: (firstName: string, teslaVehicleId: string) => Promise<void>;
  finish: () => Promise<void>;
}) {
  args.setSubmitError(null);
  const guarded = onboardingSubmitGuard(args.firstNameRaw, args.teslaVehicleId);
  if (!guarded.ok) {
    if (guarded.error) args.setSubmitError(guarded.error);
    return;
  }
  try {
    await args.write(guarded.firstName, guarded.teslaVehicleId);
    await args.finish();
  } catch (err) {
    args.setSubmitError(onboardingSubmitErrorMessage(err));
  }
}
