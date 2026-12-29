import { useSendItineraryToTesla } from '#/features/plan/hooks/useSendItineraryToTesla';
import { useResult } from '#/features/plan/store';
import { ItineraryStageView } from './ItineraryStage';

export default function ItineraryStageStart() {
  const result = useResult();
  const sendToTesla = useSendItineraryToTesla(result);
  return <ItineraryStageView result={result} sendToTesla={sendToTesla} />;
}
