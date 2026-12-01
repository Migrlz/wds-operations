import type { DeliveryRequest, WorkspaceState } from "./requestModels";
export const breweryStatuses = [
  "Awaiting Review",
  "Accepted",
  "Needs Changes",
  "Rejected",
  "Cancelled",
  "Completed",
] as const;
export type BreweryStatus = (typeof breweryStatuses)[number];
export function breweryRequestStatus(
  request: DeliveryRequest,
  state: WorkspaceState,
): BreweryStatus {
  if (request.status === "New") return "Awaiting Review";
  if (request.status === "Changes requested") return "Needs Changes";
  if (request.status === "Rejected") return "Rejected";
  const job = state.jobs.find(
    (j) =>
      j.customer.id === request.brewery.id &&
      (j.id === request.acceptedJobId || j.requestId === request.id),
  );
  return job?.status === "Cancelled" || job?.status === "Completed"
    ? job.status
    : "Accepted";
}
export function breweryDashboard(
  state: WorkspaceState,
  breweryId: string,
  today: string,
) {
  const requests = state.requests
    .filter((r) => r.brewery.id === breweryId)
    .sort((a, b) =>
      (b.history.at(-1)?.at ?? "").localeCompare(a.history.at(-1)?.at ?? ""),
    );
  const counts = Object.fromEntries(
    breweryStatuses.map((s) => [s, 0]),
  ) as Record<BreweryStatus, number>;
  for (const request of requests)
    counts[breweryRequestStatus(request, state)]++;
  const upcoming = requests
    .filter(
      (r) =>
        r.type === "Delivery" &&
        r.date >= today &&
        breweryRequestStatus(r, state) === "Accepted",
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  return { requests, counts, upcoming, total: requests.length };
}
