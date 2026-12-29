import { Show, useClerk } from '@clerk/react';
import { useQueryClient } from '@tanstack/react-query';
import AppHeaderView from '#/client/components/layout/AppHeaderView';
import Button from '#/client/components/ui/Button';
import { clearIdentityQueries } from '#/client/lib/queryKeys';

function SignOutControl() {
  const clerk = useClerk();
  const queryClient = useQueryClient();

  return (
    <Button
      variant="ghost"
      size="sm"
      font="mono"
      onClick={() => {
        clearIdentityQueries(queryClient);
        void clerk.signOut({ redirectUrl: '/' });
      }}
    >
      Sign out
    </Button>
  );
}

export default function CandidateHeader({
  sessionLabel,
  buildLabel,
  showMeta,
}: {
  sessionLabel?: string;
  buildLabel?: string;
  showMeta?: boolean;
}) {
  return (
    <AppHeaderView
      sessionLabel={sessionLabel}
      buildLabel={buildLabel}
      showMeta={showMeta}
      signedInControl={
        <Show when="signed-in">
          <SignOutControl />
        </Show>
      }
    />
  );
}
