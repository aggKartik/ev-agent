import { ApiError } from '#/server/common/errors/problem';
import type { TeslaAccessCode, TeslaAccessError } from '../tesla-access.error';

const HTTP_STATUS: Record<TeslaAccessCode, number> = {
  bad_request: 400,
  precondition_failed: 412,
  precondition_required: 428,
  bad_gateway: 502,
};

export function teslaAccessToApiError(error: TeslaAccessError): ApiError {
  return new ApiError(
    HTTP_STATUS[error.code],
    error.code.toUpperCase(),
    error.message,
  );
}
