const DOMAIN_ERROR_CODES = [
  'BAD_REQUEST',
  'CONFLICT',
  'TOO_MANY_REQUESTS',
  'TIMEOUT',
  'SERVICE_UNAVAILABLE',
  'PRECONDITION_FAILED',
  'PRECONDITION_REQUIRED',
  'BAD_GATEWAY',
  'INTERNAL_SERVER_ERROR',
] as const;

export type DomainErrorCode = (typeof DOMAIN_ERROR_CODES)[number];

export class DomainError extends Error {
  readonly code: DomainErrorCode;

  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
  }
}

const HTTP_STATUS: Partial<Record<DomainErrorCode, number>> = {
  CONFLICT: 409,
  TOO_MANY_REQUESTS: 429,
  BAD_REQUEST: 400,
  TIMEOUT: 504,
  SERVICE_UNAVAILABLE: 503,
};

export function domainErrorStatus(code: DomainErrorCode) {
  return HTTP_STATUS[code] ?? 500;
}
