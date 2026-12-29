import { onboardingVehicleSummary } from '#/client/features/onboarding/helpers/vehicleSummary';
import type { TeslaVehicleClientRow } from '#/shared/tesla/client';

function isCatalogIdentityReady(args: {
  model: string | null;
  year: string | null;
}): boolean {
  const model = args.model?.trim();
  const year = args.year;
  return (
    typeof model === 'string' &&
    model.length > 0 &&
    typeof year === 'string' &&
    /^\d{4}$/.test(year)
  );
}

export function describeFleetIdentity(args: {
  teslaLinked: boolean;
  fleetFetchSucceeded: boolean;
  fleetVehicles: TeslaVehicleClientRow[] | null;
  selectedRow: TeslaVehicleClientRow | null;
  selectedPrefill: TeslaVehicleClientRow['onboardingIdentity'] | null;
}) {
  const prefillSuccess = args.teslaLinked && args.fleetFetchSucceeded;
  const catalogIdentityReady = isCatalogIdentityReady({
    model: args.selectedPrefill?.model ?? null,
    year: args.selectedPrefill?.year ?? null,
  });
  return {
    identityReady:
      prefillSuccess && args.selectedRow != null && catalogIdentityReady,
    linkedButNoVinIdentity:
      prefillSuccess &&
      (args.fleetVehicles?.length ?? 0) > 0 &&
      args.selectedRow != null &&
      !catalogIdentityReady,
    linkedWithoutVehicleSlot:
      prefillSuccess && args.fleetVehicles?.length === 0,
  };
}

export function providerLabel(
  slug: string,
  providers: Array<{ slug: string; label: string }> | undefined,
) {
  return (
    providers?.find((provider) => provider.slug === slug)?.label ??
    slug.charAt(0).toUpperCase() + slug.slice(1)
  );
}

export function teslaConnectedDetail(args: {
  selectedPrefill: TeslaVehicleClientRow['onboardingIdentity'] | null;
  teslaLinked: boolean;
}) {
  const trimmedTeslaSummary = onboardingVehicleSummary(
    args.selectedPrefill,
  ).trim();
  if (trimmedTeslaSummary.length > 0) {
    return { trimmedTeslaSummary, teslaConnectedDetail: trimmedTeslaSummary };
  }
  return {
    trimmedTeslaSummary,
    teslaConnectedDetail: args.teslaLinked ? 'Live data ready' : null,
  };
}

export function selectedFleetRow(
  fleetVehicles: TeslaVehicleClientRow[] | null,
  selectedTeslaVehicleId: string,
) {
  if (!fleetVehicles || !selectedTeslaVehicleId.trim()) return null;
  return (
    fleetVehicles.find(
      (vehicle) => vehicle.id === selectedTeslaVehicleId.trim(),
    ) ?? null
  );
}
