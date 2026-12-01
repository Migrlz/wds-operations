import type { OperationsState } from "./routeModels";
import { jobIsEligible, routeForJob } from "./routeUtils";
export function planningCounts(state: OperationsState, date: string) {
  const jobs = state.jobs.filter((j) => j.date === date && jobIsEligible(j));
  const deliveries = jobs.filter((j) => j.type === "Delivery");
  const collections = jobs.filter((j) => j.type === "Collection");
  const routed = (id: string) => !!routeForJob(state.routes, id);
  const off = (id: string) =>
    state.offRoute.some((a) => a.jobId === id && a.date === date);
  const assigned = deliveries.filter((j) => routed(j.id)).length;
  const offRoute = collections.filter((j) => !routed(j.id) && off(j.id)).length;
  return {
    deliveries: {
      total: deliveries.length,
      assigned,
      waiting: deliveries.length - assigned,
    },
    collections: {
      total: collections.length,
      routed: collections.filter((j) => routed(j.id)).length,
      offRoute,
      waiting: collections.filter((j) => !routed(j.id) && !off(j.id)).length,
    },
    waitingJobIds: jobs
      .filter((j) => !routed(j.id) && !(j.type === "Collection" && off(j.id)))
      .map((j) => j.id),
  };
}
