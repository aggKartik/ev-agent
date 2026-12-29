/** Columns selected for a persisted vehicle row. */
export const VEHICLE_COLUMNS = [
  'id',
  'userId',
  'make',
  'model',
  'year',
  'vin',
  'teslaVehicleId',
  'targetArrivalSocPercent',
  'postChargeSocPercent',
  'overrideUsableRangeMiles',
  'overrideBatteryCapacityKwh',
  'overrideConsumptionWhPerMile',
  'overrideConnectorTypes',
] as const;
