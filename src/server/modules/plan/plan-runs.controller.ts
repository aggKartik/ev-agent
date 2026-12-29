import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import { TRPCError } from '@trpc/server';
import type { Response } from 'express';
import { env } from '#/lib/env';
import { CurrentDriver, type Driver } from '#/server/platform/http/driver';
import { ApiError } from '#/server/platform/http/problem';
import { ZodPipe } from '#/server/platform/http/validation';
import { logPlan } from '#/server/platform/planLog';
import { cancelRunSchema, type PlanRun } from '#/shared/http/contracts';
import { type PlanRequest, planRequestSchema } from '#/shared/plan/contracts';
import { claimedPlanRunEvents } from './planRunStream';
import { waitForPlanCancellation } from './runCancellation';
import {
  claimPlanRun,
  finishPlanRun,
  getOwnedPlanRunStatus,
  requestPlanCancellation,
  reservePlanRun,
} from './runStore';
import { writeNdjson } from './writeNdjson';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const INTERRUPTED_MESSAGE =
  'Trip planning was interrupted. Start a new plan to retry.';
const CANCELABLE = new Set(['pending', 'running', 'canceling']);

function requirePlannerEnabled() {
  if (!env.PLANNER_ENABLED) {
    throw new ApiError(
      503,
      'SERVICE_UNAVAILABLE',
      'Trip planning is temporarily unavailable.',
    );
  }
}

function requireRunId(runId: string) {
  if (!UUID.test(runId)) {
    throw new ApiError(404, 'NOT_FOUND', 'Trip plan was not found.');
  }
  return runId;
}

function planRunHref(runId: string) {
  return `/api/plan-runs/${runId}`;
}

export function planRunRepresentation(
  runId: string,
  status: NonNullable<PlanRun['status']>,
): PlanRun {
  const href = planRunHref(runId);
  const links: PlanRun['links'] = {
    self: { href, method: 'GET' },
  };
  if (status === 'pending') {
    links.execution = { href: `${href}/execution`, method: 'POST' };
  }
  if (CANCELABLE.has(status)) {
    links.cancellation = { href, method: 'PATCH' };
  }
  return { runId, status, links };
}

const TRPC_STATUS: Partial<Record<TRPCError['code'], number>> = {
  CONFLICT: 409,
  TOO_MANY_REQUESTS: 429,
  BAD_REQUEST: 400,
  TIMEOUT: 504,
  SERVICE_UNAVAILABLE: 503,
};

function trpcStatus(code: TRPCError['code']) {
  return TRPC_STATUS[code] ?? 500;
}

function plannerFailure(error: unknown, stage: string, runId?: string): never {
  logPlan(stage, 'failed', {
    runId,
    error,
    reason: error instanceof TRPCError ? error.code : 'database',
  });
  if (error instanceof ApiError) throw error;
  if (error instanceof TRPCError) {
    const status = trpcStatus(error.code);
    throw new ApiError(status, error.code, error.message, runId);
  }
  throw new ApiError(
    500,
    'INTERNAL_SERVER_ERROR',
    'Trip planning is temporarily unavailable. Try again.',
    runId,
  );
}

function missingRun(): never {
  throw new ApiError(404, 'NOT_FOUND', 'Trip plan was not found.');
}

function conflict(runId: string, detail: string): never {
  throw new ApiError(409, 'CONFLICT', detail, runId);
}

async function claimPendingPayload(
  driver: Driver,
  identity: { userId: number; runId: string },
): Promise<PlanRequest> {
  const status = await getOwnedPlanRunStatus(driver.db, identity);
  if (!status) missingRun();
  if (status !== 'pending') {
    conflict(identity.runId, 'This trip plan is no longer available to start.');
  }
  const payload = await claimPlanRun(driver.db, identity);
  if (payload) return payload;
  const current = await getOwnedPlanRunStatus(driver.db, identity);
  if (!current) missingRun();
  conflict(identity.runId, 'This trip plan is no longer available to start.');
}

async function streamClaimedRun(
  driver: Driver,
  identity: { userId: number; runId: string },
  payload: PlanRequest,
  response: Response,
) {
  response.status(200);
  response.set({
    'Content-Type': 'application/x-ndjson',
    'Cache-Control': 'private, no-store',
    'X-Accel-Buffering': 'no',
  });
  response.flushHeaders();

  const closing = abortWhenClientLeaves(response);
  try {
    await writeClaimedEvents(driver, identity, payload, response, closing);
  } catch (error) {
    await reportStreamFailure(driver, identity, response, closing, error);
  } finally {
    closing.dispose();
    endOpenResponse(response);
  }
}

async function writeClaimedEvents(
  driver: Driver,
  identity: { userId: number; runId: string },
  payload: PlanRequest,
  response: Response,
  closing: { signal: AbortSignal },
) {
  for await (const event of claimedPlanRunEvents(
    driver.db,
    identity,
    payload,
    closing.signal,
  )) {
    if (closing.signal.aborted) break;
    await writeNdjson(response, event, closing.signal);
    if (closing.signal.aborted) break;
  }
}

async function reportStreamFailure(
  driver: Driver,
  identity: { userId: number; runId: string },
  response: Response,
  closing: { signal: AbortSignal },
  error: unknown,
) {
  logPlan('execution', 'failed', { runId: identity.runId, error });
  if (clientAlreadyGone(response, closing.signal)) return;
  await finishPlanRun(driver.db, identity, 'failed').catch(() => {});
  await writeNdjson(
    response,
    {
      type: 'error',
      message: INTERRUPTED_MESSAGE,
    },
    closing.signal,
  ).catch(() => {});
}

