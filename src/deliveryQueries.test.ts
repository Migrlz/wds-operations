import { it, expect } from "vitest";
import {
  emptyDeliveryFilters,
  operationalDeliveries,
  managementRequests,
} from "./deliveryQueries";
import { createWorkspaceState, workspaceReducer } from "./workspaceState";
import { initialJobs } from "./data";
const future = {
  ...initialJobs[0],
  id: "future",
  date: "2035-03-14",
  address: "Future Demo Pub",
  status: "Pending" as const,
  driverId: "",
};
it("operational queries include every date and cancelled status by default, with explicit filters and real insertion order", () => {
  const state = createWorkspaceState([future, ...initialJobs]);
  const jobs = operationalDeliveries(state, emptyDeliveryFilters);
  expect(jobs).toHaveLength(13);
  expect(jobs[0].id).toBe("future");
  expect(jobs.some((job) => job.status === "Cancelled")).toBe(true);
  expect(
    operationalDeliveries(state, {
      ...emptyDeliveryFilters,
      date: future.date,
    }),
  ).toEqual([future]);
  expect(
    operationalDeliveries(state, {
      ...emptyDeliveryFilters,
      search: "future demo",
    }),
  ).toEqual([future]);
  expect(
    operationalDeliveries(state, {
      ...emptyDeliveryFilters,
      source: "brewery",
    }),
  ).toEqual([]);
  expect(
    operationalDeliveries(state, {
      ...emptyDeliveryFilters,
      status: "Cancelled",
    }),
  ).toHaveLength(1);
});
it("accepted request approval stays separate from operational cancellation and no unaccepted record becomes a delivery", () => {
  let state = createWorkspaceState();
  state = workspaceReducer(state, {
    type: "submitRequest",
    input: {
      id: "req",
      breweryId: "alder",
      type: "Delivery",
      address: "Demo request address",
      postcode: "W2 6BD",
      date: future.date,
      at: "2026-10-27T12:00:00Z",
      lines: [
        {
          id: "line",
          productId: "alder-pale-packaged",
          optionId: "alder-pale-packaged",
          quantity: 5,
        },
      ],
    },
  });
  expect(operationalDeliveries(state, emptyDeliveryFilters)).toHaveLength(12);
  expect(
    managementRequests(state.requests, "New Requests", emptyDeliveryFilters),
  ).toHaveLength(1);
  state = workspaceReducer(state, {
    type: "reviewRequest",
    id: "req",
    status: "Accepted",
    at: "2026-10-27T12:01:00Z",
  });
  const job = state.jobs[0];
  state = workspaceReducer(state, {
    type: "cancel",
    jobId: job.id,
    reason: "Demo cancellation",
    at: "2026-10-27T12:02:00Z",
  });
  expect(
    managementRequests(state.requests, "Accepted", emptyDeliveryFilters),
  ).toHaveLength(1);
  expect(
    managementRequests(state.requests, "New Requests", emptyDeliveryFilters),
  ).toEqual([]);
  expect(
    operationalDeliveries(state, {
      ...emptyDeliveryFilters,
      source: "brewery",
      status: "Cancelled",
    }),
  ).toHaveLength(1);
  expect(state.jobs.filter((item) => item.requestId === "req")).toHaveLength(1);
});
it("management displays the driver resolved from saved assignments rather than the blank legacy driver field", () => {
  let state = createWorkspaceState([future]);
  state = workspaceReducer(state, {
    type: "commitRoute",
    id: "route",
    date: future.date,
    driverId: "d2",
    name: "Saved route",
    jobIds: [future.id],
  });
  expect(state.jobs[0].driverId).toBe("");
  expect(
    operationalDeliveries(state, {
      ...emptyDeliveryFilters,
      status: "Assigned",
    })[0].driverId,
  ).toBe("d2");
});
