import type { ReactNode } from 'react';
import { Box, Grid, Stack } from 'styled-system/jsx';
import { formatPlanMinutes } from '#/client/features/plan/helpers/helpers';
import type { PlanResult } from '#/shared/plan/contracts';
import { css, cx } from '#/styled-system/css';
import { panel } from '#/styled-system/recipes/panel';
import StopTimeline from './StopTimeline';

type ItineraryDrawerProps = {
  result: PlanResult;
  selectedStopId?: string | null;
  onSelectStop: (id: string) => void;
  footer?: ReactNode;
};

const rootClass = css({
  '@media (min-width: 1024px)': {
    mt: '76px',
    height: 'calc(100% - 76px)',
    maxHeight: 'calc(100% - 76px)',
  },
});

const drawerHandleClass = css({
  px: '4',
  py: '3.5',
  borderBottomWidth: 'hair',
  borderBottomColor: 'alpha.cream-12',
  flexShrink: 0,
  fontFamily: 'mono',
  fontSize: 'xs',
  letterSpacing: 'widest',
  textTransform: 'uppercase',
  color: 'peach.400',
});

const statsClass = css({
  p: '0',
  borderBottomWidth: 'hair',
  borderBottomColor: 'alpha.cream-12',
  flexShrink: 0,
});

const statCardClass = css({
  minWidth: 0,
  borderRightWidth: 'hair',
  borderRightColor: 'alpha.cream-12',
  background: 'transparent',
  px: '2.5',
  py: '3.5',
  textAlign: 'center',
  _last: {
    borderRightWidth: '0',
  },
});

const statLabelClass = css({
  fontFamily: 'mono',
  fontWeight: 'medium',
  fontSize: 'micro',
  lineHeight: 'close',
  color: 'cream.600',
  letterSpacing: '0.24em',
  textTransform: 'uppercase',
  marginTop: '0.5',
});

const statValueClass = css({
  fontFamily: 'display',
  fontSize: 'xl',
  fontWeight: '700',
  color: 'cream.100',
  letterSpacing: '-0.02em',
  lineHeight: '1',
});

const timelineWrapClass = css({
  flex: '1 1 auto',
  minHeight: 0,
  overflowY: 'auto',
  py: '2.5',
});

function formatTotalDuration(minutes: number): string {
  if (minutes < 60) return formatPlanMinutes(minutes);
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (remainder === 0) return `${hours}h`;
  return `${hours}h ${remainder}m`;
}

export default function ItineraryDrawer({
  result,
  selectedStopId,
  onSelectStop,
  footer,
}: ItineraryDrawerProps) {
  const { totals } = result;
  const totalDuration = totals.driveMinutes + totals.dwellMinutes;
  const totalHours = formatTotalDuration(totalDuration);

  return (
    <Box className={cx(panel({ variant: 'drawer' }), rootClass)}>
      <Box className={drawerHandleClass}>ITINERARY</Box>

      <Grid
        className={statsClass}
        gridTemplateColumns="repeat(4, minmax(0, 1fr))"
        gap="0"
      >
        <Stat label="Total" value={totalHours} />
        <Stat label="Miles" value={`${totals.miles}`} />
        <Stat label="Charges" value={`${totals.chargeStops}`} />
        <Stat label="Stops" value={`${totals.activityStops}`} />
      </Grid>

      <Box className={timelineWrapClass}>
        <StopTimeline
          stops={result.stops}
          selectedStopId={selectedStopId}
          onSelectStop={onSelectStop}
        />
      </Box>

      {footer}
    </Box>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Stack className={statCardClass}>
      <Box className={statValueClass}>{value}</Box>
      <Box className={statLabelClass}>{label}</Box>
    </Stack>
  );
}
