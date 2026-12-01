import type { FeatureCollection, Point, LineString } from "geojson";
import type { Map, ExpressionSpecification } from "maplibre-gl";
import type { Job } from "./data";
import type { Route } from "./routeModels";
import { jobsOnRoute, postcodeMatches } from "./routeUtils";
import { districtOf } from "./jobQueries";
import { warehouse } from "./warehouse";
export interface RouteMapView {
  id: string;
  name: string;
  driverId: string;
  color: string;
  districts: string[];
  geography: FeatureCollection<Point | LineString>;
}
const validCoordinate = (longitude: number, latitude: number) =>
  Number.isFinite(longitude) &&
  Number.isFinite(latitude) &&
  longitude >= -180 &&
  longitude <= 180 &&
  latitude >= -90 &&
  latitude <= 90;
export function routeMapViews(routes: Route[], jobs: Job[]): RouteMapView[] {
  return routes.map((route) => {
    const stops = jobsOnRoute(route, jobs);
    const features: FeatureCollection<Point | LineString>["features"] =
      stops.flatMap((job, index) =>
        job.location?.verified &&
        job.location.source &&
        validCoordinate(job.location.longitude, job.location.latitude)
          ? [
              {
                type: "Feature" as const,
                geometry: {
                  type: "Point" as const,
                  coordinates: [job.location.longitude, job.location.latitude],
                },
                properties: { jobId: job.id, number: index + 1 },
              },
            ]
          : [],
      );
    const road = route.roadRoute;
    if (
      warehouse.verified &&
      warehouse.address &&
      road?.verified &&
      road.provider &&
      road.warehouseAddress === warehouse.address &&
      JSON.stringify(road.orderedJobIds) ===
        JSON.stringify(stops.map((j) => j.id)) &&
      stops.every((j) => j.location?.verified) &&
      road.geometry.geometry.type === "LineString" &&
      road.geometry.geometry.coordinates.length >= 2 &&
      road.geometry.geometry.coordinates.every(([lon, lat]) =>
        validCoordinate(lon, lat),
      )
    )
      features.push(road.geometry);
    return {
      id: route.id,
      name: route.name,
      driverId: route.driverId,
      color: route.color,
      districts: [
        ...new Set(
          stops
            .map((j) => districtOf(j.postcode))
            .filter((d): d is string => !!d),
        ),
      ],
      geography: { type: "FeatureCollection", features },
    };
  });
}
export function syncRouteMapLayers(
  map: Map,
  views: RouteMapView[],
  visibleIds: string[],
  groups: string[],
  showZones: boolean,
  districts: string[],
  coverage?: Record<string, string>,
) {
  const ids: string[] = [];
  const sources: string[] = [];
  for (const id of ["district-fill", "district-line", "district-label"])
    if (map.getLayer(id))
      map.setLayoutProperty(id, "visibility", showZones ? "visible" : "none");
  if (coverage && showZones) {
    for (const [state, color] of [
      ["Unassigned", "#b59c65"],
      ["Partially assigned", "#b98758"],
      ["Fully assigned", "#598f7e"],
    ]) {
      const names = Object.keys(coverage).filter((d) => coverage[d] === state);
      const id = "coverage-" + state.replaceAll(" ", "-");
      map.addLayer(
        {
          id,
          type: "fill",
          source: "districts",
          filter: ["in", ["get", "name"], ["literal", names]],
          paint: { "fill-color": color, "fill-opacity": 0.16 },
        },
        "district-line",
      );
      ids.push(id);
    }
  }
  for (const view of views.filter((v) => visibleIds.includes(v.id))) {
    const prefix = "route-" + view.id;
    const source = prefix + "-geometry";
    const filter: ["in", ["get", "name"], ["literal", string[]]] = [
      "in",
      ["get", "name"],
      ["literal", view.districts],
    ];
    map.addLayer(
      {
        id: prefix + "-zones",
        type: "fill",
        source: "districts",
        filter,
        paint: { "fill-color": view.color, "fill-opacity": 0.2 },
      },
      "district-line",
    );
    ids.push(prefix + "-zones");
    map.addLayer({
      id: prefix + "-borders",
      type: "line",
      source: "districts",
      filter,
      paint: {
        "line-color": view.color,
        "line-width": 2,
        "line-opacity": 0.85,
      },
    });
    ids.push(prefix + "-borders");
    map.addSource(source, { type: "geojson", data: view.geography });
    sources.push(source);
    map.addLayer({
      id: prefix + "-road",
      type: "line",
      source,
      filter: ["==", ["geometry-type"], "LineString"],
      paint: { "line-color": view.color, "line-width": 3 },
    });
    ids.push(prefix + "-road");
    map.addLayer({
      id: prefix + "-stops",
      type: "circle",
      source,
      filter: ["==", ["geometry-type"], "Point"],
      paint: {
        "circle-color": view.color,
        "circle-radius": 10,
        "circle-stroke-color": "#101820",
        "circle-stroke-width": 2,
      },
    });
    ids.push(prefix + "-stops");
    map.addLayer({
      id: prefix + "-numbers",
      type: "symbol",
      source,
      filter: ["==", ["geometry-type"], "Point"],
      layout: {
        "text-field": ["to-string", ["get", "number"]],
        "text-font": ["Noto Sans Regular"],
        "text-size": 11,
      },
      paint: { "text-color": "#080c10" },
    });
    ids.push(prefix + "-numbers");
  }
  const chosen = districts.filter((d) =>
    groups.some((group) => postcodeMatches(group, d)),
  );
  if (chosen.length) {
    const filter: ["in", ["get", "name"], ["literal", string[]]] = [
      "in",
      ["get", "name"],
      ["literal", chosen],
    ];
    map.addLayer(
      {
        id: "planning-zones",
        type: "fill",
        source: "districts",
        filter,
        paint: { "fill-color": "#d8b266", "fill-opacity": 0.24 },
      },
      "district-line",
    );
    ids.push("planning-zones");
    map.addLayer({
      id: "planning-zone-border",
      type: "line",
      source: "districts",
      filter,
      paint: {
        "line-color": "#e6bd70",
        "line-width": 2.5,
        "line-opacity": 1,
      },
    });
    ids.push("planning-zone-border");
  }
  // Polygons/outlines are added dynamically; postcode text stays above them.
  for (const id of ["district-label", "district-focus-label"])
    if (map.getLayer(id)) map.moveLayer(id);
  return () => {
    for (const id of [...ids].reverse())
      if (map.getLayer(id)) map.removeLayer(id);
    for (const id of sources) if (map.getSource(id)) map.removeSource(id);
  };
}

