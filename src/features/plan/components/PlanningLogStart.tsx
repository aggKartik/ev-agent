import { usePlanCancel } from '#/features/plan/hooks/usePlanCancel';
import type { PlanRequest } from '#/shared/plan/contracts';
import { PlanningLogView } from './PlanningLog';

export default function PlanningLogStart({
  request,
}: {
  request: PlanRequest;
}) {
  const cancelState = usePlanCancel();
  return <PlanningLogView request={request} {...cancelState} />;
}