function clientAlreadyGone(response: Response, signal: AbortSignal) {
  return signal.aborted || response.destroyed || response.writableEnded;
}

function endOpenResponse(response: Response) {
  if (response.writableEnded || response.destroyed) return;
  response.end();
}

function cancelConflict(runId: string): never {
  conflict(runId, 'This trip plan can no longer be canceled.');
}

async function requireCancelableRun(
  driver: Driver,
  identity: { userId: number; runId: string },
) {
  const current = await getOwnedPlanRunStatus(driver.db, identity);
  if (!current) missingRun();
  if (current === 'canceled') return 'canceled' as const;
  if (!CANCELABLE.has(current)) cancelConflict(identity.runId);
  return current;
}

async function requestCancelOrCurrent(
  driver: Driver,
  identity: { userId: number; runId: string },
): Promise<PlanRun['status']> {
  const requested = await requestPlanCancellation(driver.db, identity);
  if (requested) return requested;
  const latest = await getOwnedPlanRunStatus(driver.db, identity);
  if (!latest) missingRun();
  if (latest === 'canceled') return 'canceled';
  cancelConflict(identity.runId);
}

async function representationAfterCancelWait(
  driver: Driver,
  identity: { userId: number; runId: string },
  confirmed: PlanRun['status'] | undefined,
  response: Response,
) {
  logPlan('cancel', confirmed === 'canceled' ? 'completed' : 'pending', {
    runId: identity.runId,
  });
  if (confirmed === 'canceled' || confirmed === undefined) {
    const latest =
      confirmed ?? (await getOwnedPlanRunStatus(driver.db, identity));
    if (latest === 'canceled') {
      return planRunRepresentation(identity.runId, 'canceled');
    }
  }
  if (confirmed === 'canceling') {
    response.status(202);
    return planRunRepresentation(identity.runId, 'canceling');
  }
  cancelConflict(identity.runId);
}

function abortWhenClientLeaves(response: Response) {
  const closing = new AbortController();
  const onClose = () => {
    // `close` also fires after a completed response. Only a premature drop
    // should stop upstream work.
    if (!response.writableEnded) closing.abort();
  };
  response.on('close', onClose);
  if (response.destroyed && !response.writableEnded) closing.abort();
  return {
    signal: closing.signal,
    dispose: () => response.off('close', onClose),
  };
}

@Controller('api/plan-runs')
export class PlanRunsController {
  @Post()
  @HttpCode(201)
  async reserve(
    @CurrentDriver() driver: Driver,
    @Body(new ZodPipe(planRequestSchema)) request: PlanRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    requirePlannerEnabled();
    try {
      const reservation = await reservePlanRun(
        driver.db,
        driver.userId,
        request,
        env.PLANNER_DAILY_START_LIMIT,
      );
      logPlan('reserve', 'completed', { runId: reservation.runId });
      response.set('Location', planRunHref(reservation.runId));
      return planRunRepresentation(reservation.runId, 'pending');
    } catch (error) {
      if (error instanceof ApiError) throw error;
      plannerFailure(error, 'reserve');
    }
  }

  @Get(':runId')
  async status(
    @CurrentDriver() driver: Driver,
    @Param('runId') runIdParam: string,
  ) {
    const runId = requireRunId(runIdParam);
    const status = await getOwnedPlanRunStatus(driver.db, {
      userId: driver.userId,
      runId,
    });
    if (!status) {
      throw new ApiError(404, 'NOT_FOUND', 'Trip plan was not found.');
    }
    return planRunRepresentation(runId, status);
  }

  @Post(':runId/execution')
  async execute(
    @CurrentDriver() driver: Driver,
    @Param('runId') runIdParam: string,
    @Res() response: Response,
  ) {
    requirePlannerEnabled();
    const runId = requireRunId(runIdParam);
    const identity = { userId: driver.userId, runId };
    let payload: PlanRequest;
    try {
      payload = await claimPendingPayload(driver, identity);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      plannerFailure(error, 'claim', runId);
    }
    await streamClaimedRun(driver, identity, payload, response);
  }

  @Patch(':runId')
  async cancel(
    @CurrentDriver() driver: Driver,
    @Param('runId') runIdParam: string,
    @Body(new ZodPipe(cancelRunSchema)) body: { status: 'canceled' },
    @Res({ passthrough: true }) response: Response,
  ) {
    const runId = requireRunId(runIdParam);
    const identity = { userId: driver.userId, runId };
    if (body.status !== 'canceled') {
      throw new ApiError(422, 'UNPROCESSABLE_ENTITY', 'Invalid request data.');
    }
    try {
      const current = await requireCancelableRun(driver, identity);
      if (current === 'canceled') {
        return planRunRepresentation(runId, 'canceled');
      }
      const requested = await requestCancelOrCurrent(driver, identity);
      if (requested === 'canceled') {
        return planRunRepresentation(runId, 'canceled');
      }
      const confirmed = await waitForPlanCancellation(
        driver.db,
        identity,
        undefined,
        requested,
      );
      return representationAfterCancelWait(
        driver,
        identity,
        confirmed,
        response,
      );
    } catch (error) {
      if (error instanceof ApiError) throw error;
      plannerFailure(error, 'cancel', runId);
    }
  }
}
