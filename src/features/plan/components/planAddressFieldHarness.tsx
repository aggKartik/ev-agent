import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { expect, vi } from 'vitest';

export function assertListboxSurvivesDebouncedEdit(args: {
  tree: ReactElement;
  expectSanQuery: () => void;
}) {
  render(args.tree);

  const input = screen.getByRole('combobox', { name: '' });
  fireEvent.focus(input);

  expect(screen.getByRole('listbox')).toBeTruthy();
  expect(screen.getByRole('option', { name: /San Antonio/i })).toBeTruthy();

  fireEvent.change(input, { target: { value: 'San' } });

  expect(screen.getByRole('listbox')).toBeTruthy();
  expect(screen.getByRole('option', { name: /San Antonio/i })).toBeTruthy();

  act(() => {
    vi.advanceTimersByTime(150);
  });

  args.expectSanQuery();
  expect(screen.getByRole('listbox')).toBeTruthy();
  expect(screen.getByRole('option', { name: /San Antonio/i })).toBeTruthy();
}
