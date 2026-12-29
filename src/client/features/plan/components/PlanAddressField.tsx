import { Crosshair, Flag, MapPin } from 'lucide-react';
import {
  type FocusEvent,
  type KeyboardEvent,
  useEffect,
  useId,
  useState,
} from 'react';
import { Box } from 'styled-system/jsx';
import Button from '#/client/components/ui/Button';
import Icon from '#/client/components/ui/Icon';
import Input from '#/client/components/ui/Input';
import {
  useAddressSuggestionsRest,
  useRetrieveAddressRest,
} from '#/client/features/plan/hooks/useAddressTransportRest';
import type { Coordinate } from '#/shared/geo/coordinate';
import type { AddressSuggestion } from '#/shared/http/addresses';
import type { PlanAddress } from '#/shared/plan/contracts';
import { css, cx } from '#/styled-system/css';
import { panel } from '#/styled-system/recipes/panel';
import { sectionHeader } from '#/styled-system/recipes/section-header';
import { selectableRow } from '#/styled-system/recipes/selectable-row';

/** Shared underline input row (start/end fields + vehicle row). */
const planFormInputWrapClass = css({
  display: 'flex',
  alignItems: 'center',
  gap: '2',
  borderBottomWidth: 'med',
  borderBottomColor: 'alpha.cream.18',
  transition: 'border-color 0.2s ease',
  '&[data-focused=true]': {
    borderBottomColor: 'peach.400',
  },
});

/** Shared large display input (addresses + vehicle model / numbers). */
const planFormTextInputClass = css({
  flex: 1,
  border: 'none',
  borderRadius: 0,
  background: 'transparent',
  boxShadow: 'none',
  px: 0,
  py: '2',
  fontFamily: 'display',
  fontSize: { base: 'address', md: 'xl' },
  fontWeight: '500',
  letterSpacing: '-0.01em',
  _focus: {
    boxShadow: 'none',
  },
});

const planAddressFieldRootClass = css({
  position: 'relative',
  mb: '5',
});

const addrActionClass = css({
  width: 'control-sm',
  height: 'control-sm',
  minWidth: 'control-sm',
  minHeight: 'control-sm',
  justifyContent: 'center',
  padding: 0,
  borderRadius: 'sm',
});

const dropdownPositionClass = css({
  position: 'absolute',
  top: '100%',
  left: 0,
  right: 0,
  mt: '2',
  zIndex: 50,
});

const SUGGEST_DEBOUNCE_MS = 150;

export type PlanAddressFieldProps = {
  label: string;
  value: string;
  kind: 'start' | 'end';
  /**
   * Bias suggestions toward this point (typically the **Driver**'s
   * resolved current location, or the other end of the trip).
   */
  proximity?: Coordinate;
  action?: React.ReactNode;
  onChange: (value: string) => void;
  onSelect: (address: PlanAddress) => void;
  onUseCar?: () => void;
  useCarLoading?: boolean;
  useCarDisabled?: boolean;
  useCarLabel?: string;
};

type AddressFieldKind = PlanAddressFieldProps['kind'];

type SuggestionState = {
  expanded: boolean;
  suggestions: AddressSuggestion[];
  resolvedActiveIndex: number;
  activeSuggestionId: string | undefined;
  showLoadingRow: boolean;
};

type FieldEventHandlers = {
  onBlur: (event: FocusEvent<HTMLDivElement>) => void;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onFocus: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
};

function useDebouncedQuery(value: string): string {
  const [debouncedQuery, setDebouncedQuery] = useState(value);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedQuery(value);
    }, SUGGEST_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [value]);

  return debouncedQuery;
}

function resolveActiveIndex(
  suggestions: AddressSuggestion[],
  activeProviderId: string | undefined,
): number {
  if (suggestions.length === 0) return -1;
  const activeProviderIndex = activeProviderId
    ? suggestions.findIndex(
        (suggestion) => suggestion.providerId === activeProviderId,
      )
    : -1;
  return activeProviderIndex >= 0 ? activeProviderIndex : 0;
}

