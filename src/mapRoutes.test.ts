import { it, expect } from "vitest";
import type { Map } from "maplibre-gl";
import { initialJobs } from "./data";
import type { Job } from "./data";
import type { OperationsState } from "./routeModels";
import { operationsReducer as reduce } from "./operations";
import {
  routeMapViews,
  syncRouteMapLayers,
  syncDistrictLabels,
} from "./mapRoutes";
import { MockMap } from "./mapTestMock";
import { postcodeDistricts } from "./postcodeDistricts";
import source from "../assets/maps/london-districts.geojson?raw";
const date = initialJobs[0].date;
function setup() {
  let state: OperationsState = {
    jobs: initialJobs,
    routes: [],
    offRoute: [],
    message: "",
  };
  state = reduce(state, { type: "createRoute", id: "r1", date });
  state = reduce(state, { type: "routeDriver", routeId: "r1", driverId: "d1" });
  return reduce(state, { type: "toggleJob", routeId: "r1", jobId: "job-0" });
}
it("keeps district names synchronized with the authentic source", () => {
  expect([...postcodeDistricts].sort()).toEqual(
    JSON.parse(source)
      .features.map((f: { properties: { name: string } }) => f.properties.name)
      .sort(),
  );
});
it("derives route districts from current stops and removes cancelled stops immediately", () => {
  let state = setup();
  expect(routeMapViews(state.routes, state.jobs)[0].districts).toEqual(["E1"]);
  state = reduce(state, {
    type: "cancel",
    jobId: "job-0",
    reason: "test",
    at: "2026-10-21T10:00:00Z",
  });
  expect(routeMapViews(state.routes, state.jobs)[0].districts).toEqual([]);
});
it("never draws sample addresses or district centroids as precise stops or road routes", () => {
  const state = setup();
  const views = routeMapViews(state.routes, state.jobs);
  expect(views[0].geography.features).toEqual([]);
});
it("includes only verified, finite stop coordinates and keeps off-route jobs out", () => {
  const state = setup();
  const jobs: Job[] = state.jobs.map((j) =>
    j.id === "job-0"
      ? {
          ...j,
          location: {
            longitude: -0.07,
            latitude: 51.52,
            verified: true,
            source: "test verified fixture",
          },
        }
      : j,
  );
  const geometry = routeMapViews(state.routes, jobs)[0].geography;
  expect(geometry.features).toHaveLength(1);
  expect(geometry.features[0].properties?.jobId).toBe("job-0");
  expect(geometry.features[0].geometry.type).toBe("Point");
  expect(
    routeMapViews(
      state.routes,
      jobs.map((j) =>
        j.id === "job-0"
          ? {
              ...j,
              location: {
                longitude: NaN,
                latitude: 51.52,
                verified: true,
                source: "invalid",
              },
            }
          : j,
      ),
    )[0].geography.features,
  ).toEqual([]);
});
it("toggles each route independently, expands WC1 only to real districts, and cleans stale layers", () => {
  const state = setup();
  const first = routeMapViews(state.routes, state.jobs)[0];
  const second = { ...first, id: "r2", name: "Second", districts: ["N1"] };
  const map = new MockMap();
  for (const id of ["district-fill", "district-line", "district-label"])
    map.addLayer({ id });
  const cleanup = syncRouteMapLayers(
    map as unknown as Map,
    [first, second],
    ["r1"],
    ["WC1"],
    false,
    postcodeDistricts,
  );
  expect(map.setLayoutProperty).toHaveBeenCalledWith(
    "district-fill",
    "visibility",
    "none",
  );
  expect(
    map.addLayer.mock.calls.some(([layer]) => layer.id === "route-r1-zones"),
  ).toBe(true);
  expect(
    map.addLayer.mock.calls.some(([layer]) => layer.id === "route-r2-zones"),
  ).toBe(false);
  const planned = map.addLayer.mock.calls.find(
    ([layer]) => layer.id === "planning-zones",
  )?.[0];
  expect(planned).toEqual(
    expect.objectContaining({
      filter: [
        "in",
        ["get", "name"],
        ["literal", expect.arrayContaining(["WC1A", "WC1V", "WC1N"])],
      ],
    }),
  );
  cleanup();
  expect(map.removeLayer).toHaveBeenCalledWith("route-r1-zones");
  expect(map.removeSource).toHaveBeenCalledWith("route-r1-geometry");
});

it("keeps postcode names and coverage in one collision-tested symbol above all overlays", () => {
  const map = new MockMap();
  for (const id of [
    "district-fill",
    "district-line",
    "district-label",
    "district-focus-label",
  ])
    map.addLayer({ id });
  const state = setup();
  const views = routeMapViews(state.routes, state.jobs);
  syncRouteMapLayers(
    map as unknown as Map,
    views,
    ["r1"],
    ["E1"],
    true,
    postcodeDistricts,
    { E1: "Partially assigned", N1: "Fully assigned" },
  );
  expect(
    map.addLayer.mock.calls.some(
      ([l]) => l.id.startsWith("coverage-") && l.id.endsWith("-label"),
    ),
  ).toBe(false);
  const textIndex = map.layerOrder.indexOf("district-label");
  for (const id of [
    "route-r1-zones",
    "route-r1-borders",
    "planning-zones",
    "planning-zone-border",
  ])
    expect(textIndex).toBeGreaterThan(map.layerOrder.indexOf(id));
  expect(map.layerOrder.at(-1)).toBe("district-focus-label");
  syncDistrictLabels(
    map as unknown as Map,
    postcodeDistricts,
    ["E1"],
    { E1: "Partially assigned", N1: "Fully assigned" },
    views,
    true,
    "E1",
  );
  expect(map.setLayoutProperty).toHaveBeenCalledWith(
    "district-label",
    "text-field",
    expect.arrayContaining([["get", "name"]]),
  );
  expect(map.setLayoutProperty).toHaveBeenCalledWith(
    "district-label",
    "symbol-sort-key",
    [
      "case",
      ["in", ["get", "name"], ["literal", ["E1"]]],
      0,
      expect.any(Array),
      1,
      2,
    ],
  );
  expect(map.setFilter).toHaveBeenCalledWith("district-focus-label", [
    "==",
    ["get", "name"],
    "E1",
  ]);
  expect(map.setFilter).toHaveBeenCalledWith(
    "district-label",
    expect.arrayContaining([["!=", ["get", "name"], "E1"]]),
  );
});
it("keeps labels for selected/visible route polygons when background zones are hidden", () => {
  const map = new MockMap();
  for (const id of ["district-label", "district-focus-label"])
    map.addLayer({ id });
  const state = setup();
  const views = routeMapViews(state.routes, state.jobs);
  syncDistrictLabels(
    map as unknown as Map,
    postcodeDistricts,
    ["WC1"],
    { N1: "Fully assigned" },
    views,
    false,
  );
  expect(map.setLayoutProperty).toHaveBeenCalledWith(
    "district-label",
    "visibility",
    "visible",
  );
  expect(map.setFilter).toHaveBeenCalledWith("district-label", [
    "all",
    ["!=", ["get", "name"], ""],
    [
      "in",
      ["get", "name"],
      ["literal", expect.arrayContaining(["WC1V", "E1"])],
    ],
  ]);
  expect(map.setLayoutProperty).toHaveBeenCalledWith(
    "district-focus-label",
    "visibility",
    "none",
  );
});
