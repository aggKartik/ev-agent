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
import type { Response } from 'express';
import { env } from '#/server/common/config/env';
import {
  DomainError,
  domainErrorStatus,
} from '#/server/common/errors/domainError';
import { ApiError } from '#/server/common/errors/problem';
import { CurrentDriver, type Driver } from '#/server/common/http/driver';
import { logPlan } from '#/server/common/logging/planLog';
import { ZodPipe } from '#/server/common/pipes/validation';
import { cancelRunSchema } from '#/shared/http/contracts';
import { type PlanRequest, planRequestSchema } from '#/shared/plan/contracts';
import { CancelPlanRunCommand } from './commands/cancel-plan-run.command';
import { ClaimPlanRunCommand } from './commands/claim-plan-run.command';
import { CreatePlanRunCommand } from './commands/create-plan-run.command';
import { ExpireStalePlanRunsCommand } from './commands/expire-stale-plan-runs.command';
import { FinishPlanRunCommand } from './commands/finish-plan-run.command';
import {
  abortWhenClientLeaves,
  clientAlreadyGone,
  endOpenResponse,
} from './helpers/abort-when-client-leaves';
import {
  isCancelablePlanRunStatus,
  planRunRepresentation,
} from './helpers/plan-run-representation';
import { writeNdjson } from './helpers/write-ndjson';
import { PlanRunExecutor } from './plan-run-executor.service';
import { GetPlanRunStatusQuery } from './queries/get-plan-run-status.query';
import type { PlanRunIdentity, PlanRunStatus } from './types/plan-run';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const INTERRUPTED_MESSAGE =
  'Trip planning was interrupted. Start a new plan to retry.';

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

function plannerFailure(error: unknown, stage: string, runId?: string): never {
  logPlan(stage, 'failed', {
    runId,
    error,
    reason: error instanceof DomainError ? error.code : 'database',
  });
  if (error instanceof ApiError) throw error;
  if (error instanceof DomainError) {
    const status = domainErrorStatus(error.code);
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

function cancelConflict(runId: string): never {
  conflict(runId, 'This trip plan can no longer be canceled.');
}

@Controller('api/plan-runs')
export class PlanRunsController {
  constructor(
    private readonly createPlanRun: CreatePlanRunCommand,
    private readonly claimPlanRun: ClaimPlanRunCommand,
    private readonly cancelPlanRun: CancelPlanRunCommand,
    private readonly finishPlanRun: FinishPlanRunCommand,
    private readonly expireStalePlanRuns: ExpireStalePlanRunsCommand,
    private readonly getPlanRunStatus: GetPlanRunStatusQuery,
    private readonly planRunExecutor: PlanRunExecutor,
  ) {}

  @Post()
  @HttpCode(201)
  async reserve(
    @CurrentDriver() driver: Driver,
    @Body(new ZodPipe(planRequestSchema)) request: PlanRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    requirePlannerEnabled();
    try {
      const reservation = await this.createPlanRun.execute({
        userId: driver.userId,
        request,
        dailyLimit: env.PLANNER_DAILY_START_LIMIT,
      });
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
    const status = await this.ownedStatus({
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
      payload = await this.claimPendingPayload(identity);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      plannerFailure(error, 'claim', runId);
    }
    await this.streamClaimedRun(identity, payload, response);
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
      const current = await this.requireCancelableRun(identity);
      if (current === 'canceled') {
        return planRunRepresentation(runId, 'canceled');
      }
      return await this.finishCancel(
        identity,
        await this.cancelPlanRun.execute(identity),
        response,
      );
    } catch (error) {
      if (error instanceof ApiError) throw error;
      plannerFailure(error, 'cancel', runId);
    }
  }

  private async ownedStatus(identity: PlanRunIdentity) {
    await this.expireStalePlanRuns.execute();
    return this.getPlanRunStatus.execute(identity);
  }

  private async claimPendingPayload(
    identity: PlanRunIdentity,
  ): Promise<PlanRequest> {
    const status = await this.ownedStatus(identity);
    if (!status) missingRun();
    if (status !== 'pending') {
      conflict(
        identity.runId,
        'This trip plan is no longer available to start.',
      );
    }
    const payload = await this.claimPlanRun.execute(identity);
    if (payload) return payload;
    const current = await this.ownedStatus(identity);
    if (!current) missingRun();
    conflict(identity.runId, 'This trip plan is no longer available to start.');
  }

  private async streamClaimedRun(
    identity: PlanRunIdentity,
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
      await this.writeClaimedEvents(identity, payload, response, closing);
    } catch (error) {
      await this.reportStreamFailure(identity, response, closing, error);
    } finally {
      closing.dispose();
      endOpenResponse(response);
    }
  }

  private async writeClaimedEvents(
    identity: PlanRunIdentity,
    payload: PlanRequest,
    response: Response,
    closing: { signal: AbortSignal },
  ) {
    for await (const event of this.planRunExecutor.claimedEvents({
      ...identity,
      request: payload,
      requestSignal: closing.signal,
    })) {
      if (closing.signal.aborted) break;
      await writeNdjson(response, event, closing.signal);
      if (closing.signal.aborted) break;
    }
  }

  private async reportStreamFailure(
    identity: PlanRunIdentity,
    response: Response,
    closing: { signal: AbortSignal },
    error: unknown,
  ) {
    logPlan('execution', 'failed', { runId: identity.runId, error });
    if (clientAlreadyGone(response, closing.signal)) return;
    await this.finishPlanRun
      .execute({ ...identity, outcome: 'failed' })
      .catch(() => {});
    await writeNdjson(
      response,
      {
        type: 'error',
        message: INTERRUPTED_MESSAGE,
      },
      closing.signal,
    ).catch(() => {});
  }

  private async requireCancelableRun(identity: PlanRunIdentity) {
    const current = await this.ownedStatus(identity);
    if (!current) missingRun();
    if (current === 'canceled') return 'canceled' as const;
    if (!isCancelablePlanRunStatus(current)) cancelConflict(identity.runId);
    return current;
  }

  private async finishCancel(
    identity: PlanRunIdentity,
    confirmed: PlanRunStatus | undefined,
    response: Response,
  ) {
    if (!confirmed) {
      const latest = await this.ownedStatus(identity);
      if (!latest) missingRun();
      if (latest === 'canceled') {
        return planRunRepresentation(identity.runId, 'canceled');
      }
      cancelConflict(identity.runId);
    }
    if (confirmed === 'canceled') {
      return planRunRepresentation(identity.runId, 'canceled');
    }
    return this.representationAfterCancelWait(identity, confirmed, response);
  }

  private async representationAfterCancelWait(
    identity: PlanRunIdentity,
    confirmed: PlanRunStatus | undefined,
    response: Response,
  ) {
    logPlan('cancel', confirmed === 'canceled' ? 'completed' : 'pending', {
      runId: identity.runId,
    });
    if (confirmed === 'canceled' || confirmed === undefined) {
      const latest = confirmed ?? (await this.ownedStatus(identity));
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
}
