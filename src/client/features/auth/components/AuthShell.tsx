import type { ReactNode } from 'react';
import AppShell, { StageInner } from '#/client/components/layout/AppShell';

type AuthShellProps = {
  header: ReactNode;
  children: ReactNode;
};

export default function AuthShell({ header, children }: AuthShellProps) {
  return (
    <AppShell header={header} background="horizon-only">
      <StageInner>{children}</StageInner>
    </AppShell>
  );
}