function suggestionStateFromQuery(args: {
  activeProviderId: string | undefined;
  debouncedQuery: string;
  focused: boolean;
  listboxId: string;
  value: string;
  suggestQuery: {
    data: AddressSuggestion[] | undefined;
    isFetching: boolean;
  };
}): SuggestionState {
  const {
    activeProviderId,
    debouncedQuery,
    focused,
    listboxId,
    value,
    suggestQuery,
  } = args;
  const rawQueryReady = value.trim().length >= 2;
  const expanded = focused && rawQueryReady;
  const suggestions = expanded ? (suggestQuery.data ?? []) : [];
  const resolvedActiveIndex = resolveActiveIndex(suggestions, activeProviderId);
  const activeSuggestionId =
    resolvedActiveIndex >= 0
      ? `${listboxId}-${resolvedActiveIndex}`
      : undefined;
  const showLoadingRow =
    expanded &&
    suggestions.length === 0 &&
    (suggestQuery.isFetching || debouncedQuery.trim() !== value.trim());

  return {
    expanded,
    suggestions,
    resolvedActiveIndex,
    activeSuggestionId,
    showLoadingRow,
  };
}

function useFieldEventHandlers(args: {
  expanded: boolean;
  onChange: (value: string) => void;
  resolvedActiveIndex: number;
  retrieveAndSelect: (providerId: string) => void;
  setActiveProviderId: (providerId: string) => void;
  setFocused: (focused: boolean) => void;
  suggestions: AddressSuggestion[];
}): FieldEventHandlers {
  const {
    expanded,
    onChange,
    resolvedActiveIndex,
    retrieveAndSelect,
    setActiveProviderId,
    setFocused,
    suggestions,
  } = args;
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    const nextFocused = event.relatedTarget;
    if (nextFocused && event.currentTarget.contains(nextFocused)) return;
    setFocused(false);
  };
  const onInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setFocused(true);
    onChange(event.target.value);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && expanded) {
      setFocused(false);
      event.currentTarget.blur();
      return;
    }
    handleSuggestionKey(event, {
      resolvedActiveIndex,
      retrieveAndSelect,
      setActiveProviderId,
      setFocused,
      suggestions,
    });
  };

  return {
    onBlur,
    onChange: onInputChange,
    onFocus: () => setFocused(true),
    onKeyDown,
  };
}

function handleSuggestionKey(
  event: KeyboardEvent<HTMLInputElement>,
  args: {
    resolvedActiveIndex: number;
    retrieveAndSelect: (providerId: string) => void;
    setActiveProviderId: (providerId: string) => void;
    setFocused: (focused: boolean) => void;
    suggestions: AddressSuggestion[];
  },
) {
  const {
    resolvedActiveIndex,
    retrieveAndSelect,
    setActiveProviderId,
    setFocused,
    suggestions,
  } = args;
  if (suggestions.length === 0) return;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    setActiveProviderId(
      suggestions[(resolvedActiveIndex + 1) % suggestions.length].providerId,
    );
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault();
    setActiveProviderId(
      suggestions[
        (resolvedActiveIndex - 1 + suggestions.length) % suggestions.length
      ].providerId,
    );
  }
  if (event.key === 'Enter' && resolvedActiveIndex >= 0) {
    event.preventDefault();
    void retrieveAndSelect(suggestions[resolvedActiveIndex].providerId);
    setFocused(false);
  }
}

function AddressInputRow(props: {
  activeSuggestionId: string | undefined;
  expanded: boolean;
  focused: boolean;
  handlers: FieldEventHandlers;
  kind: AddressFieldKind;
  listboxId: string;
  onUseCar: (() => void) | undefined;
  useCarDisabled: boolean;
  useCarLabel: string;
  useCarLoading: boolean;
  value: string;
}) {
  const {
    activeSuggestionId,
    expanded,
    focused,
    handlers,
    kind,
    listboxId,
    onUseCar,
    useCarDisabled,
    useCarLabel,
    useCarLoading,
    value,
  } = props;
  return (
    <Box className={planFormInputWrapClass} data-focused={focused}>
      <Input
        value={value}
        className={planFormTextInputClass}
        placeholder={
          kind === 'start'
            ? 'Address, place, or coordinates'
            : 'Where are you headed?'
        }
        onFocus={handlers.onFocus}
        onChange={handlers.onChange}
        onKeyDown={handlers.onKeyDown}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? listboxId : undefined}
        aria-activedescendant={activeSuggestionId}
      />
      {onUseCar ? (
        <UseCarButton
          disabled={useCarDisabled}
          label={useCarLabel}
          loading={useCarLoading}
          onUseCar={onUseCar}
        />
      ) : null}
    </Box>
  );
}

