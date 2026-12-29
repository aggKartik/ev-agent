import { Box } from 'styled-system/jsx';
import { useBrowserApi } from '#/client/lib/browserApi';
import ItineraryDrawer from '#/client/plan/components/ItineraryDrawer';
import ItineraryTopBar from '#/client/plan/components/ItineraryTopBar';
import RouteMap from '#/client/plan/components/RouteMap';
import SendToTeslaCta from '#/client/plan/components/SendToTeslaCta';
import { useSendItineraryToTeslaRest } from '#/client/plan/hooks/useSendItineraryToTeslaRest';
import {
  useActiveRequest,
  useMapMode,
  usePlanFlowStore,
  useResult,
  useSelectedStopId,
} from '#/client/plan/store';
import { css } from '#/styled-system/css';

const itineraryShellClass = css({
  position: 'relative',
  width: 'full',
  height: {
    base: 'auto',
    lg: 'calc(100dvh - 96px)',
  },
  minHeight: { base: 'panel-form', lg: 'panel-form' },
});

const itineraryMapClass = css({
  position: 'absolute',
  inset: 0,
});

const itineraryDrawerClass = css({
  position: { base: 'relative', lg: 'absolute' },
  zIndex: 5,
  top: { lg: '5' },
  left: { lg: '5' },
  bottom: { lg: '5' },
  width: { base: 'full', lg: 'panel-drawer' },
  maxWidth: { base: 'full', lg: 'calc(100% - {spacing.8})' },
  p: { base: '4', lg: '0' },
});

export default function ItineraryStage() {
  const result = useResult();
  const { userId } = useBrowserApi();
  const sendToTesla = useSendItineraryToTeslaRest(
    userId ?? 'anonymous',
    result,
  );
  return <ItineraryStageView result={result} sendToTesla={sendToTesla} />;
}

function ItineraryStageView({
  result,
  sendToTesla,
}: {
  result: ReturnType<typeof useResult>;
  sendToTesla: ReturnType<typeof useSendItineraryToTeslaRest>;
}) {
  const activeRequest = useActiveRequest();
  const selectedStopId = useSelectedStopId();
  const mapMode = useMapMode();
  const selectStop = usePlanFlowStore((s) => s.selectStop);
  const editPlan = usePlanFlowStore((s) => s.editPlan);

  if (!result) return null;

  return (
    <Box className={itineraryShellClass}>
      <ItineraryTopBar result={result} onEdit={editPlan} />
      <Box className={itineraryMapClass}>
        <RouteMap
          request={activeRequest}
          result={result}
          selectedStopId={selectedStopId}
          mode={mapMode}
          onSelectStop={selectStop}
        />
      </Box>
      <Box className={itineraryDrawerClass}>
        <ItineraryDrawer
          result={result}
          selectedStopId={selectedStopId}
          onSelectStop={selectStop}
          footer={
            <SendToTeslaCta
              onSendToTesla={sendToTesla.canSend ? sendToTesla.send : undefined}
              sendToTeslaState={sendToTesla.state}
              sendToTeslaMessage={sendToTesla.message}
            />
          }
        />
      </Box>
    </Box>
  );
}
