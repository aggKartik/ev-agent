import { usePlanFlowStore } from '#/client/features/plan/store';
import type { PlanStreamEvent } from '#/shared/plan/contracts';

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
