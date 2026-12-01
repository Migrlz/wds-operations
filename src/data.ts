import type { JobLineItem } from "./productModels";
import type {
  CancellationDetails,
  LoadQuantities,
  VerifiedLocation,
} from "./routeModels";
import { localDateKey } from "./jobQueries";
export type Status = "Pending" | "Assigned" | "Completed" | "Cancelled";
export interface Customer {
  id: string;
  name: string;
}
export interface Driver {
  version?: number;
  id: string;
  name: string;
  area: string;
}
export interface Job {
  version?: number;
  id: string;
  date: string;
  customer: Customer;
  address: string;
  postcode: string;
  type: "Delivery" | "Collection";
  quantity?: number;
  load?: "Cases" | "Kegs" | "Pallets";
  items?: JobLineItem[];
  notes?: string;
  driverId: string;
  charge?: number;
  requestId?: string;
  collectionDescription?: string;
  status: Status;
  cancellation?: CancellationDetails;
  cancellationHistory?: CancellationDetails[];
  loadQuantities?: Partial<LoadQuantities>;
  estimatedWeightKg?: number;
  location?: VerifiedLocation;
}
export const drivers: Driver[] = [
  { id: "d1", name: "Alex Morgan", area: "North & North West" },
  { id: "d2", name: "Jamie Clarke", area: "West & Central" },
  { id: "d3", name: "Sam Bennett", area: "East & South East" },
  { id: "d4", name: "Taylor Reed", area: "South West" },
];
export const statuses: Status[] = [
  "Pending",
  "Assigned",
  "Completed",
  "Cancelled",
];
const records: [
  string,
  string,
  string,
  Job["type"],
  number,
  Job["load"],
  string,
  number,
  Status,
][] = [
  [
    "Alder Brewery",
    "14 Example Lane, Shoreditch",
    "E1 6AN",
    "Delivery",
    24,
    "Cases",
    "d3",
    85,
    "Assigned",
  ],
  [
    "Canal Works",
    "8 Demo Street, Soho",
    "W1F 0AA",
    "Collection",
    12,
    "Kegs",
    "d2",
    45,
    "Completed",
  ],
  [
    "Citrus Press",
    "26 Sample Road, Camden",
    "NW1 8AB",
    "Delivery",
    2,
    "Pallets",
    "d1",
    140,
    "Completed",
  ],
  [
    "Foundry Brewing",
    "19 Fiction Avenue, Islington",
    "N1 2AB",
    "Delivery",
    18,
    "Cases",
    "d1",
    65,
    "Assigned",
  ],
  [
    "Meadow Brewery",
    "3 Example Yard, Bermondsey",
    "SE1 3AB",
    "Collection",
    16,
    "Kegs",
    "d3",
    60,
    "Pending",
  ],
  [
    "Alder Brewery",
    "42 Demo Road, Battersea",
    "SW11 2AB",
    "Delivery",
    30,
    "Cases",
    "d4",
    95,
    "Completed",
  ],
  [
    "Canal Works",
    "9 Sample Mews, Hackney",
    "E8 2AB",
    "Collection",
    1,
    "Pallets",
    "d3",
    55,
    "Completed",
  ],
  [
    "Citrus Press",
    "17 Fiction Street, Paddington",
    "W2 1AB",
    "Delivery",
    20,
    "Cases",
    "d2",
    75,
    "Assigned",
  ],
  [
    "Foundry Brewing",
    "6 Example Row, Holborn",
    "WC1V 6AB",
    "Delivery",
    10,
    "Kegs",
    "d2",
    70,
    "Pending",
  ],
  [
    "Meadow Brewery",
    "11 Demo Lane, Greenwich",
    "SE10 9AB",
    "Collection",
    8,
    "Kegs",
    "",
    40,
    "Pending",
  ],
  [
    "Alder Brewery",
    "5 Sample Walk, Clapham",
    "SW4 0AB",
    "Delivery",
    12,
    "Cases",
    "d4",
    55,
    "Completed",
  ],
  [
    "Canal Works",
    "21 Fiction Row, City",
    "EC1A 1AB",
    "Collection",
    6,
    "Kegs",
    "",
    35,
    "Cancelled",
  ],
];
export const initialJobs: Job[] = records.map((r, i) => ({
  id: "job-" + i,
  date: localDateKey(),
  customer: { id: "c" + i, name: r[0] },
  address: r[1],
  postcode: r[2],
  type: r[3],
  quantity: r[4],
  load: r[5],
  driverId: r[6],
  charge: r[7],
  status: r[8],
}));
export const areaOf = (postcode: string) =>
  postcode.match(/^[A-Z]+/i)?.[0].toUpperCase() ?? "Other";
export const money = (value: number) =>
  new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    maximumFractionDigits: 2,
  }).format(value);
export function summarize(jobs: Job[]) {
  const active = jobs.filter((j) => j.status !== "Cancelled");
  const delivery =
    active
      .filter((j) => j.type === "Delivery")
      .reduce((s, j) => s + Math.round((j.charge ?? 0) * 100), 0) / 100;
  const collection =
    active
      .filter((j) => j.type === "Collection")
      .reduce((s, j) => s + Math.round((j.charge ?? 0) * 100), 0) / 100;
  return {
    unpriced: active.filter((j) => j.charge === undefined).length,
    total: jobs.length,
    active: active.length,
    cancelled: jobs.filter((j) => j.status === "Cancelled").length,
    deliveries: active.filter((j) => j.type === "Delivery").length,
    collections: active.filter((j) => j.type === "Collection").length,
    completed: jobs.filter((j) => j.status === "Completed").length,
    pending: jobs.filter((j) => j.status === "Pending").length,
    delivery,
    collection,
    estimated:
      (Math.round(delivery * 100) + Math.round(collection * 100)) / 100,
  };
}
