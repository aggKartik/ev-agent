import { Injectable } from '@nestjs/common';
import type { ResolvedAddress } from '#/shared/http/addresses';
import {
  mapboxRetrieve,
  mapboxReverseGeocode,
} from '../clients/mapbox-search.client';

export type LookUpAddressInput =
  | {
      providerId: string;
      sessionToken: string;
      signal?: AbortSignal;
    }
  | {
      coordinate: { lat: number; lng: number };
      signal?: AbortSignal;
    };

@Injectable()
export class LookUpAddressQuery {
  async execute(input: LookUpAddressInput): Promise<ResolvedAddress | null> {
    if ('providerId' in input) {
      return mapboxRetrieve({
        mapboxId: input.providerId,
        sessionToken: input.sessionToken,
        signal: input.signal,
      });
    }
    return mapboxReverseGeocode({
      coordinate: input.coordinate,
      signal: input.signal,
      failOnHttpError: true,
    });
  }
}
