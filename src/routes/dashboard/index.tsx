import { createFileRoute } from '@tanstack/react-router';
import Header from '#/components/layout/Header';
import DashboardScreen from '#/features/dashboard/components/DashboardScreen';
import { useDashboardSummary } from '#/features/dashboard/hooks/useDashboardSummary';

export const Route = createFileRoute('/dashboard/')({
  component: DashboardRoute,
});

function DashboardRoute() {
  const { summary, isRefreshing, refresh } = useDashboardSummary();
  return (
    <DashboardScreen
      summary={summary}
      isRefreshing={isRefreshing}
      refresh={refresh}
      header={(sessionLabel) => (
        <Header sessionLabel={sessionLabel} buildLabel="v1.0 BETA" showMeta />
      )}
    />
  );
}
