/**
 * Browser-safe Tesla Fleet row used by onboarding and dashboard.
 * Mirrors the server summary plus VIN-decoded onboarding identity
 * without importing server internals.
 */
export type TeslaPrefillFromFleet = {
  id: string;
  vin: string | null;
  displayName: string | null;
  make: 'Tesla';
  model: string | null;
  year: string | null;
};

export type TeslaVehicleSummary = {
  id: string;
  vin: string | null;
  displayName: string | null;
  state: string | null;
  odometerMi: number | null;
  batteryLevel: number | null;
  usableBatteryLevel: number | null;
  chargeLimitSoc: number | null;
  batteryRangeMi: number | null;
  latitude: number | null;
  longitude: number | null;
  gpsAsOf: string | null;
};

export type TeslaVehicleClientRow = TeslaVehicleSummary & {
  onboardingIdentity: TeslaPrefillFromFleet;
};

export type TeslaFleetSnapshot = {
  vehicles: TeslaVehicleClientRow[];
  refreshedAt: string;
};

export type TeslaCurrentLocation = {
  lat: number;
  lng: number;
  asOf: string | null;
} | null;

export type TeslaNavigationCapability = {
  available: boolean;
  reason: string | null;
};

export type TeslaVehicleSuggestion = {
  linked: boolean;
  vehicle?: TeslaPrefillFromFleet | null;
};
