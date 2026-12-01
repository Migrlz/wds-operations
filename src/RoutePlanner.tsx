import { Fragment, useEffect, useRef, useState } from "react";
import { drivers, type Job } from "./data";
import type { OperationsState, Route, RouteStatus } from "./routeModels";
import type { OperationsAction } from "./operations";
import type { Confirmation } from "./ConfirmDialog";
import { postcodeDistricts } from "./postcodeDistricts";
import { districtOf } from "./jobQueries";
import {
  parentPostcodeGroups,
  postcodeMatches,
  jobIsEligible,
  routeForJob,
  jobsOnRoute,
  resolvedJobs,
  loadTimeline,
} from "./routeUtils";
import { planningCounts } from "./planningCounts";
import { PostcodeMap } from "./PostcodeMap";
import { routeMapViews } from "./mapRoutes";
import { LoadSummary } from "./LoadSummary";
import { RouteManifest } from "./RouteManifest";
import { AssignmentJobs, AssignmentJobDetails } from "./AssignmentJobs";
import { JobActions } from "./JobActions";
import { cargoText, aggregateCargo } from "./cargo";
import "./route-builder.css";
interface PlannerProps {
  state: OperationsState;
  dispatch: (action: OperationsAction) => void | Promise<boolean>;
  date: string;
  onDateChange: (date: string) => void;
  groups: string[];
  onGroupsChange: (groups: string[]) => void;
  selectedRouteId: string;
  onSelectRoute: (id: string) => void;
  confirm: (confirmation: Confirmation) => void;
  onCancel: (job: Job) => void;
  onReopen: (job: Job) => void;
}
const groupOf = (postcode: string) => {
  const district = districtOf(postcode) ?? postcode;
  return (
    parentPostcodeGroups.find((g) => postcodeMatches(g, district)) ?? district
  );
};
const unitLabels: Record<string, string> = {
  cases: "cases",
  boxes: "boxes",
  fullKegs: "full kegs",
  emptyKegs: "empty kegs",
  fullPallets: "full pallets",
  emptyPallets: "empty pallets",
  unspecifiedKegs: "kegs (contents unknown)",
  unspecifiedPallets: "pallets (contents unknown)",
  individualUnits: "individual units",
};
export function RoutePlanner(props: PlannerProps) {
  return <Builder key={props.date} {...props} />;
}
function Builder({
  state,
  dispatch,
  date,
  groups,
  onGroupsChange,
  onSelectRoute,
  confirm,
  onCancel,
  onReopen,
}: PlannerProps) {
  const [driverId, setDriverId] = useState("");
  const [draftIds, setDraftIds] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState("");
  const [search, setSearch] = useState("");
  const [showAssigned, setShowAssigned] = useState(false);
  const [showCancelled, setShowCancelled] = useState(false);
  const [expandedGroup, setExpandedGroup] = useState(
    groups[0] ? groupOf(groups[0]) : "",
  );
  const [expandedRoutes, setExpandedRoutes] = useState<string[]>([]);
  const [manifestId, setManifestId] = useState("");
  const [tab, setTab] = useState("map");
  const [visible, setVisible] = useState<string[]>([]);
  const [waitingOnly, setWaitingOnly] = useState(false);
  const [success, setSuccess] = useState("");
  const [pending, setPending] = useState<{
    id: string;
    acknowledged: boolean;
    before: OperationsState;
    jobIds: string[];
    driverId: string;
    name: string;
  } | null>(null);
  const committing = useRef(false);
  const editVersion = useRef<number | undefined>(undefined);
  const draftId = useRef(crypto.randomUUID());
  const allJobs = resolvedJobs(state);
  const dated = allJobs.filter((j) => j.date === date);
  const eligible = dated.filter(jobIsEligible);
  const dayRoutes = state.routes.filter((r) => r.date === date);
  const editRoute = dayRoutes.find((r) => r.id === editing);
  const selected = draftIds
    .map((id) => eligible.find((j) => j.id === id))
    .filter((j): j is Job => !!j);
  const areas = driverId ? [...new Set(groups.map(groupOf))] : [];
  const accounted = (job: Job) =>
    !!routeForJob(state.routes, job.id) ||
    state.offRoute.some((a) => a.jobId === job.id && a.date === date);
  const conflict = (job: Job) => {
    const owner = routeForJob(state.routes, job.id);
    return !!(
      (owner && owner.id !== editing) ||
      state.offRoute.some((a) => a.jobId === job.id && a.date === date)
    );
  };
  const progress = planningCounts(state, date);
  const available = eligible.filter(
    (j) => !accounted(j) && !draftIds.includes(j.id),
  );
  const options = [
    ...new Set([
      ...eligible
        .filter((j) => !accounted(j) || showAssigned)
        .map((j) => groupOf(j.postcode)),
      ...areas,
      ...(editRoute
        ? jobsOnRoute(editRoute, state.jobs).map((j) => groupOf(j.postcode))
        : []),
      ...(search.trim()
        ? [
            ...parentPostcodeGroups,
            ...postcodeDistricts,
            ...dated.map((j) => groupOf(j.postcode)),
          ]
        : []),
      ...(showCancelled
        ? dated
            .filter((j) => j.status === "Cancelled")
            .map((j) => groupOf(j.postcode))
        : []),
    ]),
  ]
    .filter(
      (g) =>
        (!search.trim() || g.includes(search.trim().toUpperCase())) &&
        (!waitingOnly ||
          eligible.some(
            (j) => !accounted(j) && postcodeMatches(g, districtOf(j.postcode)),
          ) ||
          areas.includes(g)),
    )
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const coverage = Object.fromEntries(
    [...new Set(eligible.map((j) => districtOf(j.postcode)!))].map((d) => {
      const jobs = eligible.filter((j) => districtOf(j.postcode) === d);
      const n = jobs.filter(accounted).length;
      return [
        d,
        !n
          ? "Unassigned"
          : n === jobs.length
            ? "Fully assigned"
            : "Partially assigned",
      ];
    }),
  );
  const clearDraft = () => {
    draftId.current = crypto.randomUUID();
    setDraftIds([]);
    onGroupsChange([]);
    setEditing("");
    onSelectRoute("");
    setName("");
    setExpandedGroup("");
    setSearch("");
  };
  // Only a successful reducer commit ends the draft; rejected saves retain reviewable work.
  useEffect(() => {
    if (!pending || !pending.acknowledged || state === pending.before) return;
    const saved = state.routes.find((r) => r.id === pending.id);
    if (
      saved &&
      saved.driverId === pending.driverId &&
      saved.stops.map((s) => s.jobId).join("|") === pending.jobIds.join("|") &&
      (!pending.name.trim() || saved.name === pending.name.trim())
    ) {
      setVisible((ids) => (ids.includes(saved.id) ? ids : [...ids, saved.id]));
      setSuccess(
        (pending.before.routes.some((r) => r.id === saved.id)
          ? "Assignment changes saved for "
          : "Driver assignment saved for ") +
          (drivers.find((d) => d.id === saved.driverId)?.name ?? "driver") +
          ". No driver instructions sent.",
      );
      draftId.current = crypto.randomUUID();
      setDraftIds([]);
      onGroupsChange([]);
      setEditing("");
      onSelectRoute("");
      setName("");
      setExpandedGroup("");
      setSearch("");
    }
    setPending(null);
    committing.current = false;
  }, [state, pending, onGroupsChange, onSelectRoute]);
  useEffect(() => {
    setDraftIds((ids) =>
      ids.filter((id) =>
        state.jobs.some(
          (job) => job.id === id && job.date === date && jobIsEligible(job),
        ),
      ),
    );
  }, [state.jobs, date]);
  const removeArea = (g: string) => {
    setDraftIds((ids) =>
      ids.filter(
        (id) =>
          !state.jobs.some(
            (j) => j.id === id && postcodeMatches(g, districtOf(j.postcode)),
          ),
      ),
    );
    onGroupsChange(areas.filter((area) => area !== g));
  };
  const choose = (district: string) => {
    if (!driverId) return;
    const group = groupOf(district);
    setSuccess("");
    setExpandedGroup(group);
    if (areas.includes(group)) removeArea(group);
    else {
      onGroupsChange([...areas, group]);
      setDraftIds((ids) => [
        ...ids,
        ...eligible
          .filter(
            (j) =>
              postcodeMatches(group, districtOf(j.postcode)) &&
              !conflict(j) &&
              !ids.includes(j.id),
          )
          .map((j) => j.id),
      ]);
    }
  };
  const removeJob = (job: Job) => {
    const nextIds = draftIds.filter((id) => id !== job.id);
    const group = groupOf(job.postcode);
    setDraftIds(nextIds);
    // Tiles and map share area intent; release it when this area's last job leaves the draft.
    if (
      !eligible.some(
        (candidate) =>
          nextIds.includes(candidate.id) &&
          postcodeMatches(group, districtOf(candidate.postcode)),
      )
    ) {
      onGroupsChange(areas.filter((area) => area !== group));
    }
    setExpandedGroup(group);
  };
  const toggleJob = (job: Job) => {
    if (!driverId || !jobIsEligible(job) || conflict(job)) return;
    if (draftIds.includes(job.id)) {
      removeJob(job);
      return;
    }
    const group = groupOf(job.postcode);
    if (!areas.includes(group)) onGroupsChange([...areas, group]);
    setDraftIds((ids) => [...ids, job.id]);
  };
  const load = (route: Route) => {
    if (route.status === "Completed") return;
    editVersion.current = route.version;
    setEditing(route.id);
    onSelectRoute(route.id);
    setDriverId(route.driverId);
    setName(route.name);
    setDraftIds(
      jobsOnRoute(route, state.jobs)
        .filter(jobIsEligible)
        .map((j) => j.id),
    );
    onGroupsChange([
      ...new Set(
        jobsOnRoute(route, state.jobs).map((j) => groupOf(j.postcode)),
      ),
    ]);
    setSearch("");
    setExpandedGroup("");
    setSuccess("");
    setWaitingOnly(false);
    setTab("preview");
  };
  const save = () => {
    if (
      committing.current ||
      !driverId ||
      (!selected.length && !editing) ||
      selected.some(conflict) ||
      (editing && (!editRoute || editRoute.status === "Completed"))
    )
      return;
    const id = editing || draftId.current;
    const jobIds = selected.map((j) => j.id);
    committing.current = true;
    setPending({
      id,
      acknowledged: false,
      before: state,
      jobIds,
      driverId,
      name,
    });
    const result = dispatch({
      type: "commitRoute",
      id,
      editing: !!editing,
      expectedVersion: editing ? editVersion.current : undefined,
      date,
      driverId,
      name,
      jobIds,
    });
    if (result instanceof Promise) {
      void result.then((saved) => {
        if (saved === false) {
          setPending(null);
          committing.current = false;
        } else
          setPending((old) => (old ? { ...old, acknowledged: true } : old));
      });
    } else setPending((old) => (old ? { ...old, acknowledged: true } : old));
  };
  const changeStatus = (route: Route, status: RouteStatus) =>
    confirm({
      title: "Change route status?",
      description:
        status === "Completed"
          ? "This completes all on-route jobs and locks ordinary edits. Off-route collections are unaffected. No instructions are sent."
          : "Dispatched is a planning label. No driver instructions are sent. Changes after dispatch require redispatch.",
      confirmLabel: "Mark " + status,
      onConfirm: () =>
        dispatch({
          type: "routeStatus",
          routeId: route.id,
          status,
          expectedVersion: route.version,
        }),
    });
  const offAssign = (job: Job, id: string) => {
    if (!id) {
      dispatch({ type: "clearOffRoute", jobId: job.id });
      return;
    }
    const action = () =>
      dispatch({
        type: "offRoute",
        jobId: job.id,
        driverId: id,
        reassign: true,
      });
    if (
      routeForJob(state.routes, job.id) ||
      state.offRoute.some((a) => a.jobId === job.id && a.driverId !== id)
    )
      confirm({
        title: "Move collection off route?",
        description:
          "The current assignment will be removed. Dispatched routes will require redispatch. No notification is sent.",
        confirmLabel: "Move collection",
        onConfirm: action,
      });
    else action();
  };
  const toggleExpanded = (id: string) =>
    setExpandedRoutes((ids) =>
      ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id],
    );
  const move = (id: string, before?: string) =>
    setDraftIds((ids) => {
      if (id === before) return ids;
      const next = ids.filter((i) => i !== id);
      const index = before ? next.indexOf(before) : -1;
      next.splice(index < 0 ? next.length : index, 0, id);
      return next;
    });
  const manifest = dayRoutes.find((r) => r.id === manifestId);
  return (
    <div className="route-builder assignment-builder">
      <section className="workflow-bar" aria-label="Driver assignment">
        <label className="workflow-driver">
          <b className="step">1</b>
          <span>
            Select Driver
            <select
              aria-label="Route driver"
              value={driverId}
              onChange={(e) => {
                if (!driverId) onGroupsChange([]);
                setDriverId(e.target.value);
                setSuccess("");
              }}
            >
              <option value="">Choose a driver…</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </span>
        </label>
        <div className="workflow-step">
          <b className="step">2</b>
          <span>
            Choose Postcodes
            <small>Deliveries and collections appear together</small>
          </span>
        </div>
        <button
          className="gold-button save-assignment"
          disabled={
            !driverId ||
            (!selected.length && !editing) ||
            selected.some(conflict) ||
            !!pending ||
            (editing ? !editRoute || editRoute.status === "Completed" : false)
          }
          onClick={save}
        >
          {editing ? "Save Changes" : "Save Driver Assignment"}
        </button>
        {editing && <button onClick={clearDraft}>Cancel Editing</button>}
      </section>
      <section className="planning-progress" aria-label="Planning progress">
        <div>
          <strong>
            {progress.deliveries.assigned} of {progress.deliveries.total}{" "}
            deliveries assigned
          </strong>
          <span>
            {progress.deliveries.waiting} deliveries waiting ·{" "}
            {progress.collections.waiting} collections waiting ·{" "}
            {progress.collections.offRoute} collections assigned off route
          </span>
        </div>
        <button
          aria-label="Review remaining work"
          aria-pressed={waitingOnly}
          onClick={() => {
            setWaitingOnly((v) => !v);
            setTab("postcodes");
          }}
        >
          {progress.waitingJobIds.length} jobs need assignment{" "}
          {waitingOnly ? "· Show all" : "→"}
        </button>
      </section>
      {success && (
        <p className="builder-success" role="status">
          {success}
        </p>
      )}
      <nav className="builder-tabs" aria-label="Assignment sections">
        {["postcodes", "map", "preview"].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t === "postcodes"
              ? "Postcodes"
              : t === "map"
                ? "London map"
                : "Assignment preview (" + selected.length + ")"}
          </button>
        ))}
      </nav>
      <div className="builder-workspace" data-tab={tab}>
        <section
          className="builder-postcodes panel"
          aria-label="Unassigned work"
        >
          <h2>Postcodes with jobs</h2>
          <p className="builder-muted">
            {driverId
              ? "Click an area to include its available deliveries and collections."
              : "Select a driver to start assigning jobs."}
          </p>
          <div className="builder-toolbar">
            <span>
              {available.length} available · {selected.length} in preview
            </span>
            {!editing && <button onClick={clearDraft}>Clear draft</button>}
          </div>
          <label className="cancelled-toggle">
            <input
              type="checkbox"
              checked={showAssigned}
              onChange={(e) => setShowAssigned(e.target.checked)}
            />
            Show Assigned
          </label>
          <input
            aria-label="Postcode search"
            placeholder="Search postcode…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <label className="cancelled-toggle">
            <input
              type="checkbox"
              checked={showCancelled}
              onChange={(e) => setShowCancelled(e.target.checked)}
            />
            Show Cancelled
          </label>
          <div className="postcode-tiles">
            {options.map((g) => {
              const js = eligible.filter((j) =>
                postcodeMatches(g, districtOf(j.postcode)),
              );
              const remaining = js.filter((j) => !accounted(j));
              const inDraft = js.filter((j) => draftIds.includes(j.id));
              const ready = remaining.filter((j) => !draftIds.includes(j.id));
              const assigned = js.filter(accounted).length;
              return (
                <div className="postcode-tile-wrap" key={g}>
                  <button
                    className={
                      "postcode-tile " +
                      (areas.includes(g) ? "chosen " : "") +
                      (assigned === js.length && js.length ? "covered" : "")
                    }
                    disabled={!driverId}
                    aria-label={"Select " + g}
                    aria-pressed={areas.includes(g)}
                    onClick={() => choose(g)}
                  >
                    <strong>
                      {areas.includes(g) ? "✓ " : "+ "}
                      {g}
                    </strong>
                    <span>{remaining.length} unassigned</span>
                    <span>
                      {ready.length} available · {inDraft.length} in preview
                    </span>
                    <small>
                      {assigned
                        ? assigned === js.length
                          ? "Fully assigned"
                          : "Partially assigned"
                        : "Waiting"}
                    </small>
                  </button>
                  <button
                    className="tile-expand"
                    aria-label={"Show jobs in " + g}
                    aria-expanded={expandedGroup === g}
                    onClick={() =>
                      setExpandedGroup(expandedGroup === g ? "" : g)
                    }
                  >
                    Jobs {expandedGroup === g ? "−" : "+"}
                  </button>
                </div>
              );
            })}
          </div>
          {!options.length && (
            <p className="builder-empty">
              No unassigned work here. Search a postcode, Show Assigned or
              change the date.
            </p>
          )}
          {expandedGroup && (
            <section
              className="available-postcode-jobs"
              aria-label={expandedGroup + " available jobs"}
            >
              <h3>{expandedGroup} jobs</h3>
              {!dated.some(
                (j) =>
                  postcodeMatches(expandedGroup, districtOf(j.postcode)) &&
                  jobIsEligible(j),
              ) && (
                <p className="builder-empty">
                  No eligible jobs in this postcode.
                </p>
              )}
              {dated
                .filter(
                  (j) =>
                    postcodeMatches(expandedGroup, districtOf(j.postcode)) &&
                    (showCancelled || j.status !== "Cancelled"),
                )
                .map((job) => {
                  const own = editRoute?.stops.some((s) => s.jobId === job.id);
                  return (
                    <div className="candidate-job" key={job.id}>
                      <label>
                        <input
                          type="checkbox"
                          aria-label={
                            "Include " + job.customer.name + " " + job.postcode
                          }
                          checked={selected.some((j) => j.id === job.id)}
                          disabled={
                            !driverId || !jobIsEligible(job) || conflict(job)
                          }
                          onChange={() => toggleJob(job)}
                        />
                        <span>
                          <b>{job.customer.name}</b>
                          <small>
                            {job.postcode} · {job.type} · {cargoText(job)}
                          </small>
                          <small>
                            {selected.some((j) => j.id === job.id)
                              ? "In preview"
                              : own
                                ? "Removal pending save"
                                : accounted(job)
                                  ? "Already assigned"
                                  : jobIsEligible(job)
                                    ? "Available"
                                    : job.status}
                          </small>
                        </span>
                      </label>
                      <JobActions
                        job={job}
                        onCancel={onCancel}
                        onReopen={onReopen}
                      />
                      {job.cancellation?.reason && (
                        <small>{job.cancellation.reason}</small>
                      )}
                    </div>
                  );
                })}
            </section>
          )}
        </section>
        <div className="builder-map">
          <div className="coverage-legend">
            <span>○ Unassigned</span>
            <span>◐ Partial</span>
            <span>✓ Assigned</span>
            <span className="gold-text">◆ In preview</span>
          </div>
          {!driverId && (
            <p className="map-assignment-hint">
              Select a driver before adding postcode jobs. Map inspection
              remains available.
            </p>
          )}
          <PostcodeMap
            jobs={dated.filter(
              (j) => showCancelled || j.status !== "Cancelled",
            )}
            date={date}
            routeLayers={routeMapViews(dayRoutes, allJobs)}
            planningGroups={driverId ? areas : []}
            visibleRouteIds={visible}
            onVisibleRouteIdsChange={setVisible}
            onDistrictClick={driverId ? choose : undefined}
            coverage={coverage}
            scopeLabel="All jobs on planning date · preview is not a saved assignment"
          />
        </div>
        <section
          className="builder-preview panel"
          aria-label="Assignment preview"
        >
          <div className="preview-title">
            <h2>{editing ? "Edit assignment" : "Assignment preview"}</h2>
            <span>{selected.length} jobs</span>
          </div>
          <strong className="preview-driver">
            {drivers.find((d) => d.id === driverId)?.name ?? "Select a driver"}
          </strong>
          {editing && (
            <p className="builder-muted">
              Editing {editRoute?.name}. Changes remain a draft until saved.
            </p>
          )}
          <label className="route-name-field">
            Route name (optional)
            <input
              aria-label="Route name"
              value={name}
              placeholder="Named when saved"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <AssignmentJobs jobs={selected} onRemove={removeJob} />
          {!selected.length && (
            <p className="builder-empty">
              {!driverId
                ? "1. Select a driver. 2. Click postcode areas. 3. Review and save the assignment."
                : editing
                  ? "No jobs in this edit draft. Save Changes to release the original jobs, or Cancel Editing to keep them."
                  : "Click postcode tiles or map areas to include deliveries and collections. Use X to leave a job available."}
            </p>
          )}
          {selected.some(conflict) && (
            <p role="alert">
              Some jobs now belong to another assignment. Remove them before
              saving.
            </p>
          )}
          {editRoute?.changedSinceDispatch && (
            <strong className="redispatch-warning">
              Redispatch required · no instructions sent
            </strong>
          )}
          <details className="assignment-load">
            <summary>Load totals & advanced order</summary>
            <LoadSummary jobs={selected} title="Assignment load" compact />
            <p>
              Grouping is for review; saved stop order is retained. No route
              optimization or driver instructions.
            </p>
            <ol aria-label="Assignment stop order">
              {selected.map((j, i) => (
                <li key={j.id}>
                  <span>
                    {j.customer.name} · {j.postcode}
                  </span>
                  <button
                    aria-label={"Move " + j.customer.name + " up"}
                    disabled={!i}
                    onClick={() => move(j.id, selected[i - 1]?.id)}
                  >
                    ↑
                  </button>
                  <button
                    aria-label={"Move " + j.customer.name + " down"}
                    disabled={i === selected.length - 1}
                    onClick={() => move(j.id, selected[i + 2]?.id)}
                  >
                    ↓
                  </button>
                </li>
              ))}
            </ol>
            {aggregateCargo(selected).unknownCargoJobs > 0 && (
              <p>
                Timeline includes known quantities only; cargo information is
                incomplete.
              </p>
            )}
            {loadTimeline(
              {
                id: "preview",
                name: "Preview",
                date,
                driverId,
                stops: selected.map((j) => ({ id: j.id, jobId: j.id })),
                status: "Draft",
                color: "#d8b266",
                changedSinceDispatch: false,
              },
              selected,
            ).map((row, i) => (
              <p key={row.jobId}>
                After stop {i + 1}:{" "}
                {Object.entries(row.aboard)
                  .filter(([, n]) => n !== 0)
                  .map(([unit, n]) => n + " " + unitLabels[unit])
                  .join(" · ") || "No known remaining quantities"}
              </p>
            ))}
            {driverId && (
              <LoadSummary
                title="Overall driver workload"
                jobs={allJobs.filter(
                  (j) =>
                    j.date === date &&
                    j.driverId === driverId &&
                    j.status !== "Cancelled",
                )}
              />
            )}
          </details>
        </section>
      </div>
      <section className="todays-routes panel" aria-label="Today's Routes">
        <div className="routes-heading">
          <div>
            <h2>
              Today's Routes <small>{dayRoutes.length} assignments</small>
            </h2>
            <p>
              Expand a row to review jobs. Map visibility never changes
              assignments.
            </p>
          </div>
        </div>
        <div className="routes-table-scroll">
          <table aria-label="Saved driver assignments">
            <thead>
              <tr>
                {["Map", "Route", "Driver", "Postcodes", "Jobs", "Status"].map(
                  (h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {dayRoutes.map((route) => {
                const jobs = jobsOnRoute(route, state.jobs);
                const expanded = expandedRoutes.includes(route.id);
                const detailId = "assignment-details-" + route.id;
                return (
                  <Fragment key={route.id}>
                    <tr
                      className={
                        expanded ? "inspected assignment-row" : "assignment-row"
                      }
                      onClick={() => toggleExpanded(route.id)}
                    >
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={"Show " + route.name + " on map"}
                          checked={visible.includes(route.id)}
                          onChange={(e) =>
                            setVisible((ids) =>
                              e.target.checked
                                ? [...ids, route.id]
                                : ids.filter((id) => id !== route.id),
                            )
                          }
                        />
                        <span
                          className="route-colour"
                          style={{ background: route.color }}
                        />
                      </td>
                      <th scope="row">
                        <button
                          className="route-row-name"
                          aria-expanded={expanded}
                          aria-controls={detailId}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleExpanded(route.id);
                          }}
                        >
                          {expanded ? "▾ " : "▸ "}
                          {route.name}
                        </button>
                      </th>
                      <td>
                        {drivers.find((d) => d.id === route.driverId)?.name ??
                          "Unassigned"}
                      </td>
                      <td>
                        {[
                          ...new Set(jobs.map((j) => groupOf(j.postcode))),
                        ].join(" + ") || "—"}
                      </td>
                      <td>{jobs.length}</td>
                      <td>
                        <span
                          className={
                            "route-status-badge " + route.status.toLowerCase()
                          }
                        >
                          {route.status}
                        </span>
                        {route.changedSinceDispatch && (
                          <small>Redispatch required</small>
                        )}
                      </td>
                    </tr>
                    <tr hidden={!expanded}>
                      <td colSpan={6} className="assignment-expanded-cell">
                        <section
                          id={detailId}
                          className="saved-assignment-details"
                          aria-label={route.name + " details"}
                        >
                          <div className="saved-assignment-heading">
                            <h3>
                              {route.name} · {date}
                            </h3>
                            <div>
                              <button
                                disabled={route.status === "Completed"}
                                onClick={() => load(route)}
                              >
                                Edit Assignment
                              </button>
                              <button onClick={() => setManifestId(route.id)}>
                                Loading Manifest
                              </button>
                            </div>
                          </div>
                          {route.changedSinceDispatch && (
                            <p className="redispatch-warning">
                              Redispatch required · assignment changed; no
                              instructions sent.
                            </p>
                          )}
                          <AssignmentJobs jobs={jobs} />
                          {!jobs.length && (
                            <p>No current jobs in this assignment.</p>
                          )}
                          <div className="saved-assignment-footer">
                            <label>
                              Status
                              <select
                                aria-label={"Status for " + route.name}
                                value={route.status}
                                disabled={route.status === "Completed"}
                                onChange={(e) =>
                                  changeStatus(
                                    route,
                                    e.target.value as RouteStatus,
                                  )
                                }
                              >
                                {[
                                  "Draft",
                                  "Ready",
                                  "Dispatched",
                                  "Completed",
                                ].map((s) => (
                                  <option key={s}>{s}</option>
                                ))}
                              </select>
                            </label>
                            <p>
                              Dispatched is a planning label. No driver
                              instructions are sent.
                            </p>
                          </div>
                        </section>
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        {!dayRoutes.length && (
          <p className="builder-empty">
            No assignments yet. Select a driver, choose postcodes, then Save
            Driver Assignment.
          </p>
        )}
        <p className="builder-muted">
          {progress.collections.offRoute} off-route collections accounted for
          separately. Preview jobs remain unassigned until saved.
        </p>
      </section>
      <details className="off-route-panel panel">
        <summary>Advanced · Off-route collections</summary>
        <p>
          Independent collection assignments remain separate from saved route
          jobs.
        </p>
        {dated
          .filter(
            (j) =>
              j.type === "Collection" &&
              (showCancelled || j.status !== "Cancelled"),
          )
          .map((job) => (
            <div className="off-collection" key={job.id}>
              <AssignmentJobDetails job={job} />
              <select
                aria-label={
                  "Off-route driver for " +
                  job.customer.name +
                  " " +
                  job.postcode
                }
                disabled={!jobIsEligible(job)}
                value={
                  state.offRoute.find(
                    (a) => a.jobId === job.id && a.date === date,
                  )?.driverId ?? ""
                }
                onChange={(e) => offAssign(job, e.target.value)}
              >
                <option value="">Not assigned off route</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <JobActions job={job} onCancel={onCancel} onReopen={onReopen} />
            </div>
          ))}
      </details>
      {manifest && (
        <RouteManifest
          route={manifest}
          jobs={state.jobs}
          onClose={() => setManifestId("")}
        />
      )}
    </div>
  );
}
