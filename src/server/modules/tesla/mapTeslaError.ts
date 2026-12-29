import { type TRPC_ERROR_CODE_KEY, TRPCError } from '@trpc/server';
import { ApiError } from '#/server/platform/http/problem';
import { type TeslaAccessCode, TeslaAccessError } from './accessError';

const HTTP_STATUS: Record<TeslaAccessCode, number> = {
  bad_request: 400,
  precondition_failed: 412,
  precondition_required: 428,
  bad_gateway: 502,
};

const TRPC_CODE: Record<TeslaAccessCode, TRPC_ERROR_CODE_KEY> = {
  bad_request: 'BAD_REQUEST',
  precondition_failed: 'PRECONDITION_FAILED',
  precondition_required: 'PRECONDITION_REQUIRED',
  bad_gateway: 'BAD_GATEWAY',
};

export function teslaAccessToApiError(error: TeslaAccessError): ApiError {
  return new ApiError(
    HTTP_STATUS[error.code],
    error.code.toUpperCase(),
    error.message,
  );
}

function teslaAccessToTrpcError(error: TeslaAccessError): TRPCError {
  return new TRPCError({
    code: TRPC_CODE[error.code],
    message: error.message,
    cause: error,
  });
}

export function rethrowTeslaErrorAsTrpc(error: unknown): never {
  if (error instanceof TeslaAccessError) {
    throw teslaAccessToTrpcError(error);
  }
  throw error;
}
