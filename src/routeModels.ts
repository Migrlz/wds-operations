import type { Job } from "./data";
import type { Feature, LineString } from "geojson";
export interface CancellationDetails {
  at: string;
  reason?: string;
  previousStatus: Job["status"];
  previousDriverId: string;
  previousRouteIds: string[];
}
export interface LoadQuantities {
  cases: number;
  boxes: number;
  fullKegs: number;
  emptyKegs: number;
  fullPallets: number;
  unspecifiedKegs: number;
  unspecifiedPallets: number;
  individualUnits?: number;
  emptyPallets?: number;
}
export interface VerifiedLocation {
  longitude: number;
  latitude: number;
  verified: true;
  source: string;
}
export interface VerifiedRoadRoute {
  verified: true;
  geometry: Feature<LineString>;
  distanceMetres: number;
  durationSeconds: number;
  provider: string;
  orderedJobIds: string[];
  warehouseAddress: string;
}
export interface RouteStop {
  id: string;
  jobId: string;
}
export type RouteStatus = "Draft" | "Ready" | "Dispatched" | "Completed";
export interface Route {
  version?: number;
  id: string;
  name: string;
  date: string;
  driverId: string;
  stops: RouteStop[];
  status: RouteStatus;
  color: string;
  changedSinceDispatch: boolean;
  roadRoute?: VerifiedRoadRoute;
}
export interface OffRouteAssignment {
  id: string;
  jobId: string;
  driverId: string;
  date: string;
}
export interface OperationsState {
  jobs: Job[];
  routes: Route[];
  offRoute: OffRouteAssignment[];
  message: string;
}
export interface WarehouseSettings {
  address: string | null;
  location: VerifiedLocation | null;
  verified: boolean;
}
export interface GeocodingService {
  geocode(address: string, postcode: string): Promise<VerifiedLocation | null>;
}
export interface RoadRoutingService {
  route(
    origin: VerifiedLocation,
    stops: VerifiedLocation[],
  ): Promise<VerifiedRoadRoute | null>;
}
