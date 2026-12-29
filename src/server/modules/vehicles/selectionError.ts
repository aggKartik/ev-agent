export class VehicleSelectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VehicleSelectionError';
  }
}

export const NO_TESLA_VEHICLE_MESSAGE =
  'No Tesla vehicle found on your account. Add a vehicle in the Tesla app, then try again.';

export const TESLA_VEHICLE_NOT_IN_FLEET_MESSAGE =
  'That vehicle was not found on your Tesla account. Refresh the list and pick a vehicle from your account.';

export const TESLA_IDENTITY_UNRESOLVED_MESSAGE =
  'Could not resolve your Tesla model and year from its VIN. Contact support if this persists.';
