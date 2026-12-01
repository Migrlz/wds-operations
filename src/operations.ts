import { drivers } from "./data";
import type { Job } from "./data";
import type { OperationsState, Route, RouteStatus } from "./routeModels";
import {
  eligibleJobs,
  jobIsEligible,
  postcodeMatches,
  routeColor,
  routeForJob,
  routeIsActive,
  resolvedJobs,
} from "./routeUtils";
import { districtOf } from "./jobQueries";
export type OperationsAction = (
  | {
      type: "addJob";
      job: Job;
    }
  | {
      type: "commitRoute";
      id: string;
      editing?: boolean;
      date: string;
      driverId: string;
      name: string;
      jobIds: string[];
      reassignIds?: string[];
    }
  | {
      type: "createRoute";
      id: string;
      date: string;
    }
  | {
      type: "renameRoute";
      routeId: string;
      name: string;
    }
  | {
      type: "routeDriver";
      routeId: string;
      driverId: string;
    }
  | {
      type: "routeStatus";
      routeId: string;
      status: RouteStatus;
    }
  | {
      type: "toggleJob";
      routeId: string;
      jobId: string;
      reassign?: boolean;
    }
  | {
      type: "bulk";
      routeId: string;
      group: string;
      jobType: Job["type"];
      remove?: boolean;
    }
  | {
      type: "clearGroup";
      routeId: string;
      group: string;
    }
  | {
      type: "reorder";
      routeId: string;
      jobId: string;
      beforeJobId?: string;
    }
  | {
      type: "offRoute";
      jobId: string;
      driverId: string;
      reassign?: boolean;
    }
  | {
      type: "clearOffRoute";
      jobId: string;
    }
  | {
      type: "cancel";
      jobId: string;
      reason: string;
      at: string;
    }
  | {
      type: "reopen";
      jobId: string;
    }
) & { expectedVersion?: number };
const changed = (route: Route, stops = route.stops): Route => ({
  ...route,
  stops,
  roadRoute: undefined,
  changedSinceDispatch:
    route.changedSinceDispatch || route.status === "Dispatched",
});
const message = (state: OperationsState, text: string): OperationsState => ({
  ...state,
  message: text,
});
function removeAssignments(
  state: OperationsState,
  jobId: string,
): OperationsState {
  return {
    ...state,
    routes: state.routes.map((route) =>
      routeIsActive(route) && route.stops.some((s) => s.jobId === jobId)
        ? changed(
            route,
            route.stops.filter((s) => s.jobId !== jobId),
          )
        : route,
    ),
    offRoute: state.offRoute.filter((a) => a.jobId !== jobId),
    jobs: state.jobs.map((j) =>
      j.id === jobId
        ? {
            ...j,
            driverId: "",
            status: j.status === "Assigned" ? "Pending" : j.status,
          }
        : j,
    ),
  };
}
function toggleJob(
  state: OperationsState,
  route: Route,
  job: Job,
  reassign = false,
): OperationsState {
  if (!jobIsEligible(job) || job.date !== route.date || !routeIsActive(route))
    return message(
      state,
      "Only pending or assigned jobs on this route’s date can be planned.",
    );
  const included = route.stops.some((s) => s.jobId === job.id);
  const owner = routeForJob(state.routes, job.id);
  const off = state.offRoute.find((a) => a.jobId === job.id);
  if (!included && ((owner && owner.id !== route.id) || off) && !reassign)
    return message(
      state,
      "Job already assigned. Use the explicit Move action to reassign it.",
    );
  const base = removeAssignments(state, job.id);
  const updated = base.routes.map((r) =>
    r.id === route.id
      ? changed(
          r,
          included
            ? r.stops
            : [
                ...r.stops,
                { id: "stop-" + route.id + "-" + job.id, jobId: job.id },
              ],
        )
      : r,
  );
  return {
    ...base,
    routes: updated,
    jobs: base.jobs.map((j) =>
      j.id === job.id
        ? { ...j, status: !included && route.driverId ? "Assigned" : "Pending" }
        : j,
    ),
    message: included
      ? "Removed from route; job remains active and unassigned."
      : "Job added. Stop order saved in this session.",
  };
}
export function operationsReducer(
  state: OperationsState,
  action: OperationsAction,
): OperationsState {
  if (action.type === "commitRoute") {
    const existing = state.routes.find((r) => r.id === action.id);
    const ids = [...new Set(action.jobIds)];
    const selected = ids.map((id) => state.jobs.find((j) => j.id === id));
    if (
      !drivers.some((d) => d.id === action.driverId) ||
      (!action.editing && !ids.length) ||
      (action.editing
        ? !existing || existing.date !== action.date || !routeIsActive(existing)
        : !!existing) ||
      selected.some((j) => !j || j.date !== action.date || !jobIsEligible(j))
    )
      return message(
        state,
        "Route could not be saved. Review driver, date and eligible jobs.",
      );
    const conflicts = ids.filter((id) => {
      const owner = routeForJob(state.routes, id);
      return (
        (owner && owner.id !== action.id) ||
        state.offRoute.some((a) => a.jobId === id)
      );
    });
    if (conflicts.some((id) => !action.reassignIds?.includes(id)))
      return message(
        state,
        "Assignment conflict. Confirm explicit reassignment before saving.",
      );
    if (
      existing &&
      existing.driverId === action.driverId &&
      existing.name === action.name.trim() &&
      existing.stops.map((s) => s.jobId).join("|") === ids.join("|")
    )
      return message(state, "No route changes to save.");
    let base = state;
    for (const id of new Set([
      ...ids,
      ...(existing?.stops.map((s) => s.jobId) ?? []),
    ]))
      base = removeAssignments(base, id);
    const route: Route = existing
      ? {
          ...changed(existing),
          name: action.name.trim() || existing.name,
          driverId: action.driverId,
          stops: ids.map(
            (id) =>
              existing.stops.find((s) => s.jobId === id) ?? {
                id: "stop-" + action.id + "-" + id,
                jobId: id,
              },
          ),
        }
      : {
          id: action.id,
          date: action.date,
          name:
            action.name.trim() ||
            "London route " +
              (state.routes.filter((r) => r.date === action.date).length + 1),
          driverId: action.driverId,
          stops: ids.map((id) => ({
            id: "stop-" + action.id + "-" + id,
            jobId: id,
          })),
          status: "Draft",
          color: routeColor(state.routes.length),
          changedSinceDispatch: false,
        };
    return {
      ...base,
      routes: existing
        ? base.routes.map((r) => (r.id === route.id ? route : r))
        : [...base.routes, route],
      jobs: base.jobs.map((j) =>
        ids.includes(j.id) ? { ...j, status: "Assigned", driverId: "" } : j,
      ),
      message: existing
        ? "Route changes saved. No driver instructions sent."
        : "Driver assignment saved. No driver instructions sent.",
    };
  }
  if (
    action.type === "addJob" &&
    state.jobs.some((j) => j.id === action.job.id)
  )
    return message(state, "A job with this ID already exists.");
  if (action.type === "addJob")
    return {
      ...state,
      jobs: [action.job, ...state.jobs],
      message: "Demo job added.",
    };
  if (action.type === "createRoute") {
    if (state.routes.some((r) => r.id === action.id))
      return message(state, "A route with this ID already exists.");
    const route: Route = {
      id: action.id,
      name:
        "London route " +
        (state.routes.filter((r) => r.date === action.date).length + 1),
      date: action.date,
      driverId: "",
      stops: [],
      status: "Draft",
      color: routeColor(state.routes.length),
      changedSinceDispatch: false,
    };
    return {
      ...state,
      routes: [...state.routes, route],
      message: "Draft route created. Select postcodes, then choose jobs.",
    };
  }
  if (action.type === "cancel") {
    const job = state.jobs.find((j) => j.id === action.jobId);
    if (!job || job.status === "Cancelled")
      return message(state, "This job is already cancelled or unavailable.");
    if (job.status === "Completed")
      return message(
        state,
        "Completed jobs require a future correction workflow and cannot be cancelled.",
      );
    const previousDriverId =
      resolvedJobs(state).find((j) => j.id === job.id)?.driverId ?? "";
    const previousRouteIds = state.routes
      .filter((r) => r.stops.some((s) => s.jobId === job.id))
      .map((r) => r.id);
    const base = removeAssignments(state, job.id);
    return {
      ...base,
      jobs: base.jobs.map((j) =>
        j.id === job.id
          ? {
              ...j,
              status: "Cancelled",
              driverId: "",
              cancellation: {
                at: action.at,
                reason: action.reason.trim() || undefined,
                previousStatus: job.status,
                previousDriverId,
                previousRouteIds,
              },
            }
          : j,
      ),
      message:
        "Job cancelled. History retained; active route and driver assignments removed.",
    };
  }
  if (action.type === "reopen") {
    const job = state.jobs.find((j) => j.id === action.jobId);
    if (!job || job.status !== "Cancelled")
      return message(state, "Only cancelled jobs can be reopened.");
    const base = removeAssignments(state, job.id);
    return {
      ...base,
      jobs: base.jobs.map((j) =>
        j.id === job.id
          ? {
              ...j,
              status: "Pending",
              driverId: "",
              cancellation: undefined,
              cancellationHistory: [
                ...(j.cancellationHistory ?? []),
                ...(j.cancellation ? [j.cancellation] : []),
              ],
            }
          : j,
      ),
      message:
        "Job reopened as Pending, with no driver or route. Assign it explicitly.",
    };
  }
  if (
    action.type === "clearOffRoute" &&
    !state.offRoute.some((a) => a.jobId === action.jobId)
  )
    return message(
      state,
      "No off-route assignment to remove. Route stops are unchanged.",
    );
  if (action.type === "clearOffRoute")
    return {
      ...removeAssignments(state, action.jobId),
      message: "Off-route assignment removed; collection remains active.",
    };
  if (action.type === "offRoute") {
    const job = state.jobs.find((j) => j.id === action.jobId);
    if (
      !job ||
      job.type !== "Collection" ||
      !jobIsEligible(job) ||
      !action.driverId
    )
      return message(state, "Choose an eligible collection and a driver.");
    if (routeForJob(state.routes, job.id) && !action.reassign)
      return message(
        state,
        "Collection is on a route. Confirm moving it off route.",
      );
    const base = removeAssignments(state, job.id);
    return {
      ...base,
      offRoute: [
        ...base.offRoute,
        {
          id: "off-" + job.id,
          jobId: job.id,
          driverId: action.driverId,
          date: job.date,
        },
      ],
      jobs: base.jobs.map((j) =>
        j.id === job.id ? { ...j, status: "Assigned" } : j,
      ),
      message: "Collection assigned off route. It has no warehouse departure.",
    };
  }
  const route = state.routes.find((r) => r.id === action.routeId);
  if (!route) return message(state, "Select a route first.");
  if (
    route.status === "Completed" &&
    (action.type !== "routeStatus" || action.status !== "Completed")
  )
    return message(
      state,
      "Completed routes require a future correction workflow.",
    );
  if (action.type === "renameRoute" && action.name.trim() === route.name)
    return state;
  if (action.type === "routeDriver" && action.driverId === route.driverId)
    return state;
  if (action.type === "renameRoute")
    return action.name.trim()
      ? {
          ...state,
          routes: state.routes.map((r) =>
            r.id === route.id ? { ...changed(r), name: action.name.trim() } : r,
          ),
          message: "Route name saved in this session.",
        }
      : message(state, "Route name cannot be empty.");
  if (action.type === "routeDriver")
    return {
      ...state,
      routes: state.routes.map((r) =>
        r.id === route.id ? { ...changed(r), driverId: action.driverId } : r,
      ),
      message: "Driver assignment updated.",
    };
  if (action.type === "routeStatus")
    return {
      ...state,
      routes: state.routes.map((r) =>
        r.id === route.id ? { ...r, status: action.status } : r,
      ),
      jobs:
        action.status === "Completed"
          ? state.jobs.map((j) =>
              route.stops.some((stop) => stop.jobId === j.id) &&
              j.status !== "Cancelled"
                ? { ...j, status: "Completed", driverId: route.driverId }
                : j,
            )
          : state.jobs,
      message:
        action.status === "Completed"
          ? "Route and its on-route jobs marked Completed; history retained. No notification sent."
          : "Demo route status saved. No driver notification has been sent.",
    };
  if (!routeIsActive(route))
    return message(
      state,
      "Completed routes are retained for history. Choose a draft or active route to edit stops.",
    );
  if (action.type === "toggleJob") {
    const job = state.jobs.find((j) => j.id === action.jobId);
    return job ? toggleJob(state, route, job, action.reassign) : state;
  }
  if (action.type === "reorder") {
    if (action.jobId === action.beforeJobId) return state;
    const stops = route.stops.filter((s) => s.jobId !== action.jobId);
    const stop = route.stops.find((s) => s.jobId === action.jobId);
    if (!stop) return state;
    const before = stops.findIndex((s) => s.jobId === action.beforeJobId);
    stops.splice(before < 0 ? stops.length : before, 0, stop);
    if (JSON.stringify(stops) === JSON.stringify(route.stops)) return state;
    return {
      ...state,
      routes: state.routes.map((r) =>
        r.id === route.id ? changed(r, stops) : r,
      ),
      message: "Stop order saved.",
    };
  }
  if (action.type === "clearGroup") {
    const ids = route.stops
      .filter((s) =>
        postcodeMatches(
          action.group,
          districtOf(state.jobs.find((j) => j.id === s.jobId)?.postcode ?? ""),
        ),
      )
      .map((s) => s.jobId);
    const next = ids.reduce((s, id) => removeAssignments(s, id), state);
    return {
      ...next,
      message:
        "This postcode’s jobs removed from route; records remain active.",
    };
  }
  if (action.type === "bulk") {
    const eligible = eligibleJobs(state.jobs, action.group, route.date).filter(
      (j) => j.type === action.jobType,
    );
    let next = state;
    let skipped = 0;
    for (const job of eligible) {
      const current = next.routes.find((r) => r.id === route.id)!;
      const included = current.stops.some((s) => s.jobId === job.id);
      const conflict = routeForJob(next.routes, job.id);
      if (action.remove) {
        if (included) next = toggleJob(next, current, job);
      } else if (!included) {
        if (
          (conflict && conflict.id !== route.id) ||
          next.offRoute.some((a) => a.jobId === job.id)
        ) {
          skipped++;
          continue;
        }
        next = toggleJob(next, current, job);
      }
    }
    return {
      ...next,
      message: action.remove
        ? "Eligible jobs removed; none cancelled."
        : "Selection updated. " +
          skipped +
          " conflicting assignment(s) skipped; use Move explicitly.",
    };
  }
  return state;
}
