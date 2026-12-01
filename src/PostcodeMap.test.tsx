import { beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen, act, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MockMap, mockedMapLibre } from "./mapTestMock";
vi.mock("maplibre-gl", () => mockedMapLibre);
import { PostcodeMap } from "./PostcodeMap";
import { initialJobs } from "./data";
import source from "../assets/maps/london-districts.geojson?raw";
const date = initialJobs[0].date;
beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => JSON.parse(source) }),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});
async function load() {
  const map = MockMap.instances.at(-1)!;
  await act(() => map.fire("load"));
  return map;
}
describe("district interactions", () => {
  it("selects on polygon click, persists through hover and clears accessibly", async () => {
    render(<PostcodeMap jobs={initialJobs} date={date} />);
    const map = await load();
    expect(map.addSource).toHaveBeenCalledWith(
      "districts",
      expect.objectContaining({ promoteId: "name" }),
    );
    await act(() => map.fire("click"));
    const panel = screen.getByRole("region", {
      name: "Selected district details",
    });
    expect(within(panel).getByText("Alder Brewery")).toBeInTheDocument();
    expect(map.setFeatureState).toHaveBeenCalledWith(
      { source: "districts", id: "E1" },
      { selected: true },
    );
    map.hit = "N1";
    await act(() => map.fire("mousemove"));
    expect(within(panel).getByText("Alder Brewery")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Clear selection" }),
    );
    expect(
      screen.queryByRole("region", { name: "Selected district details" }),
    ).not.toBeInTheDocument();
  });
  it("supports keyboard/mobile selector, empty districts and live data/date changes", async () => {
    const { rerender } = render(<PostcodeMap jobs={initialJobs} date={date} />);
    await load();
    const select = screen.getByRole("combobox", {
      name: "Select postcode district",
    });
    await userEvent.selectOptions(select, "NW10");
    expect(
      screen.getByText("No jobs scheduled for this district."),
    ).toBeInTheDocument();
    const extra = {
      ...initialJobs[0],
      id: "extra",
      postcode: "NW10 7AA",
      quantity: 3,
    };
    rerender(<PostcodeMap jobs={[...initialJobs, extra]} date={date} />);
    const panel = screen.getByRole("region", {
      name: "Selected district details",
    });
    expect(within(panel).getByText("Delivery · 3 cases")).toBeInTheDocument();
    rerender(<PostcodeMap jobs={[]} date="2026-10-22" />);
    expect(
      within(panel).getByText("No jobs scheduled for this district."),
    ).toBeInTheDocument();
    expect(MockMap.instances.at(-1)!.remove).not.toHaveBeenCalled();
  });
  it("updates hover only when crossing districts and preserves selected details on touch-style click", async () => {
    render(<PostcodeMap jobs={initialJobs} date={date} />);
    const map = await load();
    await act(() => map.fire("mousemove"));
    await act(() => map.fire("mousemove"));
    expect(
      map.setFeatureState.mock.calls.filter((c) => c[1].hover === true),
    ).toHaveLength(1);
    map.hit = "SE1";
    await act(() => map.fire("click"));
    expect(
      screen.getByRole("region", { name: "Selected district details" }),
    ).toHaveTextContent("Meadow Brewery");
    map.hit = null;
    await act(() => map.fire("mousemove"));
    expect(
      screen.getByRole("region", { name: "Selected district details" }),
    ).toHaveTextContent("Meadow Brewery");
  });
});
it("shows live hover job details and keeps the popup open when entering it", async () => {
  const { rerender } = render(<PostcodeMap jobs={initialJobs} date={date} />);
  const map = await load();
  await act(() => map.fire("mousemove"));
  expect(screen.getByText("Delivery · 24 cases")).toBeInTheDocument();
  const extra = {
    ...initialJobs[0],
    id: "hover-extra",
    type: "Collection" as const,
    quantity: 2,
  };
  rerender(<PostcodeMap jobs={[...initialJobs, extra]} date={date} />);
  expect(screen.getByText("Collection · 2 cases")).toBeInTheDocument();
  const popup = document.querySelector(".district-preview")!;
  await act(async () => {
    map.canvas.dispatchEvent(
      new MouseEvent("mouseleave", { relatedTarget: popup }),
    );
  });
  expect(screen.getByText("Collection · 2 cases")).toBeInTheDocument();
  rerender(<PostcodeMap jobs={[]} date={date} />);
  expect(
    screen.getByText("No jobs scheduled for this district."),
  ).toBeInTheDocument();
});
it("reports a boundary load failure without drawing substitute polygons", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
  render(<PostcodeMap jobs={initialJobs} date={date} />);
  const map = await load();
  expect(screen.getByRole("status")).toHaveTextContent(
    "No substitute geometry is shown",
  );
  expect(map.addSource).not.toHaveBeenCalled();
});
it("uses click selection when hover is unavailable", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  render(<PostcodeMap jobs={initialJobs} date={date} />);
  const map = await load();
  await act(() => map.fire("mousemove"));
  expect(screen.queryByText("Delivery · 24 cases")).not.toBeInTheDocument();
  await act(() => map.fire("click"));
  expect(
    screen.getByRole("region", { name: "Selected district details" }),
  ).toHaveTextContent("Delivery · 24 cases");
});
it("synchronizes dynamic route controls, zone visibility and contextual planner access", async () => {
  const view = {
    id: "layer-test",
    name: "East demo",
    driverId: "d1",
    color: "#d4b36b",
    districts: ["E1"],
    geography: { type: "FeatureCollection" as const, features: [] },
  };
  const open = vi.fn();
  const { rerender } = render(
    <PostcodeMap
      jobs={initialJobs}
      date={date}
      routeLayers={[view]}
      onOpenPlanner={open}
    />,
  );
  const map = await load();
  const user = userEvent.setup();
  await user.click(screen.getByText("Map Layers", { selector: "summary" }));
  await user.click(
    screen.getByRole("checkbox", { name: /Alex Morgan.*East demo/ }),
  );
  expect(map.addLayer).toHaveBeenCalledWith(
    expect.objectContaining({
      id: "route-layer-test-zones",
      filter: ["in", ["get", "name"], ["literal", ["E1"]]],
    }),
    "district-line",
  );
  rerender(
    <PostcodeMap
      jobs={initialJobs}
      date={date}
      routeLayers={[{ ...view, districts: [] }]}
      onOpenPlanner={open}
    />,
  );
  expect(map.removeLayer).toHaveBeenCalledWith("route-layer-test-zones");
  expect(
    map.addLayer.mock.calls
      .filter(([layer]) => layer.id === "route-layer-test-zones")
      .at(-1)?.[0],
  ).toEqual(
    expect.objectContaining({
      filter: ["in", ["get", "name"], ["literal", []]],
    }),
  );
  await user.click(screen.getByRole("checkbox", { name: "Postcode zones" }));
  expect(map.setLayoutProperty).toHaveBeenCalledWith(
    "district-fill",
    "visibility",
    "none",
  );
  await act(() => map.fire("click"));
  await user.click(
    screen.getByRole("button", { name: "Open Route Planner · E1" }),
  );
  expect(open).toHaveBeenCalledWith("E1");
});
it("uses the current district click action without recreating the map", async () => {
  const first = vi.fn(),
    second = vi.fn();
  const { rerender } = render(
    <PostcodeMap jobs={initialJobs} date={date} onDistrictClick={first} />,
  );
  const map = await load();
  await act(() => map.fire("click"));
  expect(first).toHaveBeenCalledWith("E1");
  expect(
    screen.queryByRole("region", { name: "Selected district details" }),
  ).not.toBeInTheDocument();
  rerender(
    <PostcodeMap jobs={initialJobs} date={date} onDistrictClick={second} />,
  );
  map.hit = "N1";
  await act(() => map.fire("click"));
  expect(second).toHaveBeenCalledWith("N1");
  expect(map.remove).not.toHaveBeenCalled();
});
it("allows table-controlled visibility and renders real coverage layers", async () => {
  const onChange = vi.fn();
  const views = [
    {
      id: "r1",
      name: "Test route",
      driverId: "d1",
      color: "#d8b266",
      districts: ["E1"],
      geography: { type: "FeatureCollection" as const, features: [] },
    },
  ];
  const { rerender } = render(
    <PostcodeMap
      jobs={initialJobs}
      date={date}
      routeLayers={views}
      visibleRouteIds={[]}
      onVisibleRouteIdsChange={onChange}
      planningGroups={["E1"]}
      coverage={{ E1: "Partially assigned", N1: "Unassigned" }}
    />,
  );
  const map = await load();
  expect(map.addLayer).toHaveBeenCalledWith(
    expect.objectContaining({
      id: "coverage-Partially-assigned",
      source: "districts",
    }),
    "district-line",
  );
  expect(map.addLayer).not.toHaveBeenCalledWith(
    expect.objectContaining({ id: "route-r1-zones" }),
    "district-line",
  );
  rerender(
    <PostcodeMap
      jobs={initialJobs}
      date={date}
      routeLayers={views}
      visibleRouteIds={["r1"]}
      onVisibleRouteIdsChange={onChange}
    />,
  );
  expect(map.addLayer).toHaveBeenCalledWith(
    expect.objectContaining({ id: "route-r1-zones" }),
    "district-line",
  );
});

