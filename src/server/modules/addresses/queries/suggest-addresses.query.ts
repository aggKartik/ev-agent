import { Injectable } from '@nestjs/common';
import type { AddressSuggestion } from '#/shared/http/addresses';
import { mapboxSuggest } from '../clients/mapbox-search.client';

@Injectable()
export class SuggestAddressesQuery {
  async execute(input: {
    query: string;
    sessionToken: string;
    proximity?: { lat: number; lng: number };
    signal?: AbortSignal;
  }): Promise<AddressSuggestion[]> {
    const raw = await mapboxSuggest(input);
    return raw.map((suggestion) => ({
      providerId: suggestion.mapboxId,
      primary: suggestion.primary,
      secondary: suggestion.secondary,
    }));
  }
}
