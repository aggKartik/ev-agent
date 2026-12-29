import { Show, useClerk } from '@clerk/tanstack-react-start';
import Button from '#/components/ui/Button';
import AppHeaderView from './AppHeaderView';

function SignOutControl() {
  const clerk = useClerk();

  return (
    <Button
      variant="ghost"
      size="sm"
      font="mono"
      onClick={() => {
        void clerk.signOut({ redirectUrl: '/' });
      }}
    >
      Sign out
    </Button>
  );
}

export default function Header({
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
