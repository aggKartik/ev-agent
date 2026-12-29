export function planSessionLabel(
  status: 'draft' | 'planning' | 'cancelling' | 'ready',
) {
  if (status === 'ready') return 'TRIP · READY';
  if (status === 'draft') return 'TRIP · NEW';
  return 'TRIP · PLANNING';
}
