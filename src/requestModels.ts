import type { Customer, Job } from "./data";
import type {
  CargoUnit,
  JobLineItem,
  Packaging,
  Product,
} from "./productModels";
import type { OperationsState } from "./routeModels";
export type RequestStatus =
  "New" | "Changes requested" | "Accepted" | "Rejected";
export interface RequestEvent {
  status: RequestStatus;
  at: string;
  actor: "Brewery" | "Operations";
  note?: string;
}
export interface RequestLineItem extends JobLineItem {
  optionId: string;
  packagingLabel: string;
}
export interface DeliveryRequest {
  version?: number;
  id: string;
  brewery: Customer;
  type: Job["type"];
  destinationName?: string;
  address: string;
  postcode: string;
  date: string;
  items: RequestLineItem[];
  notes?: string;
  collectionDescription?: string;
  status: RequestStatus;
  history: RequestEvent[];
  acceptedJobId?: string;
}
export interface BreweryPackaging {
  id: string;
  label: string;
  unit: CargoUnit;
  packaging: Packaging;
}
export interface BreweryProduct {
  version?: number;
  id: string;
  customerId: string;
  name: string;
  category: Product["category"];
  options: BreweryPackaging[];
  archived?: boolean;
}
export interface RequestInput {
  version?: number;
  id: string;
  breweryId: string;
  type: Job["type"];
  destinationName?: string;
  address: string;
  postcode: string;
  date: string;
  lines: {
    id: string;
    productId: string;
    optionId: string;
    quantity: number;
  }[];
  notes?: string;
  collectionDescription?: string;
  expectedVersion?: number;
  at: string;
}
export interface WorkspaceState extends OperationsState {
  requests: DeliveryRequest[];
  breweryProducts: BreweryProduct[];
}
