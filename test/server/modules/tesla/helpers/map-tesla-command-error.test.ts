import { describe, expect, it } from 'vitest';
import { OAuthError } from '#/server/modules/oauth/errors';
import { mapTeslaCommandError } from '#/server/modules/tesla/helpers/map-tesla-command-error';
import type { TeslaAccessError } from '#/server/modules/tesla/tesla-access.error';

describe('mapTeslaCommandError', () => {
  it('maps known command precondition codes to precondition_failed', () => {
    for (const code of [
      'missing_command_proxy',
      'missing_key',
      'virtual_key_missing',
      'virtual_key_not_installed',
      'vehicle_cmds_scope_missing',
      'insufficient_scope',
      'unauthorized',
      'forbidden',
      'http_401',
      'http_403',
    ]) {
      const err = mapTeslaCommandError(new OAuthError(code, code));
      expect(err).toMatchObject({
        code: 'precondition_failed',
        message: code,
      } satisfies Partial<TeslaAccessError>);
    }
  });

  it('maps partner registration preconditions separately', () => {
    expect(
      mapTeslaCommandError(new OAuthError('http_412', 'Fleet API 412.')),
    ).toMatchObject({
      code: 'precondition_required',
      message: expect.stringContaining('Tesla Fleet partner is not registered'),
    } satisfies Partial<TeslaAccessError>);
  });

  it('does not classify unrelated substring matches as preconditions', () => {
    expect(
      mapTeslaCommandError(
        new OAuthError('keynote_failure', 'Unexpected command failure.'),
      ),
    ).toMatchObject({
      code: 'bad_gateway',
      message: 'Unexpected command failure.',
    } satisfies Partial<TeslaAccessError>);
  });
});
