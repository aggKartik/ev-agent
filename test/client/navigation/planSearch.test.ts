import { describe, expect, it } from 'vitest';
import { parsePlanSearch } from '#/client/navigation/planSearch';

describe('parsePlanSearch', () => {
  it('keeps the dashboard marker used when dashboard opens plan', () => {
    expect(parsePlanSearch({ from: '/dashboard' })).toEqual({
      from: '/dashboard',
    });
  });

  it('ignores non-dashboard origins', () => {
    expect(parsePlanSearch({ from: '/onboarding' })).toEqual({
      from: undefined,
    });
    expect(parsePlanSearch({ from: 'https://example.test/dashboard' })).toEqual(
      {
        from: undefined,
      },
    );
  });
});
