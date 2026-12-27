import { useEffect } from 'react';
import { usePlanFlowStore, useStreamingRunId } from '#/features/plan/store';
import { trpcClient } from '#/lib/trpc';
import type { PlanStreamEvent } from '#/shared/plan/contracts';

// Give the server's 90-second deadline time to reach the browser.
const STREAM_TIMEOUT_MS = 105_000;
const INTERRUPTED_MESSAGE =
  'The planning connection was interrupted. Try again.';

export function dispatchStreamEvent(event: PlanStreamEvent) {
  const store = usePlanFlowStore.getState();
  switch (event.type) {
    case 'phase':
      store.setPhase({ label: event.label, detail: event.detail });
      return;
    case 'progress':
      store.setProgress(event.percent);
      return;
    case 'narration':
      store.appendNarration(event.message);
      return;
    case 'toolProgress':
      store.appendToolProgress({
        tool: event.tool,
        status: event.status,
        message: event.message,
      });
      return;
    case 'stop':
      store.appendStop(event.stop);
      return;
    case 'result':
      store.applyResult(event.result);
      return;
    case 'error':
      store.failPlanning(event.message);
      return;
    default: {
      const _exhaustive: never = event;
      void _exhaustive;
    }
  }
}

function subscribeToPlan(runId: string) {
  let disposed = false;
  let subscription:
    | ReturnType<typeof trpcClient.plan.stream.subscribe>
    | undefined;

  const isCurrent = () => {
    const { status, activeRun } = usePlanFlowStore.getState();
    return !disposed && status === 'planning' && activeRun?.runId === runId;
  };
  const interrupted = () => {
    if (isCurrent())
      usePlanFlowStore.getState().failPlanning(INTERRUPTED_MESSAGE);
  };
  const deadline = setTimeout(interrupted, STREAM_TIMEOUT_MS);

  // React can replay the mounting effect before opening the SSE connection.
  queueMicrotask(() => {
    if (!isCurrent()) return;
    subscription = trpcClient.plan.stream.subscribe(
      { runId },
      {
        onData(envelope) {
          if (isCurrent()) dispatchStreamEvent(envelope.data);
        },
        onError: interrupted,
        onComplete: interrupted,
        onConnectionStateChange(state) {
          if (state.state === 'connecting' && state.error) interrupted();
        },
      },
    );
  });

  return () => {
    disposed = true;
    clearTimeout(deadline);
    subscription?.unsubscribe();
  };
}

export function usePlanStreamSubscription() {
  const runId = useStreamingRunId();
  useEffect(() => {
    if (runId) return subscribeToPlan(runId);
  }, [runId]);
}
