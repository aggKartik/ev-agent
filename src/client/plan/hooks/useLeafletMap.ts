import type * as Leaflet from 'leaflet';
import { type RefObject, useEffect, useRef, useState } from 'react';
import type { LeafletModule } from '#/client/plan/map/icons';

type UseLeafletMapResult = {
  mapRef: RefObject<Leaflet.Map | null>;
  leafletRef: RefObject<LeafletModule | null>;
  mapReady: boolean;
  tilesReady: boolean;
};

type ResizeInvalidation = {
  disconnect: () => void;
};

const INITIAL_CENTER: Leaflet.LatLngExpression = [36.7, -120.5];
const INITIAL_ZOOM = 6;
const RESIZE_INVALIDATION_DELAYS_MS = [60, 200, 500, 1000];
/** Matches PlanStage two-column layout; below this the plan page stacks and scrolls. */
const STACKED_PLAN_MEDIA = '(max-width: 879px)';

/**
 * Mounts a Leaflet map into the provided container element ref and returns
 * mutable refs to the live map / leaflet module, a `mapReady` boolean
 * once the async import and initial view setup have finished, and a
 * `tilesReady` boolean once the primary dark base layer has visually loaded.
 */
export function useLeafletMap(
  elRef: RefObject<HTMLDivElement | null>,
): UseLeafletMapResult {
  const mapRef = useRef<Leaflet.Map | null>(null);
  const leafletRef = useRef<LeafletModule | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [tilesReady, setTilesReady] = useState(false);

  useEffect(() => {
    let disposed = false;
    let resizeInvalidation: ResizeInvalidation | null = null;
    let gestureMedia: ResizeInvalidation | null = null;

    async function mountMap() {
      if (!elRef.current || mapRef.current) return;
      const leaflet = await import('leaflet');
      if (disposed || !elRef.current) return;

      leafletRef.current = leaflet;
      const map = createLeafletMap(leaflet, elRef.current);
      addDarkTileLayer(leaflet, map, {
        isDisposed: () => disposed,
        onBaseTilesLoaded: () => setTilesReady(true),
      });
      leaflet.control.zoom({ position: 'bottomright' }).addTo(map);

      mapRef.current = map;
      resizeInvalidation = observeMapSize(map, elRef.current);
      gestureMedia = bindStackedPlanGestures(map);
      setMapReady(true);
    }

    void mountMap();

    return () => {
      disposed = true;
      resizeInvalidation?.disconnect();
      gestureMedia?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
      leafletRef.current = null;
    };
  }, [elRef]);

  return { mapRef, leafletRef, mapReady, tilesReady };
}

function createLeafletMap(
  leaflet: LeafletModule,
  container: HTMLDivElement,
): Leaflet.Map {
  const stacked = stackedPlanViewport();
  const map = leaflet.map(container, {
    zoomControl: false,
    attributionControl: true,
    dragging: !stacked,
    scrollWheelZoom: !stacked,
  });
  map.setView(INITIAL_CENTER, INITIAL_ZOOM);
  return map;
}

function stackedPlanViewport() {
  return window.matchMedia(STACKED_PLAN_MEDIA).matches;
}

function applyStackedPlanGestures(map: Leaflet.Map, stacked: boolean) {
  if (stacked) {
    map.dragging?.disable();
    map.scrollWheelZoom.disable();
    return;
  }
  map.dragging?.enable();
  map.scrollWheelZoom.enable();
}

function bindStackedPlanGestures(map: Leaflet.Map): ResizeInvalidation {
  const media = window.matchMedia(STACKED_PLAN_MEDIA);
  const sync = () => applyStackedPlanGestures(map, media.matches);
  sync();
  media.addEventListener('change', sync);
  return {
    disconnect: () => media.removeEventListener('change', sync),
  };
}

function addDarkTileLayer(
  leaflet: LeafletModule,
  map: Leaflet.Map,
  readiness: { isDisposed: () => boolean; onBaseTilesLoaded: () => void },
) {
  const token = import.meta.env.VITE_MAPBOX_PUBLIC_TOKEN?.trim();
  if (!token) {
    map.attributionControl.addAttribution('Basemap unavailable');
    readiness.onBaseTilesLoaded();
    return;
  }

  map.attributionControl.setPrefix(
    '<a href="https://www.mapbox.com/"><img src="/mapbox-logo.svg" width="88" height="23" alt="Mapbox" /></a>',
  );
  const baseTileLayer = leaflet.tileLayer(
    `https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/256/{z}/{x}/{y}{r}?access_token=${encodeURIComponent(token)}`,
    {
      tileSize: 256,
      maxZoom: 19,
      attribution: [
        '<a href="https://www.mapbox.com/about/maps/">&copy; Mapbox</a>',
        '<a href="https://www.openstreetmap.org/copyright">&copy; OpenStreetMap</a>',
        '<a href="https://www.mapbox.com/map-feedback/">Improve this map</a>',
      ].join(' '),
    },
  );
  baseTileLayer.once('load', () => {
    if (!readiness.isDisposed()) readiness.onBaseTilesLoaded();
  });
  baseTileLayer.addTo(map);
}

function observeMapSize(
  map: Leaflet.Map,
  container: HTMLDivElement,
): ResizeInvalidation {
  const timeoutIds: number[] = [];
  const invalidate = () => map.invalidateSize();
  const resizeObserver = new ResizeObserver(invalidate);

  resizeObserver.observe(container);
  window.addEventListener('resize', invalidate);
  for (const delay of RESIZE_INVALIDATION_DELAYS_MS) {
    timeoutIds.push(window.setTimeout(invalidate, delay));
  }

  return {
    disconnect: () => {
      for (const timeoutId of timeoutIds) window.clearTimeout(timeoutId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', invalidate);
    },
  };
}
