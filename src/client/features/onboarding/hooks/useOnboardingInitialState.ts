import { useState } from 'react';
import {
  type PersistedState,
  readPersisted,
} from '#/client/features/onboarding/helpers/onboarding-storage';
import { defaultFormValues } from '#/client/features/onboarding/types/steps';

/**
 * Read persisted onboarding state from sessionStorage exactly once on mount.
 * Used to seed both `useForm`'s defaultValues and the stepper's initial step
 * from the same snapshot so they can't drift apart across a reload.
 */
export function useOnboardingInitialState(): PersistedState {
  const [initial] = useState<PersistedState>(
    () =>
      readPersisted() ?? {
        step: 'NAME',
        values: defaultFormValues(),
      },
  );
  return initial;
}
