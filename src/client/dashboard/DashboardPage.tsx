import { useAuth } from '@clerk/react';
import CandidateHeader from '#/client/CandidateHeader';
import DashboardScreen from '#/client/dashboard/components/DashboardScreen';
import { useDashboardSummaryRest } from '#/client/dashboard/hooks/useDashboardSummaryRest';

export function DashboardPage() {
  const { userId } = useAuth();
  const { summary, isRefreshing, refresh } = useDashboardSummaryRest(
    userId ?? 'anonymous',
  );

  return (
    <DashboardScreen
      summary={summary}
      isRefreshing={isRefreshing}
      refresh={refresh}
      header={(sessionLabel) => (
        <CandidateHeader
          sessionLabel={sessionLabel}
          buildLabel="v1.0 BETA"
          showMeta
        />
      )}
    />
  );
}
