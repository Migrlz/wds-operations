import { zeroCargo, addCargo, jobCargo, aggregateCargo } from "./cargo";
import type { Job } from "./data";
import { districtOf } from "./jobQueries";
import type { LoadQuantities, OperationsState, Route } from "./routeModels";
export const parentPostcodeGroups = [
  "WC1",
  "WC2",
  "EC1",
  "EC2",
  "EC3",
  "EC4",
  "W1",
  "SW1",
];
export function postcodeMatches(
  group: string,
  district: string | null,
): boolean {
  if (!district) return false;
  const key = group.trim().toUpperCase();
  return (
    district === key ||
    (parentPostcodeGroups.includes(key) &&
      district.startsWith(key) &&
      /^[A-Z]$/.test(district.slice(key.length)))
  );
}
export const routeIsActive = (route: Route) => route.status !== "Completed";
export const jobIsEligible = (job: Job) =>
  job.status !== "Cancelled" && job.status !== "Completed";
export const routeJobIds = (route: Route) =>
  route.stops.map((stop) => stop.jobId);
export function eligibleJobs(jobs: Job[], group: string, date: string) {
  return jobs.filter(
    (j) =>
      j.date === date &&
      jobIsEligible(j) &&
      postcodeMatches(group, districtOf(j.postcode)),
  );
}
export function routeForJob(routes: Route[], jobId: string) {
  return routes.find(
    (route) =>
      routeIsActive(route) && route.stops.some((stop) => stop.jobId === jobId),
  );
}
export function jobsOnRoute(route: Route, jobs: Job[]): Job[] {
  return route.stops
    .map((stop) =>
      jobs.find(
        (j) =>
          j.id === stop.jobId &&
          j.date === route.date &&
          j.status !== "Cancelled",
      ),
    )
    .filter((j): j is Job => !!j);
}
export function resolvedJobs(
  state: Pick<OperationsState, "jobs" | "routes" | "offRoute">,
): Job[] {
  return state.jobs.map((job) => {
    if (job.status === "Cancelled") return { ...job, driverId: "" };
    const route = routeForJob(state.routes, job.id);
    const off = state.offRoute.find(
      (a) => a.jobId === job.id && a.date === job.date,
    );
    return {
      ...job,
      driverId: route ? route.driverId : off ? off.driverId : job.driverId,
      status:
        job.status === "Completed"
          ? job.status
          : route
            ? route.driverId
              ? "Assigned"
              : "Pending"
            : off
              ? "Assigned"
              : job.status,
    };
  });
}
export const zeroLoad = zeroCargo;
export function loadOf(job: Job): LoadQuantities {
  return jobCargo(job).quantities;
}
export const addLoads = addCargo;
export const loadSummary = aggregateCargo;
export function routeSummary(route: Route, jobs: Job[]) {
  const selected = jobsOnRoute(route, jobs);
  return {
    ...loadSummary(selected),
    districts: [
      ...new Set(
        selected
          .map((j) => districtOf(j.postcode))
          .filter((s): s is string => !!s),
      ),
    ],
  };
}
// Future capacity checks can inspect inventory at each stop, without mixing units.
export function loadTimeline(route: Route, jobs: Job[]) {
  const ordered = jobsOnRoute(route, jobs);
  let aboard = ordered
    .filter((j) => j.type === "Delivery")
    .reduce((q, j) => addLoads(q, loadOf(j)), zeroLoad());
  return ordered.map((job) => {
    aboard = addLoads(aboard, loadOf(job), job.type === "Delivery" ? -1 : 1);
    return { jobId: job.id, aboard: { ...aboard } };
  });
}
export function driverWorkload(
  state: OperationsState,
  driverId: string,
  date: string,
) {
  return loadSummary(
    resolvedJobs(state).filter(
      (j) =>
        j.date === date && j.driverId === driverId && j.status !== "Cancelled",
    ),
  );
}
export function routeColor(index: number) {
  return "hsl(" + Math.round((index * 137.508 + 40) % 360) + " 65% 63%)";
}
