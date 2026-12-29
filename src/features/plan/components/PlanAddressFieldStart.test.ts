/** @vitest-environment jsdom */
import { createElement, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanAddressFieldStart } from './PlanAddressFieldStart';
import { assertListboxSurvivesDebouncedEdit } from './planAddressFieldHarness';
import {
  suggestionsForQuery,
  useAddressFieldTestTimers,
} from './planAddressFieldSetup';

const trpcMock = vi.hoisted(() => ({
  useSuggestAddressesQuery: vi.fn(),
  retrieveAddress: vi.fn(),
}));

vi.mock('#/lib/trpc', () => ({
  trpc: {
    plan: {
      suggestAddresses: {
        useQuery: trpcMock.useSuggestAddressesQuery,
      },
    },
    useUtils: () => ({
      plan: {
        retrieveAddress: {
          fetch: trpcMock.retrieveAddress,
        },
      },
    }),
  },
}));

function FieldHarness() {
  const [value, setValue] = useState('Sa');
  return createElement(PlanAddressFieldStart, {
    label: 'Start',
    value,
    kind: 'start',
    onChange: setValue,
    onSelect: vi.fn(),
  });
}

describe('PlanAddressFieldStart', () => {
  useAddressFieldTestTimers();

  beforeEach(() => {
    trpcMock.retrieveAddress.mockResolvedValue({
      full: 'San Antonio, Texas, United States',
      primary: 'San Antonio',
      secondary: 'Texas, United States',
      coordinate: { lat: 29.4252, lng: -98.4946 },
    });
    trpcMock.useSuggestAddressesQuery.mockImplementation(({ query }) =>
      suggestionsForQuery(query),
    );
  });

  it('keeps the listbox mounted while a multi-character edit enters a debounced fetch transition', () => {
    assertListboxSurvivesDebouncedEdit({
      tree: createElement(FieldHarness),
      expectSanQuery: () => {
        expect(trpcMock.useSuggestAddressesQuery).toHaveBeenCalledWith(
          expect.objectContaining({ query: 'San' }),
          expect.objectContaining({ enabled: true }),
        );
      },
    });
  });
});
