import {
  describeFleetIdentity,
  providerLabel,
  selectedFleetRow,
  teslaConnectedDetail,
} from '#/client/features/onboarding/helpers/fleetIdentity';
import type { TeslaVehicleClientRow } from '#/shared/tesla/client';

export function composeOnboardingFleet(args: {
  teslaLinked: boolean;
  fleetVehicles: TeslaVehicleClientRow[] | null;
  fleetFetchSucceeded: boolean;
  fleetLoading: boolean;
  selectedTeslaVehicleId: string;
  providers: Array<{ slug: string; label: string }> | undefined;
}) {
  const selectedRow = selectedFleetRow(
    args.fleetVehicles,
    args.selectedTeslaVehicleId,
  );
  const selectedPrefill = selectedRow?.onboardingIdentity ?? null;
  const fleetState = describeFleetIdentity({
    teslaLinked: args.teslaLinked,
    fleetFetchSucceeded: args.fleetFetchSucceeded,
    fleetVehicles: args.fleetVehicles,
    selectedRow,
    selectedPrefill,
  });
  const summary = teslaConnectedDetail({
    selectedPrefill,
    teslaLinked: args.teslaLinked,
  });

  return {
    teslaLinked: args.teslaLinked,
    identityReady: fleetState.identityReady,
    linkedButNoVinIdentity: fleetState.linkedButNoVinIdentity,
    linkedWithoutVehicleSlot: fleetState.linkedWithoutVehicleSlot,
    trimmedTeslaSummary: summary.trimmedTeslaSummary,
    teslaConnectedDetail: summary.teslaConnectedDetail,
    resolveProviderLabel: (slug: string) => providerLabel(slug, args.providers),
    fleetVehicles: args.fleetVehicles,
    fleetLoading: args.fleetLoading,
    fleetFetchSucceeded: args.fleetFetchSucceeded,
  };
}
