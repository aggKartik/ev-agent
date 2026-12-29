import type { ReactNode } from 'react';
import { Box } from 'styled-system/jsx';
import AppShell from '#/client/components/layout/AppShell';
import { planSessionLabel } from '#/client/features/plan/helpers/planSessionLabel';
import { useStatus } from '#/client/features/plan/store';
import { css, cx } from '#/styled-system/css';

const stageClass = css({
  maxWidth: 'none',
  alignItems: 'stretch',
  gap: '0',
  px: '0',
});

const itineraryStageClass = css({
  maxWidth: 'none',
  height: 'full',
});

export default function PlanPageShell({
  header,
  itinerary,
  ready,
}: {
  header: (sessionLabel: string) => ReactNode;
  itinerary: ReactNode;
  ready: ReactNode | null;
}) {
  const status = useStatus();
  return (
    <AppShell
      header={header(planSessionLabel(status))}
      background="horizon-only"
      stageTopAlign
    >
      <Box
        className={cx(
          stageClass,
          status === 'ready' ? itineraryStageClass : undefined,
        )}
      >
        {status === 'ready' ? (
          itinerary
        ) : ready ? (
          ready
        ) : (
          <Box
            display="grid"
            placeItems="center"
            minHeight="60vh"
            color="cream.600"
            textStyle="caption"
          >
            Loading your vehicle profile…
          </Box>
        )}
      </Box>
    </AppShell>
  );
}