// One symbol owns both postcode text and coverage state. Separate state glyphs
// at the same anchor can displace the postcode through symbol collision.
export function syncDistrictLabels(
  map: Map,
  districts: string[],
  groups: string[],
  coverage: Record<string, string> | undefined,
  visibleRoutes: RouteMapView[],
  showZones: boolean,
  focus?: string,
) {
  const chosen = districts.filter((d) =>
    groups.some((g) => postcodeMatches(g, d)),
  );
  const routed = [...new Set(visibleRoutes.flatMap((r) => r.districts))];
  const covered = Object.keys(coverage ?? {});
  const named = (names: string[]): ExpressionSpecification => [
    "in",
    ["get", "name"],
    ["literal", names],
  ];
  const namesFor = (state: string) =>
    covered.filter((d) => coverage?.[d] === state);
  const text: ExpressionSpecification = [
    "concat",
    ["get", "name"],
    [
      "case",
      named(chosen),
      "\n◆",
      named(namesFor("Partially assigned")),
      "\n◐",
      named(namesFor("Fully assigned")),
      "\n✓",
      named(namesFor("Unassigned")),
      "\n○",
      "",
    ],
  ];
  const priority = [...new Set([...chosen, ...covered, ...routed])];
  for (const id of ["district-label", "district-focus-label"]) {
    if (!map.getLayer(id)) continue;
    map.setLayoutProperty(id, "text-field", text);
    map.moveLayer(id);
  }
  if (map.getLayer("district-label")) {
    map.setLayoutProperty("district-label", "symbol-sort-key", [
      "case",
      named(chosen),
      0,
      named(priority),
      1,
      2,
    ]);
    map.setLayoutProperty(
      "district-label",
      "visibility",
      showZones || chosen.length || routed.length ? "visible" : "none",
    );
    map.setFilter("district-label", [
      "all",
      ["!=", ["get", "name"], focus ?? ""],
      showZones ? ["literal", true] : named([...chosen, ...routed]),
    ]);
  }
  if (map.getLayer("district-focus-label")) {
    map.setFilter("district-focus-label", ["==", ["get", "name"], focus ?? ""]);
    map.setLayoutProperty(
      "district-focus-label",
      "visibility",
      focus ? "visible" : "none",
    );
  }
}
