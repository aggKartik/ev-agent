import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import AppShell, { StageInner } from '#/client/components/layout/AppShell';
import DashboardStage from '#/client/features/dashboard/components/DashboardStage';
import type { DashboardSummary } from '#/client/features/dashboard/types/contracts';
import { emptyOnboardingSearch } from '#/client/features/onboarding/helpers/search';
import { dashboardPlanSearch } from '#/client/features/plan/helpers/navigation';
import { dashboard } from '#/styled-system/recipes/dashboard';

export default function DashboardScreen({
  summary,
  isRefreshing,
  refresh,
  header,
}: {
  summary: DashboardSummary;
  isRefreshing: boolean;
  refresh: () => Promise<void>;
  header: (sessionLabel: string) => ReactNode;
}) {
  const navigate = useNavigate();
  const slots = dashboard();
  const sessionLabel =
    summary.tesla.status === 'linked' || summary.tesla.status === 'offline'
      ? 'DASHBOARD · LIVE'
      : 'DASHBOARD · READY';

  return (
    <AppShell header={header(sessionLabel)} background="full" stageTopAlign>
      <StageInner className={slots.stage}>
        <DashboardStage
          summary={summary}
          isRefreshing={isRefreshing}
          onPlan={() => {
            void navigate({ to: '/plan', search: dashboardPlanSearch });
          }}
          onConnectTesla={() => {
            if (typeof window !== 'undefined') {
              window.location.assign('/api/oauth/tesla/connect');
            }
          }}
          onRefresh={() => {
            void refresh();
          }}
          onRerunSetup={() => {
            void navigate({
              to: '/onboarding',
              search: { ...emptyOnboardingSearch, force: true },
            });
          }}
        />
      </StageInner>
    </AppShell>
  );
}
