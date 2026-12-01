import { it, expect } from "vitest";
import {
  createWorkspaceState,
  workspaceReducer as reduce,
  requestInputError,
} from "./workspaceState";
import { initialJobs, summarize } from "./data";
import { planningCounts } from "./planningCounts";
import { aggregateCargo } from "./cargo";
import type { RequestInput } from "./requestModels";
const date = "2026-10-27",
  at = "2026-10-27T12:00:00Z";
const input: RequestInput = {
  id: "r1",
  breweryId: "canal",
  type: "Delivery",
  destinationName: "Fictional Demo Pub",
  address: "1 Example Lane",
  postcode: "e16an",
  date,
  notes: "Use side entrance",
  at,
  lines: [
    {
      id: "line1",
      productId: "canal-easy-packaged",
      optionId: "canal-easy-packaged",
      quantity: 4,
    },
    {
      id: "line2",
      productId: "canal-easy-packaged",
      optionId: "canal-easy-keg",
      quantity: 2,
    },
  ],
};
const base = () =>
  createWorkspaceState(initialJobs.map((j) => ({ ...j, date })));
const submitted = () => reduce(base(), { type: "submitRequest", input });
it("keeps new requests separate from jobs, route waiting totals and charge calculations", () => {
  const state = submitted();
  expect(state.requests[0]).toMatchObject({
    status: "New",
    postcode: "E1 6AN",
    brewery: { name: "Canal Works" },
    notes: input.notes,
  });
  expect(state.jobs).toHaveLength(12);
  expect(planningCounts(state, date)).toEqual(planningCounts(base(), date));
  expect(summarize(state.jobs).estimated).toBe(785);
  expect(state.requests[0].items.map((i) => i.quantity)).toEqual([4, 2]);
});
it("accepts exactly once as a pending unassigned job with product snapshots and an unset charge", () => {
  const state = reduce(submitted(), {
    type: "reviewRequest",
    id: "r1",
    status: "Accepted",
    at,
  });
  const job = state.jobs[0];
  expect(job).toMatchObject({
    id: "request-job-r1",
    requestId: "r1",
    status: "Pending",
    driverId: "",
    address: "Fictional Demo Pub, 1 Example Lane",
    notes: input.notes,
  });
  expect(job.charge).toBeUndefined();
  expect(aggregateCargo([job]).quantities).toMatchObject({
    cases: 4,
    unspecifiedKegs: 2,
  });
  expect(summarize(state.jobs)).toMatchObject({ estimated: 785, unpriced: 1 });
  expect(planningCounts(state, date).deliveries.waiting).toBe(
    planningCounts(base(), date).deliveries.waiting + 1,
  );
  const again = reduce(state, {
    type: "reviewRequest",
    id: "r1",
    status: "Accepted",
    at,
  });
  expect(again.jobs).toBe(state.jobs);
  expect(again.requests[0].history).toHaveLength(2);
  expect(again.jobs.filter((j) => j.requestId === "r1")).toHaveLength(1);
});
it("enforces changes/rejection transitions with history, then allows a brewery revision for review", () => {
  let state = reduce(submitted(), {
    type: "reviewRequest",
    id: "r1",
    status: "Changes requested",
    at,
    note: "Confirm destination instructions",
  });
  expect(state.requests[0].status).toBe("Changes requested");
  expect(state.jobs).toHaveLength(12);
  state = reduce(state, {
    type: "reviewRequest",
    id: "r1",
    status: "Accepted",
    at,
  });
  expect(state.requests[0].status).toBe("Changes requested");
  state = reduce(state, {
    type: "submitRequest",
    input: { ...input, notes: "Confirmed: side entrance" },
    resubmit: true,
  });
  expect(state.requests[0].history.map((h) => h.status)).toEqual([
    "New",
    "Changes requested",
    "New",
  ]);
  state = reduce(state, {
    type: "reviewRequest",
    id: "r1",
    status: "Rejected",
    at,
    note: "Demo request cannot be serviced",
  });
  expect(state.requests[0].history.at(-1)?.note).toBe(
    "Demo request cannot be serviced",
  );
  expect(state.jobs).toHaveLength(12);
  expect(
    reduce(state, { type: "reviewRequest", id: "r1", status: "Accepted", at })
      .jobs,
  ).toHaveLength(12);
});
it("validates full postcodes, calendar dates, quantities and brewery-owned catalogue options", () => {
  const products = base().breweryProducts;
  expect(requestInputError({ ...input, postcode: "E1" }, products)).toContain(
    "full UK postcode",
  );
  expect(
    requestInputError({ ...input, date: "2026-02-30" }, products),
  ).toContain("valid requested date");
  expect(requestInputError({ ...input, lines: [] }, products)).toContain(
    "product line",
  );
  expect(
    requestInputError(
      { ...input, lines: [{ ...input.lines[0], quantity: 0 }] },
      products,
    ),
  ).toContain("positive whole");
  expect(
    requestInputError({ ...input, breweryId: "citrus" }, products),
  ).toContain("this brewery");
  expect(
    requestInputError(
      { ...input, lines: [{ ...input.lines[0], optionId: "alder-pale-keg" }] },
      products,
    ),
  ).toContain("this brewery");
});
it("does not duplicate submission IDs or permit cross-account revisions and catalogue changes", () => {
  let state = submitted();
  state = reduce(state, { type: "submitRequest", input });
  expect(state.requests).toHaveLength(1);
  const product = state.breweryProducts.find(
    (p) => p.customerId === "canal",
  )!;
  const updated = reduce(state, {
    type: "saveBreweryProduct",
    breweryId: "citrus",
    product: { ...product, name: "Wrong owner" },
  });
  expect(updated.breweryProducts).toBe(state.breweryProducts);
  state = reduce(state, {
    type: "reviewRequest",
    id: "r1",
    status: "Changes requested",
    at,
    note: "Revise",
  });
  const cross = reduce(state, {
    type: "submitRequest",
    input: {
      ...input,
      breweryId: "citrus",
      lines: [
        {
          id: "s",
          productId: "citrus-lemonade",
          optionId: "citrus-lemonade",
          quantity: 1,
        },
      ],
    },
    resubmit: true,
  });
  expect(cross.requests[0].brewery.id).toBe("canal");
  expect(cross.requests[0].status).toBe("Changes requested");
});
it("catalogue edits/archive never rewrite submitted product and packaging snapshots", () => {
  let state = submitted();
  const before = structuredClone(state.requests[0].items);
  const product = state.breweryProducts.find(
    (p) => p.customerId === "canal",
  )!;
  state = reduce(state, {
    type: "saveBreweryProduct",
    breweryId: "canal",
    product: {
      ...product,
      name: "User demo edition",
      options: product.options.map((o) => ({
        ...o,
        packaging: { ...o.packaging, size: "User supplied size" },
      })),
    },
  });
  expect(state.requests[0].items).toEqual(before);
  expect(
    state.breweryProducts
      .find((p) => p.id === product.id)
      ?.options.every((o) => o.packaging.verification === "Unverified"),
  ).toBe(true);
  state = reduce(state, {
    type: "archiveBreweryProduct",
    breweryId: "canal",
    id: product.id,
  });
  expect(state.requests[0].items).toEqual(before);
  expect(requestInputError(input, state.breweryProducts)).toContain(
    "this brewery",
  );
  state = reduce(state, {
    type: "reviewRequest",
    id: "r1",
    status: "Accepted",
    at,
  });
  expect(state.jobs[0].items?.[0].description).toContain("Canal Session IPA");
});
it("accepted jobs integrate with unchanged route actions while requests/catalogues survive", () => {
  let state = reduce(submitted(), {
    type: "reviewRequest",
    id: "r1",
    status: "Accepted",
    at,
  });
  state = reduce(state, {
    type: "commitRoute",
    id: "route",
    date,
    driverId: "d1",
    name: "Accepted requests",
    jobIds: [state.jobs[0].id],
  });
  expect(state.routes[0].stops).toHaveLength(1);
  expect(state.requests[0].status).toBe("Accepted");
  expect(state.breweryProducts).toHaveLength(base().breweryProducts.length);
  state = reduce(state, {
    type: "cancel",
    jobId: state.jobs[0].id,
    at,
    reason: "Demo cancellation",
  });
  expect(state.requests[0].status).toBe("Accepted");
  expect(state.jobs[0].status).toBe("Cancelled");
  expect(state.jobs[0].items).toHaveLength(2);
  expect(state.routes[0].stops).toHaveLength(0);
  expect(summarize(state.jobs)).toMatchObject({ estimated: 785, unpriced: 0 });
});
it("Will can enter, clear or explicitly set a zero charge without inventing one on acceptance", () => {
  let state = reduce(submitted(), {
    type: "reviewRequest",
    id: "r1",
    status: "Accepted",
    at,
  });
  const jobId = state.jobs[0].id;
  state = reduce(state, { type: "setJobCharge", jobId, charge: 90 });
  expect(summarize(state.jobs)).toMatchObject({ estimated: 875, unpriced: 0 });
  state = reduce(state, { type: "setJobCharge", jobId, charge: 0 });
  expect(state.jobs[0].charge).toBe(0);
  expect(summarize(state.jobs).unpriced).toBe(0);
  state = reduce(state, { type: "setJobCharge", jobId });
  expect(summarize(state.jobs)).toMatchObject({ estimated: 785, unpriced: 1 });
  expect(reduce(state, { type: "setJobCharge", jobId, charge: -1 }).jobs).toBe(
    state.jobs,
  );
});
