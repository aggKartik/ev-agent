// The proof upload replaces the Mapbox adapter so browser tests need no paid keys.
const places = [
  { primary: 'Proof Station', coordinate: { lat: 40.71, lng: -74.01 } },
  { primary: 'Proof Park', coordinate: { lat: 40.78, lng: -73.96 } },
  { primary: 'Proof Timeout', coordinate: { lat: 40.82, lng: -73.95 } },
  { primary: 'Proof Error', coordinate: { lat: 40.85, lng: -73.92 } },
];
export async function mapboxSuggest({ query }: { query: string }) {
  return places
    .filter(({ primary }) =>
      primary.toLowerCase().includes(query.toLowerCase()),
    )
    .map(({ primary }) => ({
      mapboxId: primary,
      primary,
      secondary: 'Test fixture',
    }));
}
export async function mapboxRetrieve({ mapboxId }: { mapboxId: string }) {
  const place = places.find(({ primary }) => primary === mapboxId);
  return place
    ? { ...place, full: place.primary, secondary: 'Test fixture' }
    : null;
}
export async function mapboxReverseGeocode() {
  return null;
}