it("fits a map initialized in a hidden tab once visible and ignores zero-sized resizes", async () => {
  let resizeCallback: () => void = () => {};
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resizeCallback = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  render(<PostcodeMap jobs={initialJobs} date={date} />);
  const map = await load();
  const fitBounds = vi.fn();
  Object.assign(map, { fitBounds });
  const container = screen.getByRole("region", {
    name: "Interactive London postcode district map",
  });
  let width = 0;
  Object.defineProperty(container, "clientWidth", { get: () => width });
  Object.defineProperty(container, "clientHeight", {
    get: () => (width ? 400 : 0),
  });
  const calls = map.resize.mock.calls.length;
  act(() => resizeCallback());
  expect(map.resize).toHaveBeenCalledTimes(calls);
  width = 600;
  act(() => resizeCallback());
  expect(fitBounds).toHaveBeenCalledTimes(1);
  expect(fitBounds).toHaveBeenCalledWith(
    [
      [-0.39, 51.4],
      [0.16, 51.65],
    ],
    { padding: 22, duration: 0 },
  );
  width = 0;
  act(() => resizeCallback());
  width = 768;
  act(() => resizeCallback());
  expect(fitBounds).toHaveBeenCalledTimes(1);
});

it("keeps postcode text collision-tested and gives only the inspected district an unobscured label", async () => {
  render(
    <PostcodeMap
      jobs={initialJobs}
      date={date}
      planningGroups={["E1"]}
      coverage={{ E1: "Partially assigned", N1: "Fully assigned" }}
    />,
  );
  const map = await load();
  expect(map.options).toEqual(
    expect.objectContaining({ crossSourceCollisions: false }),
  );
  expect(map.addLayer).toHaveBeenCalledWith(
    expect.objectContaining({
      id: "district-label",
      layout: expect.objectContaining({
        "text-allow-overlap": false,
        "text-ignore-placement": false,
      }),
    }),
  );
  expect(map.addLayer).toHaveBeenCalledWith(
    expect.objectContaining({
      id: "district-focus-label",
      source: "district-labels",
      layout: expect.objectContaining({
        "text-allow-overlap": true,
        "text-ignore-placement": true,
      }),
    }),
  );
  map.removeLayer.mockClear();
  await act(() => map.fire("mousemove"));
  expect(map.setFilter).toHaveBeenLastCalledWith("district-focus-label", [
    "==",
    ["get", "name"],
    "E1",
  ]);
  expect(map.setLayoutProperty).toHaveBeenCalledWith(
    "district-focus-label",
    "visibility",
    "visible",
  );
  expect(map.removeLayer).not.toHaveBeenCalled();
  map.hit = "N1";
  await act(() => map.fire("mousemove"));
  expect(map.setFilter).toHaveBeenLastCalledWith("district-focus-label", [
    "==",
    ["get", "name"],
    "N1",
  ]);
});
