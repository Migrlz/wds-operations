import type { Job, Status } from "./data";
import type { DeliveryRequest } from "./requestModels";
import type { OperationsState } from "./routeModels";
import { resolvedJobs } from "./routeUtils";
export interface DeliveryFilters {
  search: string;
  date: string;
  status: "" | Status;
  type: "" | Job["type"];
  source: "" | "internal" | "brewery";
  sort: "recent" | "scheduled";
}
export const emptyDeliveryFilters: DeliveryFilters = {
  search: "",
  date: "",
  status: "",
  type: "",
  source: "",
  sort: "recent",
};
export const deliveryMatches = (
  search: string,
  ...parts: (string | undefined)[]
) =>
  parts
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .replace(/\s/g, "")
    .includes(search.trim().toLowerCase().replace(/\s/g, ""));
export function operationalDeliveries(
  state: OperationsState,
  filters: DeliveryFilters,
): Job[] {
  const jobs = resolvedJobs(state).filter(
    (job) =>
      deliveryMatches(
        filters.search,
        job.customer.name,
        job.address,
        job.postcode,
      ) &&
      (!filters.date || job.date === filters.date) &&
      (!filters.status || job.status === filters.status) &&
      (!filters.type || job.type === filters.type) &&
      (!filters.source ||
        (filters.source === "brewery" ? !!job.requestId : !job.requestId)),
  );
  // The shared reducer prepends new jobs. Retain that real insertion order for Recently added.
  return filters.sort === "scheduled"
    ? jobs.slice().sort((a, b) => a.date.localeCompare(b.date))
    : jobs;
}
export function managementRequests(
  requests: DeliveryRequest[],
  tab: "New Requests" | "Accepted",
  filters: Pick<DeliveryFilters, "search" | "date" | "type">,
  approval = "open",
) {
  return requests.filter(
    (request) =>
      deliveryMatches(
        filters.search,
        request.brewery.name,
        request.destinationName,
        request.address,
        request.postcode,
      ) &&
      (!filters.date || request.date === filters.date) &&
      (!filters.type || request.type === filters.type) &&
      (tab === "Accepted"
        ? request.status === "Accepted"
        : request.status !== "Accepted" &&
          (approval === "all" ||
            (approval === "open"
              ? request.status === "New" ||
                request.status === "Changes requested"
              : request.status === approval))),
  );
}

// New means operations can review it now. Changes requested awaits brewery resubmission.
export const pendingBreweryRequests = (requests: DeliveryRequest[]) =>
  requests.filter((request) => request.status === "New");
