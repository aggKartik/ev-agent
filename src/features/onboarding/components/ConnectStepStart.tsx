import { trpc } from '#/lib/trpc';
import {
  type ConnectStepProps,
  ConnectStepView,
  type ProviderOptionProps,
  ProviderOptionView,
} from './ConnectStep';

function ProviderOptionStart(props: ProviderOptionProps) {
  const status = trpc.oauth.status.useQuery(
    { provider: props.tile.slug },
    {
      enabled: props.tile.oauth,
      staleTime: 0,
      refetchOnWindowFocus: true,
    },
  );
  return <ProviderOptionView {...props} status={status} />;
}

export default function ConnectStepStart(props: ConnectStepProps) {
  const providers = trpc.oauth.list.useQuery(undefined, { staleTime: 60_000 });
  return (
    <ConnectStepView
      {...props}
      providers={providers.data ?? []}
      Option={ProviderOptionStart}
    />
  );
}
