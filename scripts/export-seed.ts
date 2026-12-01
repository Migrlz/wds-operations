import { writeFileSync } from "node:fs";
import { createWorkspaceState, workspaceReducer } from "../src/workspaceState";
import { drivers } from "../src/data";
import { catalogueCustomers } from "../src/catalogue";
import type { RequestInput } from "../src/requestModels";
let state = createWorkspaceState();
const at = "SEED_TIME",
  date = "LONDON_TODAY";
// Generated fictional fixtures, never a database export. Reducer validation needs a real date.
const workingDate = "2026-12-01";
state.jobs = state.jobs.map((job) => ({ ...job, date: workingDate }));
state.breweryProducts.push({
  id: "alder-amber",
  customerId: "alder",
  name: "Amber Ale",
  category: "Beer",
  options: [
    {
      id: "amber-case",
      label: "Cases of 24 cans",
      unit: "cases",
      packaging: {
        format: "Cans",
        size: "24 × 330ml",
        verification: "Unverified",
      },
    },
  ],
});
const submit = (input: Omit<RequestInput, "date" | "at">) => {
  state = workspaceReducer(state, {
    type: "submitRequest",
    input: { ...input, date: workingDate, at },
  });
  state = workspaceReducer(state, {
    type: "reviewRequest",
    id: input.id,
    status: "Accepted",
    at,
  });
};
submit({
  id: "demo-lantern",
  breweryId: "alder",
  type: "Delivery",
  destinationName: "The Lantern House",
  address: "12 Example Lane, Shoreditch",
  postcode: "E1 6AN",
  notes: "Use the side entrance. Ask for the duty manager after 10 AM.",
  lines: [
    {
      id: "amber",
      productId: "alder-amber",
      optionId: "amber-case",
      quantity: 6,
    },
    {
      id: "pale",
      productId: "alder-pale-packaged",
      optionId: "alder-pale-keg",
      quantity: 4,
    },
  ],
});
submit({
  id: "demo-canal",
  breweryId: "alder",
  type: "Collection",
  destinationName: "Canal Taproom",
  address: "8 Demo Mews, Paddington",
  postcode: "W2 1AB",
  collectionDescription: "8 empty 30L kegs beside the rear service entrance.",
  lines: [],
});
state = workspaceReducer(state, {
  type: "addJob",
  job: {
    id: "demo-harbour",
    date: workingDate,
    customer: { id: "canal", name: "Canal Works" },
    address: "Harbour Kitchen, 16 Sample Street, Islington",
    postcode: "N1 2AB",
    type: "Delivery",
    driverId: "",
    status: "Pending",
    charge: 42.5,
    notes: "Additional afternoon delivery. Sample order only.",
  },
});
state = workspaceReducer(state, {
  type: "commitRoute",
  id: "demo-east-west",
  date: workingDate,
  driverId: "d2",
  name: "East & West dispatch",
  jobIds: [
    "request-job-demo-lantern",
    "job-0",
    "request-job-demo-canal",
    "job-7",
    "job-3",
    "demo-harbour",
  ],
});
state = workspaceReducer(state, {
  type: "cancel",
  jobId: "job-7",
  reason: "Destination requested a different date.",
  at,
});
if (
  state.requests.length !== 2 ||
  state.routes.length !== 1 ||
  state.routes[0].stops.length !== 5
)
  throw Error("Fictional seed workflow failed");
writeFileSync(
  "backend/seed/seed.json",
  JSON.stringify(
    {
      ...state,
      jobs: state.jobs.map((job) => ({ ...job, date })),
      requests: state.requests.map((request) => ({ ...request, date })),
      routes: state.routes.map((route) => ({ ...route, date })),
      breweries: catalogueCustomers,
      customerAliases: state.jobs
        .filter((j) => /^c\d+$/.test(j.customer.id))
        .map((job) => ({
          id: job.customer.id,
          breweryId: catalogueCustomers.find(
            (b) => b.name === job.customer.name,
          )!.id,
        })),
      drivers: drivers.map((driver) => ({ ...driver, active: true })),
    },
    null,
    2,
  ) + "\n",
);
