import { useCurrentLocation } from '#/features/plan/hooks/useCurrentLocation';
import { PlanAddressFieldStart } from './PlanAddressFieldStart';
import { type PlanFormProps, PlanFormView } from './PlanForm';

export default function PlanFormStart(props: PlanFormProps) {
  const currentLocation = useCurrentLocation();
  return (
    <PlanFormView
      {...props}
      currentLocation={currentLocation}
      AddressField={PlanAddressFieldStart}
    />
  );
}
