import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Map, NavigationControl, Popup, setWorkerUrl } from "maplibre-gl";
import type { ExpressionSpecification } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import type { FeatureCollection, Polygon, MultiPolygon, Point } from "geojson";
import { pointOnFeature } from "@turf/point-on-feature";
import "maplibre-gl/dist/maplibre-gl.css";
import boundaryUrl from "../assets/maps/london-districts.geojson?url";
import type { Job } from "./data";
import { drivers } from "./data";
import { syncRouteMapLayers, syncDistrictLabels } from "./mapRoutes";
import type { RouteMapView } from "./mapRoutes";
const noRoutes: RouteMapView[] = [];
const noGroups: string[] = [];
import { districtOf } from "./jobQueries";
import { DistrictDetails } from "./DistrictDetails";
setWorkerUrl(workerUrl);
type DistrictProperties = {
  name: string;
  area: string;
  color?: string;
};
type DistrictCollection = FeatureCollection<
  Polygon | MultiPolygon,
  DistrictProperties
>;
const areaColors: Record<string, string> = {
  E: "#a997c7",
  EC: "#d5bb73",
  N: "#6ba99a",
  NW: "#c4a87f",
  SE: "#bc8581",
  SW: "#709bb4",
  W: "#b5b77e",
  WC: "#b898bd",
};
const active: ExpressionSpecification = [
  "any",
  ["boolean", ["feature-state", "hover"], false],
  ["boolean", ["feature-state", "selected"], false],
];
export function PostcodeMap({
  jobs,
  date,
  routeLayers = noRoutes,
  planningGroups = noGroups,
  defaultVisibleRouteId,
  visibleRouteIds: controlledVisible,
  onVisibleRouteIdsChange,
  onDistrictClick,
  coverage,
  scopeLabel = "Same filtered jobs as the table",
  onOpenPlanner,
  districtActionLabel = "Open Route Planner",
}: {
  visibleRouteIds?: string[];
  onVisibleRouteIdsChange?: (ids: string[]) => void;
  onDistrictClick?: (district: string) => void;
  coverage?: Record<string, string>;
  jobs: Job[];
  date: string;
  routeLayers?: RouteMapView[];
  planningGroups?: string[];
  defaultVisibleRouteId?: string;
  scopeLabel?: string;
  districtActionLabel?: string;
  onOpenPlanner?: (district: string) => void;
}) {
  const [showZones, setShowZones] = useState(true);
  const [internalVisible, setInternalVisible] = useState<string[]>([]);
  const visibleRouteIds = controlledVisible ?? internalVisible;
  const setVisibleRouteIds = (update: (ids: string[]) => string[]) => {
    const next = update(visibleRouteIds);
    if (onVisibleRouteIdsChange) onVisibleRouteIdsChange(next);
    else setInternalVisible(next);
  };
  const clickRef = useRef(onDistrictClick);
  useEffect(() => {
    clickRef.current = onDistrictClick;
  }, [onDistrictClick]);
  useEffect(() => {
    if (defaultVisibleRouteId)
      setInternalVisible((ids) =>
        ids.includes(defaultVisibleRouteId)
          ? ids
          : [...ids, defaultVisibleRouteId],
      );
  }, [defaultVisibleRouteId]);
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Map | null>(null);
  const popupRef = useRef<Popup | null>(null);
  const [popupNode] = useState(() => document.createElement("div"));
  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState("");
  const [districts, setDistricts] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!container.current) return;
    const controller = new AbortController();
    let disposed = false;
    let loaded = false;
    let map: Map;
    setReady(false);
    setError("");
    setSelected("");
    setHovered(null);
    const timeout = window.setTimeout(() => {
      if (!loaded && !disposed)
        setError(
          "Map loading is taking longer than expected. Check your internet connection or retry.",
        );
    }, 20000);
    try {
      map = new Map({
        container: container.current,
        style: "https://tiles.openfreemap.org/styles/dark",
        bounds: [
          [-0.39, 51.4],
          [0.16, 51.65],
        ],
        fitBoundsOptions: { padding: 22 },
        minZoom: 8,
        maxZoom: 17,
        attributionControl: { compact: true },
        renderWorldCopies: false,
        // The guarded observer below handles hidden tabs and panel resizing.
        trackResize: false,
        crossSourceCollisions: false,
      });
    } catch {
      clearTimeout(timeout);
      setError(
        "The interactive map requires WebGL support. District details remain available below.",
      );
      return;
    }
    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    const popup = new Popup({
      closeButton: false,
      closeOnClick: false,
      maxWidth: "275px",
      offset: 14,
      className: "district-preview",
    }).setDOMContent(popupNode);
    popupRef.current = popup;
    // One map-level hit test avoids per-polygon enter/leave flicker at shared edges.
    let hoverId: string | null = null;
    const clearHover = () => {
      if (hoverId !== null) {
        map.setFeatureState(
          { source: "districts", id: hoverId },
          { hover: false },
        );
        hoverId = null;
        setHovered(null);
      }
      popup.remove();
      map.getCanvas().style.cursor = "";
    };
    const onCanvasLeave = (event: MouseEvent) => {
      if (
        event.relatedTarget instanceof Element &&
        event.relatedTarget.closest(".district-preview")
      )
        return;
      clearHover();
    };
    popup.on("open", () =>
      popup.getElement()?.addEventListener("mouseleave", clearHover),
    );
    const dataPromise = fetch(boundaryUrl, { signal: controller.signal }).then(
      async (response) => {
        if (!response.ok) throw new Error("Boundary download failed.");
        return (await response.json()) as DistrictCollection;
      },
    );
    // Attach a rejection handler immediately, even if basemap loading is delayed.
    void dataPromise.catch(() => {});
    map.on("load", async () => {
      try {
        const source = await dataPromise;
        if (disposed) return;
        const features = source.features.map((feature) => {
          const name = feature.properties.name;
          if (
            !/^[A-Z]{1,2}\d[A-Z\d]?$/.test(name) ||
            !["Polygon", "MultiPolygon"].includes(feature.geometry.type)
          )
            throw new Error("Invalid boundary data.");
          return {
            ...feature,
            id: name,
            properties: {
              name,
              area: name.match(/^[A-Z]+/)![0],
              color: areaColors[name.match(/^[A-Z]+/)![0]] ?? "#b9a983",
            },
          };
        });
        const data: DistrictCollection = {
          type: "FeatureCollection",
          features,
        };
        const labels: FeatureCollection<Point> = {
          type: "FeatureCollection",
          features: features.map((feature) => ({
            ...pointOnFeature(feature),
            properties: { name: feature.properties.name },
          })),
        };
        map.addSource("districts", {
          type: "geojson",
          promoteId: "name",
          data,
          attribution:
            '<a href="https://github.com/missinglink/uk-postcode-polygons">Postcode boundaries © Wikipedia contributors</a> · <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>',
        });
        map.addSource("district-labels", { type: "geojson", data: labels });
        const firstLabel = map
          .getStyle()
          .layers.find((layer) => layer.type === "symbol")?.id;
        map.addLayer(
          {
            id: "district-fill",
            type: "fill",
            source: "districts",
            paint: {
              "fill-color": ["get", "color"],
              "fill-opacity": ["case", active, 0.3, 0.13],
            },
          },
          firstLabel,
        );
        map.addLayer(
          {
            id: "district-line",
            type: "line",
            source: "districts",
            paint: {
              "line-color": ["case", active, "#f0c779", "#a7b1b8"],
              "line-width": ["case", active, 2.3, 0.65],
              "line-opacity": ["case", active, 1, 0.48],
            },
          },
          firstLabel,
        );
        map.addLayer({
          id: "district-label",
          type: "symbol",
          source: "district-labels",
          layout: {
            "text-field": ["get", "name"],
            "text-font": ["Noto Sans Regular"],
            "text-size": ["interpolate", ["linear"], ["zoom"], 9, 10, 13, 13],
            "text-padding": 4,
            "text-allow-overlap": false,
            "text-ignore-placement": false,
          },
          paint: {
            "text-color": "#f0d8a8",
            "text-halo-color": "#10171c",
            "text-halo-width": 1.5,
          },
        });
        map.addLayer({
          id: "district-focus-label",
          type: "symbol",
          source: "district-labels",
          filter: ["==", ["get", "name"], ""],
          layout: {
            "text-field": ["get", "name"],
            "text-font": ["Noto Sans Regular"],
            "text-size": ["interpolate", ["linear"], ["zoom"], 9, 11, 13, 14],
            "text-padding": 3,
            "text-allow-overlap": true,
            "text-ignore-placement": true,
          },
          paint: {
            "text-color": "#ffe0a0",
            "text-halo-color": "#10171c",
            "text-halo-width": 2,
          },
        });
        map.addLayer({
          id: "district-hit",
          type: "fill",
          source: "districts",
          paint: { "fill-opacity": 0 },
        });
        setDistricts(
          features
            .map((f) => f.properties.name)
            .sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
        );
        loaded = true;
        clearTimeout(timeout);
        setError("");
        setReady(true);
      } catch {
        if (!disposed)
          setError(
            "Postcode boundaries could not be loaded. No substitute geometry is shown. Retry the map.",
          );
      }
    });
    map.on("error", () => {
      if (!disposed)
        setError(
          "Some map resources could not load. Check your connection; the basemap may be incomplete.",
        );
    });
    map.on("mousemove", (event) => {
      if (!loaded || window.matchMedia("(hover: none)").matches) return;
      if (
        event.originalEvent.target instanceof Element &&
        event.originalEvent.target.closest(".district-preview")
      )
        return;
      const name = map.queryRenderedFeatures(event.point, {
        layers: ["district-hit"],
      })[0]?.properties?.name as string | undefined;
      if (!name) {
        clearHover();
        return;
      }
      if (name !== hoverId) {
        if (hoverId)
          map.setFeatureState(
            { source: "districts", id: hoverId },
            { hover: false },
          );
        hoverId = name;
        map.setFeatureState({ source: "districts", id: name }, { hover: true });
        setHovered(name);
      }
      map.getCanvas().style.cursor = "pointer";
      popup.setLngLat(event.lngLat).addTo(map);
    });
    map.on("click", (event) => {
      if (!loaded) return;
      const name = map.queryRenderedFeatures(event.point, {
        layers: ["district-hit"],
      })[0]?.properties?.name as string | undefined;
      if (name) {
        if (clickRef.current) clickRef.current(name);
        else setSelected(name);
        clearHover();
      }
    });
    const canvas = map.getCanvas();
    canvas.addEventListener("mouseleave", onCanvasLeave);
    let fitted =
      container.current.clientWidth > 0 && container.current.clientHeight > 0;
    const observer = new ResizeObserver(() => {
      // A hidden mobile tab has no viewport; fit it once it first becomes visible.
      if (!container.current?.clientWidth || !container.current.clientHeight)
        return;
      map.resize();
      if (!fitted) {
        map.fitBounds(
          [
            [-0.39, 51.4],
            [0.16, 51.65],
          ],
          { padding: 22, duration: 0 },
        );
        fitted = true;
      }
    });
    observer.observe(container.current);
    return () => {
      disposed = true;
      clearTimeout(timeout);
      controller.abort();
      observer.disconnect();
      canvas.removeEventListener("mouseleave", onCanvasLeave);
      popup.getElement()?.removeEventListener("mouseleave", clearHover);
      popup.remove();
      map.remove();
      mapRef.current = null;
      popupRef.current = null;
    };
  }, [attempt, popupNode]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !selected) return;
    map.setFeatureState(
      { source: "districts", id: selected },
      { selected: true },
    );
    return () => {
      if (map.getSource("districts"))
        map.setFeatureState(
          { source: "districts", id: selected },
          { selected: false },
        );
    };
  }, [selected, ready]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    return syncRouteMapLayers(
      map,
      routeLayers,
      visibleRouteIds,
      planningGroups,
      showZones,
      districts,
      coverage,
    );
  }, [
    ready,
    routeLayers,
    visibleRouteIds,
    planningGroups,
    showZones,
    districts,
    coverage,
  ]);
  useEffect(() => {
    if (!ready || !mapRef.current) return;
    syncDistrictLabels(
      mapRef.current,
      districts,
      planningGroups,
      coverage,
      routeLayers.filter((r) => visibleRouteIds.includes(r.id)),
      showZones,
      hovered ?? selected,
    );
  }, [
    ready,
    districts,
    planningGroups,
    coverage,
    routeLayers,
    visibleRouteIds,
    showZones,
    hovered,
    selected,
  ]);
  const uncovered = jobs.filter(
    (job) => !districts.includes(districtOf(job.postcode) ?? ""),
  ).length;
  // Keep keyboard and assistive-technology access even if WebGL is unavailable.
  const options = districts.length
    ? districts
    : [
        ...new Set(
          jobs
            .map((j) => districtOf(j.postcode))
            .filter((d): d is string => !!d),
        ),
      ].sort();
  return (
    <section className="panel map-panel">
      <div className="panel-heading">
        <h2>London Postcode Districts</h2>
        <span className="eyebrow">INTERACTIVE MAP</span>
      </div>
      <p className="map-scope">
        {date} · {scopeLabel} · {jobs.length} jobs
      </p>
      <details className="map-layers">
        <summary>Map Layers</summary>
        <div>
          {planningGroups.length > 0 && (
            <small>Gold: working draft. Route colours: saved stops.</small>
          )}
          <label>
            <input
              type="checkbox"
              checked={showZones}
              onChange={(e) => setShowZones(e.target.checked)}
            />
            Postcode zones
          </label>
          {routeLayers
            .filter((r) => r.driverId || r.id === defaultVisibleRouteId)
            .map((route) => (
              <label key={route.id}>
                <input
                  type="checkbox"
                  checked={visibleRouteIds.includes(route.id)}
                  onChange={(e) =>
                    setVisibleRouteIds((ids) =>
                      e.target.checked
                        ? [...ids, route.id]
                        : ids.filter((id) => id !== route.id),
                    )
                  }
                />
                <i
                  className="route-swatch"
                  style={{ background: route.color }}
                />
                {drivers.find((d) => d.id === route.driverId)?.name ??
                  "Unassigned"}{" "}
                · {route.name}
              </label>
            ))}
          {!routeLayers.length && (
            <small>No assigned routes on this date.</small>
          )}
          <small>
            Route layers show all non-cancelled route stops for this date,
            independently of table filters. Pins and road lines require verified
            geographic data.
          </small>
        </div>
      </details>
      <div className="map-stage">
        <div
          ref={container}
          className="interactive-map"
          role="region"
          aria-label="Interactive London postcode district map"
        />
        {!ready && !error && (
          <div className="map-loading" role="status">
            Loading London map…
          </div>
        )}
        {error && (
          <div className="map-error" role="status">
            {error}{" "}
            <button onClick={() => setAttempt((n) => n + 1)}>Retry map</button>
          </div>
        )}
      </div>
      <div className="district-controls">
        <label>
          District details
          <select
            aria-label="Select postcode district"
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
            }}
          >
            <option value="">Select a district…</option>
            {options.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <button onClick={() => setSelected("")} disabled={!selected}>
          Clear selection
        </button>
      </div>
      {selected && onDistrictClick && (
        <button
          className="gold-button"
          onClick={() => onDistrictClick(selected)}
        >
          Choose / remove {selected}
        </button>
      )}
      {selected ? (
        <div
          className="selected-district"
          role="region"
          aria-label="Selected district details"
          aria-live="polite"
        >
          <DistrictDetails jobs={jobs} district={selected} date={date} />
          {onOpenPlanner && (
            <button
              className="gold-button open-planner"
              onClick={() => onOpenPlanner(selected)}
            >
              {districtActionLabel} · {selected}
            </button>
          )}
        </div>
      ) : (
        <p className="map-help">
          Hover to preview · Click or tap a district · Or choose a district
          above.
        </p>
      )}
      {ready && uncovered > 0 && (
        <p className="coverage-note">
          {uncovered} filtered job(s) outside this boundary coverage. All remain
          in the table.
        </p>
      )}
      <p className="map-caption">
        Community boundaries · Approximate, not authoritative{" "}
        <a
          href="https://github.com/missinglink/uk-postcode-polygons"
          target="_blank"
          rel="noreferrer"
        >
          Source & licence
        </a>
      </p>
      {hovered &&
        createPortal(
          <DistrictDetails jobs={jobs} district={hovered} date={date} />,
          popupNode,
        )}
    </section>
  );
}
