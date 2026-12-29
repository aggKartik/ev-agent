import {
  deriveTeslaStatus,
  deriveVehiclesQuery,
} from '#/features/dashboard/hooks/dashboardTeslaQueries';
import type { DashboardSummary } from '#/features/dashboard/types/contracts';
import {
  buildDashboardSummary,
  type ComposeTeslaInput,
  composeTeslaSummary,
} from '#/features/dashboard/utils/helpers';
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
