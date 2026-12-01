import { describe, it, expect } from "vitest";
import { initialJobs, summarize } from "./data";
import type { Job } from "./data";
import type { OperationsState } from "./routeModels";
import { operationsReducer as reduce } from "./operations";
import {
  routeJobIds,
  routeSummary,
  driverWorkload,
  postcodeMatches,
  resolvedJobs,
  loadTimeline,
} from "./routeUtils";
const date = "2026-10-21";
const a: Job = { ...initialJobs[0], id: "a", date };
const b: Job = {
  ...a,
  id: "b",
  quantity: 4,
  charge: 25,
  status: "Pending",
  driverId: "",
};
const c: Job = { ...initialJobs[4], id: "c", date };
const wc: Job = { ...a, id: "wc", postcode: "WC1V 6AB", quantity: 3 };
const cancelled: Job = { ...a, id: "cancelled", status: "Cancelled" };
const completed: Job = { ...a, id: "completed", status: "Completed" };
function setup() {
  let state: OperationsState = {
    jobs: [a, b, c, wc, cancelled, completed],
    routes: [],
    offRoute: [],
    message: "",
  };
  state = reduce(state, { type: "createRoute", id: "r1", date });
  return state;
}
function add(state: OperationsState, id: string, routeId = "r1") {
  return reduce(state, { type: "toggleJob", routeId, jobId: id });
}
describe("manual route membership", () => {
  it("bulk-adds only eligible deliveries for the postcode and date", () => {
    let state = setup();
    state = {
      ...state,
      jobs: [...state.jobs, { ...a, id: "other-date", date: "2026-10-22" }],
    };
    state = reduce(state, {
      type: "bulk",
      routeId: "r1",
      group: "E1",
      jobType: "Delivery",
    });
    expect(routeJobIds(state.routes[0])).toEqual(["a", "b"]);
    expect(state.jobs).toHaveLength(7);
  });
  it("deselects one job and allows adding it again without duplicates", () => {
    let state = add(add(setup(), "a"), "b");
    state = add(state, "a");
    expect(routeJobIds(state.routes[0])).toEqual(["b"]);
    expect(state.jobs.find((j) => j.id === "a")?.status).toBe("Pending");
    state = add(state, "a");
    expect(routeJobIds(state.routes[0])).toEqual(["b", "a"]);
  });
  it("clears one postcode's membership without affecting other stops or cancelling jobs", () => {
    let state = add(add(add(setup(), "a"), "b"), "wc");
    state = reduce(state, { type: "clearGroup", routeId: "r1", group: "E1" });
    expect(routeJobIds(state.routes[0])).toEqual(["wc"]);
    expect(state.jobs.find((j) => j.id === "a")?.status).toBe("Pending");
  });
  it("groups WC1/EC1 lettered subdivisions without confusing E1 and E10", () => {
    for (const district of ["WC1A", "WC1B", "WC1E", "WC1H", "WC1N", "WC1V"])
      expect(postcodeMatches("WC1", district)).toBe(true);
    for (const district of ["EC1A", "EC1M", "EC1V"])
      expect(postcodeMatches("EC1", district)).toBe(true);
    expect(postcodeMatches("WC1", "WC2A")).toBe(false);
    expect(postcodeMatches("E1", "E10")).toBe(false);
    expect(postcodeMatches("E1", "E1W")).toBe(false);
  });
  it("rejects cancelled/completed jobs even through a direct action", () => {
    const state = add(add(setup(), "cancelled"), "completed");
    expect(routeJobIds(state.routes[0])).toEqual([]);
  });
  it("removes an active job from a route without cancellation or historical charge loss", () => {
    const state = add(add(setup(), "a"), "a");
    const job = state.jobs.find((j) => j.id === "a")!;
    expect(job).toMatchObject({
      status: "Pending",
      driverId: "",
      charge: 85,
      customer: a.customer,
      address: a.address,
    });
    expect(job.cancellation).toBeUndefined();
  });
  it("rejects duplicate route assignment and supports an explicit atomic move", () => {
    let state = add(setup(), "a");
    state = reduce(state, { type: "createRoute", id: "r2", date });
    state = add(state, "a", "r2");
    expect(routeJobIds(state.routes[0])).toEqual(["a"]);
    expect(routeJobIds(state.routes[1])).toEqual([]);
    state = reduce(state, {
      type: "toggleJob",
      routeId: "r2",
      jobId: "a",
      reassign: true,
    });
    expect(routeJobIds(state.routes[0])).toEqual([]);
    expect(routeJobIds(state.routes[1])).toEqual(["a"]);
  });
  it("bulk selection skips another route or off-route assignment instead of silently moving it", () => {
    let state = add(setup(), "a");
    state = reduce(state, { type: "createRoute", id: "r2", date });
    state = reduce(state, {
      type: "bulk",
      routeId: "r2",
      group: "E1",
      jobType: "Delivery",
    });
    expect(routeJobIds(state.routes[1])).toEqual(["b"]);
    expect(state.message).toContain("1 conflicting");
  });
  it("preserves manual order across additions, removals and repeated bulk operations", () => {
    let state = add(add(setup(), "a"), "b");
    state = reduce(state, {
      type: "reorder",
      routeId: "r1",
      jobId: "b",
      beforeJobId: "a",
    });
    state = add(state, "wc");
    state = reduce(state, {
      type: "bulk",
      routeId: "r1",
      group: "E1",
      jobType: "Delivery",
    });
    expect(routeJobIds(state.routes[0])).toEqual(["b", "a", "wc"]);
    state = add(state, "a");
    state = add(state, "a");
    expect(routeJobIds(state.routes[0])).toEqual(["b", "wc", "a"]);
  });
});
describe("cancellation and financial history", () => {
  it.each(["Draft", "Dispatched"] as const)(
    "cancels a job on a %s route atomically",
    (status) => {
      let state = add(setup(), "a");
      state = reduce(state, {
        type: "routeDriver",
        routeId: "r1",
        driverId: "d2",
      });
      state = reduce(state, { type: "routeStatus", routeId: "r1", status });
      const before = state;
      state = reduce(state, {
        type: "cancel",
        jobId: "a",
        at: "2026-10-21T10:00:00Z",
        reason: "Customer cancelled",
      });
      expect(routeJobIds(state.routes[0])).toEqual([]);
      expect(state.routes[0].changedSinceDispatch).toBe(
        status === "Dispatched",
      );
      expect(state.jobs.find((j) => j.id === "a")).toMatchObject({
        customer: a.customer,
        address: a.address,
        date,
        quantity: 24,
        charge: 85,
        status: "Cancelled",
        cancellation: {
          at: "2026-10-21T10:00:00Z",
          reason: "Customer cancelled",
          previousDriverId: "d2",
          previousRouteIds: ["r1"],
        },
      });
      expect(driverWorkload(state, "d2", date).totalStops).toBe(0);
      expect(summarize(state.jobs).estimated).toBe(
        summarize(before.jobs).estimated - 85,
      );
      expect(routeSummary(state.routes[0], state.jobs).totalStops).toBe(0);
      expect(before.routes[0].stops).toHaveLength(1);
    },
  );
  it("prevents ordinary cancellation of completed jobs", () => {
    const state = reduce(setup(), {
      type: "cancel",
      jobId: "completed",
      at: "2026-10-21T10:00:00Z",
      reason: "wrong",
    });
    expect(state.jobs.find((j) => j.id === "completed")?.status).toBe(
      "Completed",
    );
    expect(state.message).toContain("correction workflow");
  });
  it("reopens to Pending without restoring unavailable assignments and keeps cancellation history", () => {
    let state = add(setup(), "a");
    state = reduce(state, {
      type: "cancel",
      jobId: "a",
      at: "2026-10-21T10:00:00Z",
      reason: "Error",
    });
    state = reduce(state, { type: "reopen", jobId: "a" });
    const job = state.jobs.find((j) => j.id === "a")!;
    expect(job.status).toBe("Pending");
    expect(job.driverId).toBe("");
    expect(job.cancellationHistory).toHaveLength(1);
    expect(state.offRoute).toEqual([]);
    expect(routeJobIds(state.routes[0])).toEqual([]);
  });
  it("retains cancelled charges for history while excluding them from expected charges and active metrics", () => {
    const summary = summarize([a, cancelled]);
    expect(summary).toMatchObject({
      total: 2,
      active: 1,
      deliveries: 1,
      collections: 0,
      cancelled: 1,
      estimated: 85,
    });
    expect(cancelled.charge).toBe(85);
  });
});
describe("off-route collections and truthful loads", () => {
  it("assigns a collection independently by date, includes driver workload and charges, excludes route load", () => {
    let state = reduce(setup(), {
      type: "offRoute",
      jobId: "c",
      driverId: "d1",
    });
    expect(state.offRoute[0]).toMatchObject({
      jobId: "c",
      driverId: "d1",
      date,
    });
    expect(resolvedJobs(state).find((j) => j.id === "c")?.driverId).toBe("d1");
    expect(driverWorkload(state, "d1", date).quantities.unspecifiedKegs).toBe(
      16,
    );
    expect(routeSummary(state.routes[0], state.jobs).totalStops).toBe(0);
    expect(summarize(state.jobs).collection).toBe(60);
    expect(loadTimeline(state.routes[0], state.jobs)).toEqual([]);
    state = reduce(state, {
      type: "cancel",
      jobId: "c",
      reason: "Cancelled",
      at: "2026-10-21T11:00:00Z",
    });
    expect(state.offRoute).toEqual([]);
  });
  it("moves a collection between on/off route without duplicate assignment or extra warehouse departure", () => {
    let state = add(setup(), "c");
    const blocked = reduce(state, {
      type: "offRoute",
      jobId: "c",
      driverId: "d1",
    });
    expect(blocked.offRoute).toEqual([]);
    state = reduce(state, {
      type: "offRoute",
      jobId: "c",
      driverId: "d1",
      reassign: true,
    });
    expect(routeJobIds(state.routes[0])).toEqual([]);
    state = reduce(state, {
      type: "toggleJob",
      routeId: "r1",
      jobId: "c",
      reassign: true,
    });
    expect(state.offRoute).toEqual([]);
    expect(routeJobIds(state.routes[0])).toEqual(["c"]);
  });
  it("separates units, reports partial weights and tracks changing onboard quantities", () => {
    let state = setup();
    state = {
      ...state,
      jobs: state.jobs.map((j) =>
        j.id === "a" ? { ...j, estimatedWeightKg: 120 } : j,
      ),
    };
    state = add(add(state, "a"), "c");
    const summary = routeSummary(state.routes[0], state.jobs);
    expect(summary).toMatchObject({
      totalStops: 2,
      weightState: "Partially known",
      knownWeightKg: 120,
      quantities: { cases: 24, unspecifiedKegs: 16, emptyKegs: 0, fullKegs: 0 },
    });
    const timeline = loadTimeline(state.routes[0], state.jobs);
    expect(timeline[0].aboard.cases).toBe(0);
    expect(timeline[1].aboard.unspecifiedKegs).toBe(16);
  });
  it("flags dispatched edits, including reordering, removal and driver changes", () => {
    let state = add(add(setup(), "a"), "b");
    state = reduce(state, {
      type: "routeStatus",
      routeId: "r1",
      status: "Dispatched",
    });
    state = reduce(state, {
      type: "reorder",
      routeId: "r1",
      jobId: "b",
      beforeJobId: "a",
    });
    expect(state.routes[0].changedSinceDispatch).toBe(true);
    state = reduce(state, {
      type: "routeDriver",
      routeId: "r1",
      driverId: "d4",
    });
    expect(resolvedJobs(state).find((j) => j.id === "a")).toMatchObject({
      driverId: "d4",
      status: "Assigned",
    });
  });
});
it("does not flag a dispatched route for unchanged edits, and completion retains job history", () => {
  let state = add(setup(), "a");
  state = reduce(state, { type: "routeDriver", routeId: "r1", driverId: "d1" });
  state = reduce(state, {
    type: "routeStatus",
    routeId: "r1",
    status: "Dispatched",
  });
  state = reduce(state, {
    type: "renameRoute",
    routeId: "r1",
    name: state.routes[0].name,
  });
  state = reduce(state, { type: "routeDriver", routeId: "r1", driverId: "d1" });
  expect(state.routes[0].changedSinceDispatch).toBe(false);
  state = reduce(state, {
    type: "routeStatus",
    routeId: "r1",
    status: "Completed",
  });
  expect(state.jobs.find((j) => j.id === "a")).toMatchObject({
    status: "Completed",
    driverId: "d1",
    charge: 85,
  });
  expect(state.routes[0].stops).toHaveLength(1);
  state = reduce(state, {
    type: "cancel",
    jobId: "a",
    reason: "wrong",
    at: "2026-10-21T10:00:00Z",
  });
  expect(state.jobs.find((j) => j.id === "a")?.status).toBe("Completed");
});
it("keeps off-route unassignment distinct from removal of an on-route stop", () => {
  const state = add(setup(), "a");
  const next = reduce(state, { type: "clearOffRoute", jobId: "a" });
  expect(routeJobIds(next.routes[0])).toEqual(["a"]);
});
it("rejects duplicate job and route identities before they can corrupt selection", () => {
  const state = setup();
  expect(reduce(state, { type: "addJob", job: a }).jobs).toHaveLength(
    state.jobs.length,
  );
  expect(
    reduce(state, { type: "createRoute", id: "r1", date }).routes,
  ).toHaveLength(1);
});
describe("atomic route generation", () => {
  const commit = (
    ids: string[],
    overrides: Partial<
      Extract<
        Parameters<typeof reduce>[1],
        {
          type: "commitRoute";
        }
      >
    > = {},
  ) => ({
    type: "commitRoute" as const,
    id: "generated",
    date,
    driverId: "d1",
    name: "Morning run",
    jobIds: ids,
    ...overrides,
  });
  it("validates all inputs before changing any assignments", () => {
    const state = setup();
    for (const action of [
      commit(["a", "cancelled"]),
      commit(["a", "missing"]),
      commit(["a"], { driverId: "invalid" }),
      commit(["a"], { date: "2035-01-01" }),
      commit([]),
    ]) {
      const next = reduce(state, action);
      expect(next.routes).toEqual(state.routes);
      expect(next.jobs).toEqual(state.jobs);
      expect(next.offRoute).toEqual(state.offRoute);
    }
  });
  it("creates one ordered route atomically, rejects duplicate creation and preserves quotes", () => {
    const state = setup();
    const next = reduce(state, commit(["b", "a", "b"]));
    const route = next.routes.find((r) => r.id === "generated")!;
    expect(routeJobIds(route)).toEqual(["b", "a"]);
    expect(route.driverId).toBe("d1");
    expect(routeSummary(route, next.jobs).quantities.cases).toBe(28);
    expect(summarize(next.jobs).estimated).toBe(
      summarize(state.jobs).estimated,
    );
    expect(reduce(next, commit(["a"])).routes).toEqual(next.routes);
  });
  it("edits the same route, releases removed jobs, retains stable stops and flags dispatch", () => {
    let state = reduce(setup(), commit(["a", "b"]));
    const stop = state.routes.find((r) => r.id === "generated")!.stops[1];
    state = reduce(state, {
      type: "routeStatus",
      routeId: "generated",
      status: "Dispatched",
    });
    state = reduce(
      state,
      commit(["b"], { editing: true, driverId: "d2", name: "Edited run" }),
    );
    const route = state.routes.find((r) => r.id === "generated")!;
    expect(state.routes).toHaveLength(2);
    expect(route.stops).toEqual([stop]);
    expect(route.changedSinceDispatch).toBe(true);
    expect(route.driverId).toBe("d2");
    expect(routeForJobForTest(state, "a")).toBeUndefined();
    expect(state.jobs.find((j) => j.id === "a")!.driverId).toBe("");
  });
  it("requires explicit approval for every conflicting route or off-route assignment", () => {
    let state = add(setup(), "a");
    state = reduce(state, { type: "offRoute", jobId: "c", driverId: "d2" });
    expect(reduce(state, commit(["a", "c"])).routes).toEqual(state.routes);
    expect(
      reduce(state, commit(["a", "c"], { reassignIds: ["a"] })).routes,
    ).toEqual(state.routes);
    const next = reduce(state, commit(["a", "c"], { reassignIds: ["a", "c"] }));
    expect(next.offRoute).toHaveLength(0);
    expect(next.routes.find((r) => r.id === "r1")!.stops).toHaveLength(0);
    expect(next.routes.find((r) => r.id === "generated")!.stops).toHaveLength(
      2,
    );
  });
  it("rejects editing missing or completed routes and treats unchanged saves as unchanged", () => {
    const state = reduce(setup(), commit(["a"]));
    const unchanged = reduce(state, commit(["a"], { editing: true }));
    expect(unchanged.routes).toBe(state.routes);
    expect(
      reduce(state, commit(["a"], { id: "missing", editing: true })).routes,
    ).toEqual(state.routes);
    const completed = reduce(state, {
      type: "routeStatus",
      routeId: "generated",
      status: "Completed",
    });
    expect(reduce(completed, commit(["b"], { editing: true })).routes).toEqual(
      completed.routes,
    );
  });
});
function routeForJobForTest(state: OperationsState, id: string) {
  return state.routes.find(
    (r) => r.status !== "Completed" && r.stops.some((s) => s.jobId === id),
  );
}
