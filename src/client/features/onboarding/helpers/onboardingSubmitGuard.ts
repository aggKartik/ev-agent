export function onboardingSubmitGuard(
  firstNameRaw: string,
  teslaVehicleId: string,
):
  | { ok: true; firstName: string; teslaVehicleId: string }
  | { ok: false; error?: string } {
  const firstName = firstNameRaw.trim();
  if (!firstName) return { ok: false };
  const tid = teslaVehicleId.trim();
  if (!tid) return { ok: false, error: 'Pick a Tesla vehicle to continue.' };
  return { ok: true, firstName, teslaVehicleId: tid };
}

export function onboardingSubmitErrorMessage(err: unknown) {
  return err instanceof Error
    ? err.message
    : 'Could not finish setup. Try again.';
}