function UseCarButton({
  disabled,
  label,
  loading,
  onUseCar,
}: {
  disabled: boolean;
  label: string;
  loading: boolean;
  onUseCar: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      iconOnly
      aria-label={label}
      className={addrActionClass}
      disabled={disabled}
      loading={loading}
      onClick={onUseCar}
    >
      <Icon icon={Crosshair} size="sm" />
    </Button>
  );
}

function SuggestionsDropdown(props: {
  kind: AddressFieldKind;
  listboxId: string;
  onActivate: (providerId: string) => void;
  onHighlight: (providerId: string) => void;
  resolvedActiveIndex: number;
  showLoadingRow: boolean;
  suggestions: AddressSuggestion[];
}) {
  const {
    kind,
    listboxId,
    onActivate,
    onHighlight,
    resolvedActiveIndex,
    showLoadingRow,
    suggestions,
  } = props;
  const rowClasses = selectableRow({ variant: 'suggestion' });
  return (
    <Box
      id={listboxId}
      role="listbox"
      className={cx(panel({ variant: 'dropdown' }), dropdownPositionClass)}
    >
      {showLoadingRow ? <LoadingSuggestionRow rowClasses={rowClasses} /> : null}
      {suggestions.map((suggestion, index) => (
        <SuggestionOption
          key={suggestion.providerId}
          id={`${listboxId}-${index}`}
          kind={kind}
          rowClasses={rowClasses}
          selected={resolvedActiveIndex === index}
          suggestion={suggestion}
          onActivate={onActivate}
          onHighlight={onHighlight}
        />
      ))}
    </Box>
  );
}

function LoadingSuggestionRow({
  rowClasses,
}: {
  rowClasses: ReturnType<typeof selectableRow>;
}) {
  return (
    <Box className={rowClasses.row} role="status">
      <Box className={rowClasses.body}>Loading suggestions…</Box>
    </Box>
  );
}

function SuggestionOption(props: {
  id: string;
  kind: AddressFieldKind;
  onActivate: (providerId: string) => void;
  onHighlight: (providerId: string) => void;
  rowClasses: ReturnType<typeof selectableRow>;
  selected: boolean;
  suggestion: AddressSuggestion;
}) {
  const {
    id,
    kind,
    onActivate,
    onHighlight,
    rowClasses,
    selected,
    suggestion,
  } = props;
  return (
    <Button
      type="button"
      unstyled
      contentMode="custom"
      id={id}
      role="option"
      className={rowClasses.row}
      aria-selected={selected}
      onMouseDown={(event) => {
        event.preventDefault();
        onActivate(suggestion.providerId);
      }}
      onMouseEnter={() => onHighlight(suggestion.providerId)}
    >
      <Box className={rowClasses.icon}>
        <Icon icon={kind === 'start' ? MapPin : Flag} size="sm" />
      </Box>
      <Box className={rowClasses.body}>
        <Box className={rowClasses.primary}>{suggestion.primary}</Box>
        <Box className={rowClasses.secondary}>{suggestion.secondary}</Box>
      </Box>
    </Button>
  );
}

export function PlanAddressField(props: PlanAddressFieldProps) {
  const retrieve = useRetrieveAddressRest(props.onSelect);
  return (
    <PlanAddressFieldView
      {...props}
      retrieveAndSelect={retrieve.retrieveAndSelect}
      sessionToken={retrieve.sessionTokenRef.current}
      useSuggest={useAddressSuggestionsRest}
    />
  );
}

type PlanAddressFieldViewProps = PlanAddressFieldProps & {
  retrieveAndSelect: (providerId: string) => Promise<void>;
  sessionToken: string;
  useSuggest: (args: {
    debouncedQuery: string;
    enabled: boolean;
    proximity: Coordinate | undefined;
    sessionToken: string;
  }) => {
    data: AddressSuggestion[] | undefined;
    isFetching: boolean;
  };
};

