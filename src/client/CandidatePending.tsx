import AppShell, { StageInner } from '#/client/components/layout/AppShell';
import { Text } from '#/client/components/ui/Text';
import CandidateHeader from './CandidateHeader';

export function CandidatePending() {
  return (
    <AppShell
      header={<CandidateHeader showMeta={false} />}
      background="horizon-only"
    >
      <StageInner>
        <Text textStyle="mono-meta" color="cream.600">
          Loading…
        </Text>
      </StageInner>
    </AppShell>
  );
}
