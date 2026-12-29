import type { SendItineraryToTeslaState } from '#/features/plan/hooks/useSendItineraryToTesla';

function itinerarySendState(args: {
  pending: boolean;
  failed: boolean;
  succeeded: boolean;
}): SendItineraryToTeslaState {
  if (args.pending) return 'pending';
  if (args.failed) return 'error';
  if (args.succeeded) return 'success';
  return 'idle';
}

function itinerarySendMessage(args: {
  mutationErrorMessage: string | null;
  capabilityReason: string | null;
  successMessage: string | null;
}): string {
  return (
    args.mutationErrorMessage ??
    args.capabilityReason ??
    args.successMessage ??
    'Send this itinerary to your linked Tesla.'
  );
}

export function itinerarySentMessage(data: {
  stopCount: number;
  vehicleDisplayName: string | null;
}) {
  return `Sent ${data.stopCount} stops to ${data.vehicleDisplayName ?? 'Tesla'}.`;
}

export function itinerarySendView(args: {
  pending: boolean;
  failed: boolean;
  mutationErrorMessage: string | null;
  capabilityAvailable: boolean;
  capabilityReason: string | null;
  successMessage: string | null;
  send: () => void;
}) {
  return {
    send: args.send,
    canSend: args.capabilityAvailable,
    state: itinerarySendState({
      pending: args.pending,
      failed: args.failed,
      succeeded: args.successMessage != null,
    }),
    message: itinerarySendMessage({
      mutationErrorMessage: args.mutationErrorMessage,
      capabilityReason: args.capabilityReason,
      successMessage: args.successMessage,
    }),
    isPending: args.pending,
  };
}
