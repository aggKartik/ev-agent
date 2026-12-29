const TESLA_ACCESS_CODES = [
  'bad_request',
  'precondition_failed',
  'precondition_required',
  'bad_gateway',
] as const;

export type TeslaAccessCode = (typeof TESLA_ACCESS_CODES)[number];

/**
 * Protocol-agnostic Tesla/Fleet failure. tRPC and REST adapters map this at
 * their own boundaries so helpers stay free of {@link import('@trpc/server').TRPCError}.
 */
export class TeslaAccessError extends Error {
  readonly code: TeslaAccessCode;

  constructor(
    code: TeslaAccessCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'TeslaAccessError';
    this.code = code;
  }
}
