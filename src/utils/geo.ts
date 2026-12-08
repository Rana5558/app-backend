/** Earth radius in meters. */
const EARTH_RADIUS_M = 6_371_000;

export type GeoPoint = {
  latitude: number;
  longitude: number;
};

export function asGeoPoint(lat: unknown, lng: unknown): GeoPoint | null {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return { latitude: lat, longitude: lng };
}

export function isValidLatLng(lat: unknown, lng: unknown): boolean {
  return asGeoPoint(lat, lng) != null;
}

/** Mongo GeoJSON Point: coordinates are [longitude, latitude]. */
export function toGeoJsonPoint(latitude: number, longitude: number) {
  return {
    type: 'Point' as const,
    coordinates: [longitude, latitude] as [number, number],
  };
}

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}