function usePlanAddressFieldView({
  value,
  proximity,
  onChange,
  retrieveAndSelect,
  sessionToken,
  useSuggest,
}: Pick<
  PlanAddressFieldViewProps,
  | 'value'
  | 'proximity'
  | 'onChange'
  | 'retrieveAndSelect'
  | 'sessionToken'
  | 'useSuggest'
>) {
  const inputId = useId();
  const listboxId = `${inputId}-suggestions`;
  const [focused, setFocused] = useState(false);
  const [activeProviderId, setActiveProviderId] = useState<string>();
  const debouncedQuery = useDebouncedQuery(value);
  const expanded = focused && value.trim().length >= 2;
  const suggestQuery = useSuggest({
    debouncedQuery,
    enabled: expanded && debouncedQuery.trim().length >= 2,
    proximity,
    sessionToken,
  });
  const suggestionState = suggestionStateFromQuery({
    activeProviderId,
    debouncedQuery,
    focused,
    listboxId,
    value,
    suggestQuery,
  });
  const handlers = useFieldEventHandlers({
    expanded: suggestionState.expanded,
    onChange,
    resolvedActiveIndex: suggestionState.resolvedActiveIndex,
    retrieveAndSelect,
    setActiveProviderId,
    setFocused,
    suggestions: suggestionState.suggestions,
  });

  return {
    focused,
    handlers,
    listboxId,
    setActiveProviderId,
    setFocused,
    suggestionState,
  };
}

function AddressSuggestions({
  expanded,
  kind,
  listboxId,
  retrieveAndSelect,
  setFocused,
  setActiveProviderId,
  resolvedActiveIndex,
  showLoadingRow,
  suggestions,
}: {
  expanded: boolean;
  kind: AddressFieldKind;
  listboxId: string;
  retrieveAndSelect: (providerId: string) => Promise<void>;
  setFocused: (focused: boolean) => void;
  setActiveProviderId: (providerId: string) => void;
  resolvedActiveIndex: number;
  showLoadingRow: boolean;
  suggestions: AddressSuggestion[];
}) {
  if (!expanded) return null;
  return (
    <SuggestionsDropdown
      kind={kind}
      listboxId={listboxId}
      onActivate={(providerId) => {
        void retrieveAndSelect(providerId);
        setFocused(false);
      }}
      onHighlight={setActiveProviderId}
      resolvedActiveIndex={resolvedActiveIndex}
      showLoadingRow={showLoadingRow}
      suggestions={suggestions}
    />
  );
}

function PlanAddressFieldView(props: PlanAddressFieldViewProps) {
  const view = usePlanAddressFieldView(props);
  const useCarLoading = props.useCarLoading ?? false;
  const useCarDisabled = props.useCarDisabled ?? false;
  const useCarLabel = props.useCarLabel ?? 'Use car location';

  return (
    <Box className={planAddressFieldRootClass} onBlur={view.handlers.onBlur}>
      <FieldLabel action={props.action} kind={props.kind} label={props.label} />
      <AddressInputRow
        activeSuggestionId={view.suggestionState.activeSuggestionId}
        expanded={view.suggestionState.expanded}
        focused={view.focused}
        handlers={view.handlers}
        kind={props.kind}
        listboxId={view.listboxId}
        onUseCar={props.onUseCar}
        useCarDisabled={useCarDisabled}
        useCarLabel={useCarLabel}
        useCarLoading={useCarLoading}
        value={props.value}
      />
      <AddressSuggestions
        expanded={view.suggestionState.expanded}
        kind={props.kind}
        listboxId={view.listboxId}
        retrieveAndSelect={props.retrieveAndSelect}
        setFocused={view.setFocused}
        setActiveProviderId={view.setActiveProviderId}
        resolvedActiveIndex={view.suggestionState.resolvedActiveIndex}
        showLoadingRow={view.suggestionState.showLoadingRow}
        suggestions={view.suggestionState.suggestions}
      />
    </Box>
  );
}
function FieldLabel({
  action,
  kind,
  label,
}: {
  action: React.ReactNode;
  kind: AddressFieldKind;
  label: string;
}) {
  const fieldHeaderClasses = sectionHeader({ marker: kind });
  return (
    <Box className={fieldHeaderClasses.label}>
      <Box className={fieldHeaderClasses.dot} />
      <span>{label}</span>
      {action}
    </Box>
  );
}
