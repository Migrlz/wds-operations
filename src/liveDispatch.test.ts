import { describe, it, expect } from "vitest";
import { initialJobs, summarize, type Job } from "./data";
import { aggregateCargo, jobCargo, cargoText, cargoCount } from "./cargo";
import { productCatalogue, productsForCustomer } from "./catalogue";
import { planningCounts } from "./planningCounts";
import { operationsReducer as reduce } from "./operations";
import { routeSummary } from "./routeUtils";
import type { OperationsState } from "./routeModels";
const date = "2026-10-22";
const base: Job = {
  ...initialJobs[0],
  id: "early",
  date,
  status: "Pending",
  driverId: "",
};
const mixed: Job = {
  ...base,
  quantity: 999,
  estimatedWeightKg: 9999,
  items: [
    {
      id: "cases",
      productId: "canal-easy-packaged",
      quantity: 4,
      unit: "cases",
      weight: { kg: 20, verified: true },
    },
    {
      id: "kegs",
      productId: "canal-easy-keg",
      quantity: 2,
      unit: "kegs",
      contents: "Full",
      weight: { kg: 50, verified: false },
    },
    { id: "custom", description: "Return crates", quantity: 3, unit: "boxes" },
    { id: "units", description: "Loose bottles", quantity: 6, unit: "units" },
  ],
};
const empty = (): OperationsState => ({
  jobs: [mixed],
  routes: [],
  offRoute: [],
  message: "",
});
const commit = (
  state: OperationsState,
  id: string,
  jobIds: string[],
  editing = false,
) =>
  reduce(state, {
    type: "commitRoute",
    id,
    editing,
    date,
    driverId: "d1",
    name: "Live route",
    jobIds,
  });
