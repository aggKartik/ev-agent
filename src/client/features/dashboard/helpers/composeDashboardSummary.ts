import {
  deriveTeslaStatus,
  deriveVehiclesQuery,
} from '#/client/features/dashboard/helpers/dashboardTeslaQueries';
import {
  buildDashboardSummary,
  type ComposeTeslaInput,
  composeTeslaSummary,
} from '#/client/features/dashboard/helpers/helpers';
import type { DashboardSummary } from '#/client/features/dashboard/types/contracts';
import type { TeslaVehicleClientRow } from '#/shared/tesla/client';
import { pickTeslaVehicleForIdentity } from '#/shared/vehicles/teslaPick';

export function composeDashboardSummary(args: {
  firstName: string | null;
  teslaStatus: {
    data: { linked: boolean } | undefined;
    isPending: boolean;
    isError: boolean;
    error: { message?: string } | null;
  };
  teslaLinked: boolean;
  vehicles: {
    data: TeslaVehicleClientRow[] | undefined;
    isPending: boolean;
    isLoading: boolean;
    isFetching: boolean;
    isError: boolean;
    error: { message?: string } | null;
    dataUpdatedAt: number;
  };
  profileVehicle: ComposeTeslaInput['profileVehicle'];
}): DashboardSummary {
  const tesla = composeTeslaSummary({
    teslaStatus: deriveTeslaStatus(args.teslaStatus, args.teslaLinked),
    vehiclesQuery: deriveVehiclesQuery(args.vehicles),
    profileVehicle: args.profileVehicle,
    pickVehicle: pickTeslaVehicleForIdentity,
  });
  return buildDashboardSummary({ firstName: args.firstName, tesla });
}
