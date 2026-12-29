/** @vitest-environment jsdom */
import { createElement, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserApiProvider } from '#/client/features/api/browserApi';
import { PlanAddressField } from '#/client/features/plan/components/PlanAddressField';
import { assertListboxSurvivesDebouncedEdit } from '#test/support/planAddressFieldHarness';
import {
  suggestionsForQuery,
  useAddressFieldTestTimers,
} from '#test/support/planAddressFieldSetup';

const restMock = vi.hoisted(() => ({
  useSuggest: vi.fn(),
  retrieveAndSelect: vi.fn(),
}));

vi.mock('#/client/features/plan/hooks/useAddressTransportRest', () => ({
  useAddressSuggestionsRest: restMock.useSuggest,
  useRetrieveAddressRest: () => ({
    retrieveAndSelect: restMock.retrieveAndSelect,
    sessionTokenRef: { current: 'session' },
  }),
}));

function FieldHarness() {
  const [value, setValue] = useState('Sa');
  return createElement(
    BrowserApiProvider,
    { value: { mode: 'rest', userId: 'user_a' } },
    createElement(PlanAddressField, {
      label: 'Start',
      value,
      kind: 'start',
      onChange: setValue,
      onSelect: vi.fn(),
    }),
  );
}

describe('PlanAddressField', () => {
  useAddressFieldTestTimers();

  beforeEach(() => {
    restMock.retrieveAndSelect.mockResolvedValue(undefined);
    restMock.useSuggest.mockImplementation(({ debouncedQuery }) =>
      suggestionsForQuery(debouncedQuery),
    );
  });

  it('keeps the listbox mounted while a multi-character edit enters a debounced fetch transition', () => {
    assertListboxSurvivesDebouncedEdit({
      tree: createElement(FieldHarness),
      expectSanQuery: () => {
        expect(restMock.useSuggest).toHaveBeenCalledWith(
          expect.objectContaining({ debouncedQuery: 'San', enabled: true }),
        );
      },
    });
  });
});