describe("catalogue and authoritative cargo", () => {
  it("has stable internal IDs and keeps Citrus Press exclusively bottled soft drinks", () => {
    expect(productCatalogue).toHaveLength(10);
    expect(new Set(productCatalogue.map((p) => p.id)).size).toBe(10);
    expect(productsForCustomer(" citrus press ")).toHaveLength(2);
    expect(
      productsForCustomer("Citrus Press").every(
        (p) => p.category === "Soft drink" && p.packaging.format === "Bottles",
      ),
    ).toBe(true);
    expect(productsForCustomer("Unknown brewery")).toEqual([]);
    expect(
      productCatalogue
        .filter((p) => p.packaging.size === "30L")
        .every((p) => p.packaging.verification === "Unverified"),
    ).toBe(true);
  });
  it("counts product lines once, preserves distinct units, and treats verified weight as the entire line total", () => {
    const s = jobCargo(mixed);
    expect(s.quantities).toMatchObject({
      cases: 4,
      fullKegs: 2,
      boxes: 3,
      individualUnits: 6,
    });
    expect(s.knownWeightKg).toBe(20);
    expect(s.weightState).toBe("Partially known");
    expect(cargoText(mixed)).toBe(
      "4 cases · 3 boxes · 2 kegs · 6 individual units",
    );
  });
  it("distinguishes unknown cargo and weight from zero and preserves legacy quantities", () => {
    const urgent = { ...base, quantity: undefined, load: undefined };
    expect(jobCargo(urgent)).toMatchObject({
      unknownCargo: true,
      weightState: "Unknown",
    });
    const summary = aggregateCargo([mixed, urgent]);
    expect(summary.unknownCargoJobs).toBe(1);
    expect(summary.quantities.cases).toBe(4);
    expect(cargoCount(4, 1)).toBe("4 known + unknown");
    expect(cargoCount(0, 1)).toBe("Unknown");
    expect(jobCargo(base).quantities.cases).toBe(24);
    expect(summarize(initialJobs).estimated).toBe(785);
  });
  it("handles full, empty and unspecified containers without inferring contents", () => {
    const job: Job = {
      ...base,
      items: [
        { id: "a", quantity: 3, unit: "kegs", contents: "Empty" },
        { id: "b", quantity: 2, unit: "pallets", contents: "Empty" },
        { id: "c", quantity: 1, unit: "pallets" },
      ],
    };
    expect(jobCargo(job).quantities).toMatchObject({
      emptyKegs: 3,
      emptyPallets: 2,
      unspecifiedPallets: 1,
      fullPallets: 0,
    });
    expect(jobCargo(job).weightState).toBe("Unknown");
    expect(
      jobCargo({
        ...base,
        items: [
          {
            id: "w",
            quantity: 2,
            unit: "cases",
            weight: { kg: 10, verified: true },
          },
        ],
      }),
    ).toMatchObject({ weightState: "Known", knownWeightKg: 10 });
  });
});
describe("live planning preserves saved route decisions", () => {
  it("adds late jobs to waiting work without changing existing stops or cargo until explicit save", () => {
    let state = commit(empty(), "r1", [mixed.id]);
    const saved = state.routes[0];
    const late: Job = {
      ...base,
      id: "late",
      postcode: "NW10 7AA",
      quantity: undefined,
      load: undefined,
    };
    state = reduce(state, { type: "addJob", job: late });
    expect(state.routes[0]).toBe(saved);
    expect(routeSummary(saved, state.jobs).quantities.cases).toBe(4);
    expect(planningCounts(state, date)).toMatchObject({
      deliveries: { total: 2, assigned: 1, waiting: 1 },
      waitingJobIds: ["late"],
    });
    const savedStopId = saved.stops[0].id;
    state = commit(state, "r1", [mixed.id, late.id], true);
    expect(state.routes[0].stops.map((s) => s.jobId)).toEqual([
      mixed.id,
      late.id,
    ]);
    expect(state.routes[0].stops[0].id).toBe(savedStopId);
    expect(routeSummary(state.routes[0], state.jobs).unknownCargoJobs).toBe(1);
    expect(planningCounts(state, date).deliveries.waiting).toBe(0);
    state = commit(state, "r2", [late.id]);
    expect(state.routes).toHaveLength(1);
  });
  it("allows another route for the same driver while excluding other dates, completed and cancelled jobs", () => {
    let state = commit(empty(), "r1", [mixed.id]);
    state = {
      ...state,
      jobs: [
        ...state.jobs,
        { ...base, id: "second" },
        { ...base, id: "tomorrow", date: "2026-10-23" },
        { ...base, id: "cancelled", status: "Cancelled" },
        { ...base, id: "done", status: "Completed" },
      ],
    };
    expect(planningCounts(state, date).deliveries.waiting).toBe(1);
    state = commit(state, "r2", ["second"]);
    expect(state.routes).toHaveLength(2);
    expect(state.routes.every((r) => r.driverId === "d1")).toBe(true);
  });
  it("keeps direct driver assignments waiting for a route and accounts for off-route collections separately", () => {
    const state: OperationsState = {
      ...empty(),
      jobs: [
        { ...base, status: "Assigned", driverId: "d1" },
        { ...base, id: "collection", type: "Collection" },
      ],
      offRoute: [{ id: "off", jobId: "collection", date, driverId: "d1" }],
    };
    expect(planningCounts(state, date)).toMatchObject({
      deliveries: { assigned: 0, waiting: 1 },
      collections: { offRoute: 1, waiting: 0 },
      waitingJobIds: [base.id],
    });
  });
  it("cancellation retains product history and charges, removes active assignments and flags dispatched changes", () => {
    let state = commit(empty(), "r1", [mixed.id]);
    state = {
      ...state,
      routes: state.routes.map((r) => ({ ...r, status: "Dispatched" })),
    };
    state = reduce(state, {
      type: "cancel",
      jobId: mixed.id,
      at: "2026-10-22T12:00:00Z",
      reason: "Demo cancellation",
    });
    expect(state.jobs[0].items).toEqual(mixed.items);
    expect(state.jobs[0].charge).toBe(mixed.charge);
    expect(state.routes[0].stops).toHaveLength(0);
    expect(state.routes[0].changedSinceDispatch).toBe(true);
    expect(summarize(state.jobs).estimated).toBe(0);
    expect(aggregateCargo(state.jobs).totalStops).toBe(0);
    expect(planningCounts(state, date).waitingJobIds).toEqual([]);
    state = reduce(state, { type: "reopen", jobId: mixed.id });
    expect(state.jobs[0]).toMatchObject({
      status: "Pending",
      driverId: "",
      items: mixed.items,
      charge: mixed.charge,
    });
    expect(planningCounts(state, date).deliveries.waiting).toBe(1);
    expect(state.routes[0].stops).toHaveLength(0);
  });
});

