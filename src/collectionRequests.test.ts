import { expect, it } from "vitest";
import {
  createWorkspaceState,
  requestInputError,
  workspaceReducer,
} from "./workspaceState";
import {
  pendingBreweryRequests,
  managementRequests,
  emptyDeliveryFilters,
} from "./deliveryQueries";
import { aggregateCargo, cargoText } from "./cargo";
import { eligibleJobs } from "./routeUtils";
import { breweryDashboard } from "./breweryQueries";
import type { RequestInput } from "./requestModels";
const date = "2035-03-14",
  at = "2035-03-01T12:00:00Z";
const input: RequestInput = {
  id: "c1",
  breweryId: "alder",
  type: "Collection",
  date,
  at,
  address: "1 Fictional Collection Lane",
  postcode: "w26bd",
  notes: "Ring the bell",
  collectionDescription: "8 empty 30L kegs at the back entrance.",
  lines: [],
};
it("permits description-only collections without any catalogue products and never invents cargo records", () => {
  const base = createWorkspaceState([]);
  base.breweryProducts = [];
  expect(requestInputError(input, [])).toBe("");
  const s = workspaceReducer(base, {
    type: "submitRequest",
    input: {
      ...input,
      collectionDescription: "  " + input.collectionDescription + "  ",
    },
  });
  expect(s.requests[0]).toMatchObject({
    type: "Collection",
    status: "New",
    items: [],
    collectionDescription: input.collectionDescription,
    postcode: "W2 6BD",
  });
  expect(s.breweryProducts).toEqual([]);
  expect(s.jobs).toEqual([]);
  expect(
    breweryDashboard(s, "alder", date).counts["Awaiting Review"],
  ).toBe(1);
  expect(
    managementRequests(s.requests, "New Requests", emptyDeliveryFilters),
  ).toHaveLength(1);
  expect(eligibleJobs(s.jobs, "W2", date)).toEqual([]);
});
it("requires meaningful collection information when no product lines exist and keeps delivery validation", () => {
  const products = createWorkspaceState([]).breweryProducts;
  for (const description of [undefined, "", "   ", "kegs", "1234567890123"]) {
    expect(
      requestInputError(
        { ...input, collectionDescription: description },
        products,
      ),
    ).toContain("Describe what needs collecting");
  }
  expect(
    requestInputError(
      { ...input, collectionDescription: "a".repeat(2001) },
      products,
    ),
  ).toContain("2,000");
  expect(requestInputError({ ...input, type: "Delivery" }, products)).toContain(
    "at least one product",
  );
  expect(requestInputError({ ...input, postcode: "W2" }, products)).toContain(
    "full UK postcode",
  );
  expect(
    requestInputError({ ...input, date: "2035-02-30" }, products),
  ).toContain("valid requested date");
});
it("accepts optional structured products with or without a description, validates product ownership and quantities", () => {
  const base = createWorkspaceState([]);
  const line = {
    id: "line1",
    productId: "alder-pale-packaged",
    optionId: "alder-pale-packaged",
    quantity: 5,
  };
  expect(
    requestInputError(
      { ...input, collectionDescription: undefined, lines: [line] },
      base.breweryProducts,
    ),
  ).toBe("");
  expect(
    requestInputError(
      { ...input, lines: [{ ...line, quantity: 0 }] },
      base.breweryProducts,
    ),
  ).toContain("positive whole number");
  expect(
    requestInputError(
      { ...input, breweryId: "citrus", lines: [line] },
      base.breweryProducts,
    ),
  ).toContain("this brewery");
  let s = workspaceReducer(base, {
    type: "submitRequest",
    input: { ...input, lines: [line] },
  });
  s = workspaceReducer(s, {
    type: "reviewRequest",
    id: input.id,
    status: "Accepted",
    at,
  });
  expect(s.jobs[0]).toMatchObject({
    collectionDescription: input.collectionDescription,
    items: [{ quantity: 5, productId: line.productId }],
  });
  expect(aggregateCargo(s.jobs).quantities.cases).toBe(5);
});
it("accepts exactly once into one unpriced operational collection on its requested date without parsing free text as quantities", () => {
  let s = workspaceReducer(createWorkspaceState([]), {
    type: "submitRequest",
    input,
  });
  expect(pendingBreweryRequests(s.requests)).toHaveLength(1);
  s = workspaceReducer(s, {
    type: "reviewRequest",
    id: input.id,
    status: "Accepted",
    at,
  });
  expect(s.jobs).toHaveLength(1);
  expect(s.jobs[0]).toMatchObject({
    type: "Collection",
    date,
    status: "Pending",
    driverId: "",
    collectionDescription: input.collectionDescription,
    items: [],
    notes: input.notes,
  });
  expect(s.jobs[0].charge).toBeUndefined();
  expect(cargoText(s.jobs[0])).toBe(input.collectionDescription);
  expect(aggregateCargo(s.jobs)).toMatchObject({
    unknownCargoJobs: 1,
    knownWeightKg: 0,
    weightState: "Unknown",
  });
  expect(aggregateCargo(s.jobs).quantities.emptyKegs).toBe(0);
  expect(eligibleJobs(s.jobs, "W2", date)).toHaveLength(1);
  expect(eligibleJobs(s.jobs, "W2", "2035-03-15")).toEqual([]);
  expect(pendingBreweryRequests(s.requests)).toEqual([]);
  const repeated = workspaceReducer(s, {
    type: "reviewRequest",
    id: input.id,
    status: "Accepted",
    at,
  });
  expect(repeated.jobs).toBe(s.jobs);
  expect(repeated.requests[0].history).toHaveLength(2);
});
it("counts delivery and collection requests across dates; changes, rejection and acceptance reconcile after resubmission", () => {
  let s = createWorkspaceState([]);
  for (const request of [
    input,
    {
      ...input,
      id: "d1",
      type: "Delivery" as const,
      date: "2036-01-01",
      lines: [
        {
          id: "dline",
          productId: "alder-pale-packaged",
          optionId: "alder-pale-packaged",
          quantity: 2,
        },
      ],
    },
  ])
    s = workspaceReducer(s, { type: "submitRequest", input: request });
  expect(pendingBreweryRequests(s.requests)).toHaveLength(2);
  s = workspaceReducer(s, {
    type: "reviewRequest",
    id: "c1",
    status: "Changes requested",
    note: "Confirm access",
    at,
  });
  expect(pendingBreweryRequests(s.requests)).toHaveLength(1);
  s = workspaceReducer(s, {
    type: "submitRequest",
    input: {
      ...input,
      collectionDescription: "8 empty kegs, side gate confirmed.",
    },
    resubmit: true,
  });
  expect(pendingBreweryRequests(s.requests)).toHaveLength(2);
  expect(
    s.requests.find((r) => r.id === "c1")?.collectionDescription,
  ).toContain("confirmed");
  s = workspaceReducer(s, {
    type: "reviewRequest",
    id: "c1",
    status: "Rejected",
    note: "Demo unavailable",
    at,
  });
  expect(pendingBreweryRequests(s.requests)).toHaveLength(1);
  s = workspaceReducer(s, {
    type: "reviewRequest",
    id: "d1",
    status: "Accepted",
    at,
  });
  expect(pendingBreweryRequests(s.requests)).toHaveLength(0);
  expect(s.jobs).toHaveLength(1);
  expect(s.jobs[0].type).toBe("Delivery");
});

it("cancellation and reopening retain collection description and optional cargo without restoring assignments", () => {
  let s = workspaceReducer(createWorkspaceState([]), {
    type: "submitRequest",
    input,
  });
  s = workspaceReducer(s, {
    type: "reviewRequest",
    id: input.id,
    status: "Accepted",
    at,
  });
  const id = s.jobs[0].id;
  s = workspaceReducer(s, {
    type: "cancel",
    jobId: id,
    reason: "Demo cancelled",
    at,
  });
  expect(s.jobs[0]).toMatchObject({
    status: "Cancelled",
    collectionDescription: input.collectionDescription,
  });
  s = workspaceReducer(s, { type: "reopen", jobId: id });
  expect(s.jobs[0]).toMatchObject({
    status: "Pending",
    driverId: "",
    collectionDescription: input.collectionDescription,
    items: [],
  });
  expect(s.jobs[0].cancellationHistory).toHaveLength(1);
  expect(s.requests[0].status).toBe("Accepted");
});
