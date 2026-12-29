import { env } from '#/server/common/config/env';

type OcmConnection = {
  PowerKW?: number | null;
  Quantity?: number | null;
};

type OcmStation = {
  AddressInfo?: {
    Title?: string;
    Latitude?: number;
    Longitude?: number;
  };
  OperatorInfo?: { Title?: string } | null;
  Connections?: OcmConnection[];
};

export type OpenChargeMapStation = {
  name: string;
  network: string;
  powerKw: number;
  stalls: number;
  coordinate: { lat: number; lng: number };
};

export type OpenChargeMapSearchInput = {
  near: { lat: number; lng: number };
  radiusMiles: number;
  minPowerKw?: number;
};

function buildOpenChargeMapRequest({
  near,
  radiusMiles,
}: OpenChargeMapSearchInput): { url: string; headers: Record<string, string> } {
  const params = new URLSearchParams({
    output: 'json',
    latitude: String(near.lat),
    longitude: String(near.lng),
    distance: String(radiusMiles),
    distanceunit: 'Miles',
    maxresults: '20',
    compact: 'true',
    verbose: 'false',
  });
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (env.OPENCHARGEMAP_KEY) headers['X-API-Key'] = env.OPENCHARGEMAP_KEY;
  return {
    url: `https://api.openchargemap.io/v3/poi/?${params.toString()}`,
    headers,
  };
}

function maxConnectionPower(connections: OcmConnection[]): number {
  return connections.reduce((max, conn) => {
    const kw = typeof conn.PowerKW === 'number' ? conn.PowerKW : 0;
    return Math.max(max, kw);
  }, 0);
}

function totalConnectionStalls(connections: OcmConnection[]): number {
  return connections.reduce((sum, conn) => {
    const qty = typeof conn.Quantity === 'number' ? conn.Quantity : 0;
    return sum + qty;
  }, 0);
}

function coordinateFromAddressInfo(
  address: NonNullable<OcmStation['AddressInfo']>,
): OpenChargeMapStation['coordinate'] | null {
  const lat = address.Latitude;
  if (typeof lat !== 'number') return null;
  const lng = address.Longitude;
  if (typeof lng !== 'number') return null;
  return { lat, lng };
}

function stationCoordinate(
  station: OcmStation,
): OpenChargeMapStation['coordinate'] | null {
  const address = station.AddressInfo;
  return address ? coordinateFromAddressInfo(address) : null;
}

function stationConnections(station: OcmStation): OcmConnection[] {
  return Array.isArray(station.Connections) ? station.Connections : [];
}

function failsPowerFilter(
  powerKw: number,
  minPowerKw: number | undefined,
): boolean {
  return typeof minPowerKw === 'number' && powerKw < minPowerKw;
}

function stationName(station: OcmStation): string {
  return station.AddressInfo?.Title ?? 'Charging station';
}

function stationNetwork(station: OcmStation): string {
  return station.OperatorInfo?.Title ?? 'Unknown network';
}

function buildStationCandidate(
  station: OcmStation,
  coordinate: OpenChargeMapStation['coordinate'],
  connections: OcmConnection[],
): OpenChargeMapStation {
  return {
    name: stationName(station),
    network: stationNetwork(station),
    powerKw: maxConnectionPower(connections),
    stalls: totalConnectionStalls(connections),
    coordinate,
  };
}

function stationToCandidate(
  station: OcmStation,
  minPowerKw: number | undefined,
): OpenChargeMapStation | null {
  const coordinate = stationCoordinate(station);
  if (!coordinate) return null;
  const connections = stationConnections(station);
  const candidate = buildStationCandidate(station, coordinate, connections);
  return failsPowerFilter(candidate.powerKw, minPowerKw) ? null : candidate;
}

function parseStations(
  raw: unknown,
  minPowerKw: number | undefined,
): OpenChargeMapStation[] {
  if (!Array.isArray(raw)) {
    throw new Error('OpenChargeMap returned a non-array payload');
  }
  return raw
    .map((station) => stationToCandidate(station as OcmStation, minPowerKw))
    .filter((station): station is OpenChargeMapStation => station !== null);
}

export async function readOpenChargeMapStations(
  input: OpenChargeMapSearchInput,
  signal?: AbortSignal,
): Promise<OpenChargeMapStation[]> {
  const { url, headers } = buildOpenChargeMapRequest(input);
  const response = await fetch(url, { headers, signal });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw Object.assign(new Error('OpenChargeMap request failed'), {
      statusCode: response.status,
    });
  }
  return parseStations(await response.json(), input.minPowerKw);
}
