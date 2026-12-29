import { useAuth } from '@clerk/react';
import DashboardScreen from '#/features/dashboard/components/DashboardScreen';
import { useDashboardSummaryRest } from '#/features/dashboard/hooks/useDashboardSummaryRest';
import CandidateHeader from '../CandidateHeader';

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
