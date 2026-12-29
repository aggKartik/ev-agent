import { Box, Stack } from 'styled-system/jsx';
import Button from '#/components/ui/Button';
import { useBrowserApi } from '#/features/api/browserApi';
import { usePlanCancel } from '#/features/plan/hooks/usePlanCancel';
import { usePlanCancelRest } from '#/features/plan/hooks/usePlanRunRest';
import {
  type NarrationEntryKind,
  useCurrentPhase,
  useNarration,
  useProgressPercent,
} from '#/features/plan/store';
import { cleanPlanAddress } from '#/features/plan/utils/helpers';
import type { PlanRequest } from '#/shared/plan/contracts';
import { css, cx } from '#/styled-system/css';
import { panel } from '#/styled-system/recipes/panel';
import { progress } from '#/styled-system/recipes/progress';

type PlanningLogProps = {
  request: PlanRequest;
};

const rootClass = css({
  width: 'full',
  maxWidth: 'panel-form',
  justifySelf: 'end',
  alignSelf: 'stretch',
  display: 'flex',
  flexDirection: 'column',
  minHeight: '320px',
  '@media (min-width: 880px)': {
    height: 'calc(100dvh - 96px)',
    maxHeight: 'calc(100dvh - 96px)',
  },
});

const headerClass = css({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  px: '5',
  py: '4',
  borderBottomWidth: 'hair',
  borderBottomColor: 'alpha.cream.10',
  textStyle: 'mono-meta',
  fontSize: '2xs',
  letterSpacing: '0.18em',
  color: 'cream.600',
});

const bodyClass = css({
  flex: '1 1 auto',
  minHeight: 0,
  p: '5',
  maxHeight: { base: '320px', lg: '520px' },
  overflowY: 'auto',
  fontFamily: 'mono',
  fontSize: 'caption',
  lineHeight: '1.65',
  '@media (min-width: 880px)': {
    maxHeight: 'none',
  },
});

const footerClass = css({
  px: '5',
  py: '4',
  borderTopWidth: 'hair',
  borderTopColor: 'alpha.cream.10',
});

const lineClass = css({
  display: 'grid',
  gridTemplateColumns: '{spacing.6} 1fr',
  gap: '2',
  color: 'cream.500',
  '&[data-active=true]': {
    color: 'peach.300',
  },
  '&[data-kind=phase]': {
    color: 'peach.300',
    fontWeight: 'semibold',
  },
  '&[data-kind=tool]': {
    color: 'info.300',
  },
  '&[data-kind=warning]': {
    color: 'warning.300',
  },
  '&[data-kind=finalization]': {
    color: 'success.300',
    fontWeight: 'semibold',
  },
});

const detailClass = css({
  gridColumn: '2',
  color: 'cream.700',
});

const ENTRY_TOKENS: Record<NarrationEntryKind, string> = {
  phase: '✓',
  message: '·',
  tool: '⌁',
  warning: '⚠',
  finalization: '◆',
};

const TOOL_STATUS_TOKENS = {
  started: '↻',
  completed: '✓',
  failed: '⚠',
} as const;

function tokenForEntry(kind: NarrationEntryKind, status?: string): string {
  return kind === 'tool' && status !== undefined && status in TOOL_STATUS_TOKENS
    ? TOOL_STATUS_TOKENS[status as keyof typeof TOOL_STATUS_TOKENS]
    : ENTRY_TOKENS[kind];
}

export default function PlanningLog(props: PlanningLogProps) {
  const { mode } = useBrowserApi();
  return mode === 'rest' ? (
    <PlanningLogRest {...props} />
  ) : (
    <PlanningLogTrpc {...props} />
  );
}

function PlanningLogTrpc(props: PlanningLogProps) {
  const cancelState = usePlanCancel();
  return <PlanningLogView {...props} {...cancelState} />;
}

function PlanningLogRest(props: PlanningLogProps) {
  const cancelState = usePlanCancelRest();
  return <PlanningLogView {...props} {...cancelState} />;
}

function PlanningLogView({
  request,
  cancel,
  isCancelling,
}: PlanningLogProps & {
  cancel: () => void;
  isCancelling: boolean;
}) {
  const narration = useNarration();
  const currentPhase = useCurrentPhase();
  const pct = useProgressPercent();
  const progressClasses = progress({ size: 'terminal' });
  const headerLines = [
    { token: '→', message: 'boot :: ev-agent/0.4.2 · session 9f2c' },
    { token: '.', message: `origin :: ${cleanPlanAddress(request.from.full)}` },
    { token: '.', message: `target :: ${cleanPlanAddress(request.to.full)}` },
    ...request.activities.map((activity) => ({
      token: '.',
      message: `want :: ${activity.id} · ${activity.dwellMinutes}m · ${activity.targetRoutePercent}% route`,
    })),
  ];

  return (
    <Box className={cx(panel({ variant: 'terminal' }), rootClass)}>
      <Box className={headerClass}>
        <span>AGENT · PLANNING</span>
        <span aria-live="polite">{pct}%</span>
      </Box>
      <Box
        className={progressClasses.track}
        role="progressbar"
        aria-label="Planning progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <Box className={progressClasses.fill} style={{ width: `${pct}%` }} />
      </Box>
      <Stack className={bodyClass} gap="1" aria-live="polite">
        {currentPhase ? (
          <Box className={lineClass} data-active={true}>
            <span>▸</span>
            <span>{currentPhase.label}</span>
            {currentPhase.detail ? (
              <Box className={detailClass}>{currentPhase.detail}</Box>
            ) : null}
          </Box>
        ) : null}
        {headerLines.map((line) => (
          <Box key={`${line.token}-${line.message}`} className={lineClass}>
            <span>{line.token}</span>
            <span>{line.message}</span>
          </Box>
        ))}
        {narration.map((entry) => {
          const isPhase = entry.kind === 'phase' || entry.text.startsWith('→');
          const kind = isPhase ? 'phase' : entry.kind;
          const token = tokenForEntry(kind, entry.status);
          const text = isPhase ? entry.text.slice(1).trim() : entry.text;
          return (
            <Box
              key={entry.id}
              className={lineClass}
              data-kind={kind}
              data-status={entry.status}
            >
              <span>{token}</span>
              <span>{text}</span>
            </Box>
          );
        })}
      </Stack>
      <Box className={footerClass}>
        <Button
          variant="ghost"
          size="sm"
          onClick={cancel}
          loading={isCancelling}
          loadingText="Canceling…"
        >
          Cancel planning
        </Button>
      </Box>
    </Box>
  );
}
