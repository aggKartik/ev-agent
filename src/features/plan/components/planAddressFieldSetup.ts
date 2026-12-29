import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import type { AddressSuggestion } from '#/shared/http/addresses';

const sanAntonioSuggestion: AddressSuggestion = {
  providerId: 'mapbox-sa',
  primary: 'San Antonio',
  secondary: 'Texas, United States',
};

export function suggestionsForQuery(query: string | undefined) {
  if (query === 'Sa') {
    return { data: [sanAntonioSuggestion], isFetching: false };
  }
  if (query === 'San') {
    return { data: [sanAntonioSuggestion], isFetching: true };
  }
  return { data: undefined, isFetching: false };
}

export function useAddressFieldTestTimers() {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
  });
}
