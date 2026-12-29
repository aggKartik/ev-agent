import { Body, Controller, HttpCode, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { z } from 'zod';
import { ApiError } from '#/server/common/errors/problem';
import { ZodPipe } from '#/server/common/pipes/validation';
import { addressLookupSchema } from '#/shared/http/contracts';
import { addressSuggestSchema } from '#/shared/plan/contracts';
import { LookUpAddressQuery } from './queries/look-up-address.query';
import { SuggestAddressesQuery } from './queries/suggest-addresses.query';

const ADDRESS_TIMEOUT_CODES = new Set(['AbortError', 'TimeoutError']);

async function requestAddress<T>(
  response: Response,
  load: (signal: AbortSignal) => Promise<T>,
) {
  // A parsed POST body has already finished reading when the client cancels.
  const controller = new AbortController();
  const abort = () => controller.abort();
  response.once('close', abort);
  if (response.destroyed) abort();
  try {
    return await load(controller.signal);
  } catch (error) {
    if (error instanceof Error && ADDRESS_TIMEOUT_CODES.has(error.name)) {
      throw new ApiError(504, 'GATEWAY_TIMEOUT', 'Address search timed out.');
    }
    throw new ApiError(
      502,
      'BAD_GATEWAY',
      'Address search is temporarily unavailable.',
    );
  } finally {
    response.off('close', abort);
  }
}

@Controller('api')
export class AddressesController {
  constructor(
    private readonly suggestAddresses: SuggestAddressesQuery,
    private readonly lookUpAddress: LookUpAddressQuery,
  ) {}

  @Post('address-suggestions')
  @HttpCode(200)
  suggest(
    @Body(new ZodPipe(addressSuggestSchema.strict())) input: z.infer<
      typeof addressSuggestSchema
    >,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (input.query.trim().length < 2) return [];
    return requestAddress(response, (signal) =>
      this.suggestAddresses.execute({ ...input, signal }),
    );
  }

  @Post('address-lookups')
  @HttpCode(200)
  async lookup(
    @Body(new ZodPipe(addressLookupSchema)) input: z.infer<
      typeof addressLookupSchema
    >,
    @Res() response: Response,
  ) {
    const address = await requestAddress(response, (signal) =>
      this.lookUpAddress.execute({ ...input, signal }),
    );
    // Nest otherwise sends an empty response when there is no match.
    response.json(address);
  }
}
