export type AddressSuggestion = {
  /** Opaque id the adapter uses to retrieve the full feature. */
  providerId: string;
  primary: string;
  secondary: string;
};

export type ResolvedAddress = {
  full: string;
  primary: string;
  secondary: string;
  coordinate: { lat: number; lng: number };
};
