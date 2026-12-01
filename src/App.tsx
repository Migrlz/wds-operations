import { pendingBreweryRequests } from "./deliveryQueries";
import "./collection-requests.css";
import { BreweryPortal } from "./BreweryPortal";
import { DeliveriesPage } from "./DeliveriesPage";
import { useSharedWorkspace } from "./useSharedWorkspace";
import "./persistence.css";
import { pageFromHash, type WorkspacePage } from "./navigation";
import { CargoDetails } from "./CargoDetails";
import { AddJob } from "./AddJob";
import { cargoText } from "./cargo";
import { useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard,
  Truck,
  Package,
  Users,
  Map,
  Building2,
  Receipt,
  ChartNoAxesCombined,
  Settings,
  Plus,
  Check,
  Search,
  X,
  Box,
  CalendarDays,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { areaOf, drivers, money, statuses, summarize } from "./data";
import type { Job } from "./data";
import logo from "../assets/branding/wds-demo.svg";
import { resolvedJobs, routeForJob } from "./routeUtils";
import { routeMapViews } from "./mapRoutes";
import { RoutePlanner } from "./RoutePlanner";
import { JobActions } from "./JobActions";
import { ConfirmDialog } from "./ConfirmDialog";
import type { Confirmation } from "./ConfirmDialog";
import { PostcodeMap } from "./PostcodeMap";
import {
  emptyFilters,
  filterJobs,
  jobsForDate,
  localDateKey,
} from "./jobQueries";
import type { JobFilters } from "./jobQueries";
export function Sidebar({
  page,
  onNavigate,
}: {
  page: WorkspacePage;
  onNavigate: (page: WorkspacePage) => void;
}) {
  const items: [string, LucideIcon][] = [
    ["Dashboard", LayoutDashboard],
    ["Deliveries", Truck],
    ["Collections", Package],
    ["Drivers", Users],
    ["Routes & Zones", Map],
    ["Customers", Building2],
    ["Invoices", Receipt],
    ["Reports", ChartNoAxesCombined],
    ["Settings", Settings],
    ["Brewery Portal", Building2],
  ];
  return (
    <aside className="sidebar">
      <div className="workspace-label">WORKSPACE</div>
      <nav aria-label="Main navigation">
        {items.map(([name, Icon]) => {
          const destination: WorkspacePage | null =
            name === "Dashboard"
              ? "dashboard"
              : name === "Routes & Zones"
                ? "routes"
                : name === "Deliveries"
                  ? "deliveries"
                  : name === "Brewery Portal"
                    ? "brewery"
                    : null;
          return destination ? (
            <button
              key={name}
              className={"nav-item " + (page === destination ? "active" : "")}
              aria-current={page === destination ? "page" : undefined}
              onClick={() => onNavigate(destination)}
            >
              <Icon size={19} />
              <span>{name}</span>
            </button>
          ) : (
            <div key={name} className="nav-item">
              <Icon size={19} />
              <span>{name}</span>
              <small>Planned</small>
            </div>
          );
        })}
      </nav>
      <div className="sidebar-foot">
        <span className="live-dot" /> Local demo workspace
        <p>WDS Operations · Portfolio demo</p>
      </div>
    </aside>
  );
}
export function Header({
  onAdd,
  plannerDate,
  onPlanningDateChange,
  hideOperationsActions = false,
}: {
  onAdd: () => void;
  plannerDate?: string;
  onPlanningDateChange?: (date: string) => void;
  hideOperationsActions?: boolean;
}) {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(id);
  }, []);
  return (
    <header className={"header " + (plannerDate ? "builder-header" : "")}>
      <div className="brand">
        <img src={logo} alt="WDS Operations · Portfolio demo" />
        <div>
          <strong>OPERATIONS</strong>
          <span>TRANSPORT & LOGISTICS</span>
        </div>
      </div>
      {plannerDate && (
        <div className="route-header-title">
          <h1 id="page-title" tabIndex={-1}>
            Routes &amp; Zones
          </h1>
          <span>Plan and manage delivery routes · Demo data</span>
        </div>
      )}
      <div className="header-actions">
        {plannerDate ? (
          <label className="header-planning-date">
            Planning date
            <input
              aria-label="Planning date"
              type="date"
              value={plannerDate}
              onChange={(e) =>
                e.target.value && onPlanningDateChange?.(e.target.value)
              }
            />
          </label>
        ) : (
          <div className="date">
            <CalendarDays size={18} />
            <div>
              <small>Today · Local time</small>
              <b>
                {now.toLocaleDateString("en-GB", {
                  weekday: "short",
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                })}
              </b>
            </div>
          </div>
        )}
        {!hideOperationsActions && (
          <button className="gold-button" onClick={onAdd}>
            <Plus size={19} /> Add Delivery / Collection
          </button>
        )}
      </div>
    </header>
  );
}
export function KPICards({ jobs }: { jobs: Job[] }) {
  const s = summarize(jobs);
  const cards: [string, number, LucideIcon, string][] = [
    ["Active Jobs", s.active, Box, "Excludes cancelled records"],
    ["Deliveries", s.deliveries, Truck, "of active jobs"],
    ["Collections", s.collections, Package, "of active jobs"],
    ["Completed", s.completed, Check, "of active jobs"],
    ["Cancelled", s.cancelled, X, "of all records"],
  ];
  return (
    <section className="kpis" aria-label="Today’s job totals">
      {cards.map(([label, value, Icon, note], i) => (
        <article className="panel kpi" key={label}>
          <span className="kpi-icon">
            <Icon size={28} strokeWidth={1.5} />
          </span>
          <div>
            <span className="muted">{label}</span>
            <strong>{value}</strong>
            {i === 0 ? (
              <small>{note}</small>
            ) : (
              <div className="kpi-progress">
                <progress
                  aria-label={label + " share"}
                  value={value}
                  max={(label === "Cancelled" ? s.total : s.active) || 1}
                />
                <small>
                  {Math.round(
                    (value /
                      ((label === "Cancelled" ? s.total : s.active) || 1)) *
                      100,
                  )}
                  % {note}
                </small>
              </div>
            )}
          </div>
        </article>
      ))}
    </section>
  );
}
const areaNames: Record<string, string> = {
  N: "North",
  NW: "North West",
  W: "West",
  WC: "West Central",
  EC: "East Central",
  E: "East",
  SE: "South East",
  SW: "South West",
};
export function DriversPanel({
  jobs,
  assignmentLabels = {},
}: {
  jobs: Job[];
  assignmentLabels?: Record<string, string>;
}) {
  return (
    <section className="panel drivers-panel">
      <div className="panel-heading">
        <h2>Drivers Today</h2>
        <span className="count-label">{drivers.length} drivers</span>
      </div>
      {drivers.map((d, i) => {
        const assigned = jobs.filter(
          (j) => j.driverId === d.id && j.status !== "Cancelled",
        );
        const completed = assigned.filter(
          (j) => j.status === "Completed",
        ).length;
        return (
          <div className="driver" key={d.id}>
            <div className={"avatar avatar-" + i}>
              {d.name
                .split(" ")
                .map((n) => n[0])
                .join("")}
            </div>
            <div className="driver-info">
              <strong>{d.name}</strong>
              <small>
                {assigned.length} jobs · {d.area}
              </small>
              <progress
                aria-label={d.name + " job completion"}
                value={completed}
                max={assigned.length || 1}
              />
              <details className="driver-job-list">
                <summary>Assigned jobs ({assigned.length})</summary>
                <ul>
                  {assigned.map((job) => (
                    <li key={job.id}>
                      {job.customer.name} · {job.postcode} · {job.type}
                      <small>
                        {assignmentLabels[job.id] ?? "Direct assignment"} ·{" "}
                        {job.status}
                      </small>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
            <span className="driver-fraction">
              {completed}/{assigned.length}
              <small>done</small>
            </span>
          </div>
        );
      })}
      <div className="panel-note">
        Completion reflects assigned, non-cancelled jobs.
      </div>
    </section>
  );
}
export function RevenueSummary({ jobs }: { jobs: Job[] }) {
  const s = summarize(jobs);
  return (
    <section className="panel revenue">
      <div className="panel-heading">
        <h2>Daily Charge Summary</h2>
        <span className="count-label">Today</span>
      </div>
      <div className="estimate">
        <small>ESTIMATED CUSTOMER CHARGES</small>
        <strong>{money(s.estimated)}</strong>
        <span>Quoted values · not confirmed payments</span>
      </div>
      <div className="summary-row">
        <span>Delivery charges</span>
        <b>{money(s.delivery)}</b>
      </div>
      <div className="summary-row">
        <span>Collection charges</span>
        <b>{money(s.collection)}</b>
      </div>
      <div className="summary-counts">
        {[
          ["All job records", s.total],
          ["Active jobs", s.active],
          ["Cancelled jobs", s.cancelled],
          ["Completed jobs", s.completed],
          ["Pending jobs", s.pending],
        ].map(([label, value]) => (
          <div className="summary-row" key={label}>
            <span>{label}</span>
            <b>{value}</b>
          </div>
        ))}
      </div>
      <p className="panel-note">
        Cancelled jobs are excluded from estimated charges and active counts.
        All job records include all statuses.
        {s.unpriced > 0 && (
          <strong className="unpriced-notice">
            {" "}
            {s.unpriced} active jobs have charges not set; totals include quoted
            values only.
          </strong>
        )}
      </p>
    </section>
  );
}
export function JobsTable({
  jobs,
  filtered,
  filters,
  onFiltersChange,
  onCancel,
  onReopen,
}: {
  jobs: Job[];
  filtered: Job[];
  filters: JobFilters;
  onFiltersChange: (filters: JobFilters) => void;
  onCancel: (job: Job) => void;
  onReopen: (job: Job) => void;
}) {
  const { search, area, type, status } = filters;
  const setSearch = (search: string) => onFiltersChange({ ...filters, search });
  const setArea = (area: string) => onFiltersChange({ ...filters, area });
  const setType = (type: string) => onFiltersChange({ ...filters, type });
  const setStatus = (status: string) => onFiltersChange({ ...filters, status });
  return (
    <section className="panel jobs-panel">
      <div className="panel-heading">
        <h2>
          Today’s Jobs <span className="count-label">{jobs.length} jobs</span>
        </h2>
        <span className="eyebrow">DEMO OPERATIONS</span>
      </div>
      <div className="filters">
        <label className="search">
          <Search size={16} />
          <input
            aria-label="Search jobs"
            placeholder="Search customers, addresses, postcodes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter by postcode area"
          value={area}
          onChange={(e) => setArea(e.target.value)}
        >
          <option value="">All areas</option>
          {[...new Set(jobs.map((j) => areaOf(j.postcode)))].sort().map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
        <select
          aria-label="Filter by job type"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="">All types</option>
          <option>Delivery</option>
          <option>Collection</option>
        </select>
        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All statuses</option>
          {statuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <label className="cancelled-toggle">
        <input
          type="checkbox"
          checked={filters.showCancelled !== false}
          onChange={(e) =>
            onFiltersChange({ ...filters, showCancelled: e.target.checked })
          }
        />
        Show cancelled jobs
      </label>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {[
                "Customer",
                "Address / Area",
                "Postcode",
                "Job Type",
                "Load",
                "Assigned Driver",
                "Customer Charge",
                "Status",
                "Actions",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((j) => (
              <tr
                key={j.id}
                className={
                  j.status === "Cancelled" ? "cancelled-record" : undefined
                }
              >
                <td className="customer">{j.customer.name}</td>
                <td>{j.address}</td>
                <td className="postcode">{j.postcode}</td>
                <td>
                  <span className="type">
                    {j.type === "Delivery" ? (
                      <Truck size={15} />
                    ) : (
                      <Package size={15} />
                    )}{" "}
                    {j.type}
                  </span>
                </td>
                <td>
                  {cargoText(j)}
                  {j.items?.length || j.notes || j.collectionDescription ? (
                    <details className="job-product-details">
                      <summary>Product details / notes</summary>
                      <CargoDetails job={j} />
                    </details>
                  ) : null}
                </td>
                <td>
                  {drivers.find((d) => d.id === j.driverId)?.name ??
                    "Unassigned"}
                </td>
                <td className="charge">
                  {j.charge === undefined ? "Not set" : money(j.charge)}
                </td>
                <td>
                  <span className={"status " + j.status.toLowerCase()}>
                    <i />
                    {j.status}
                  </span>
                  {j.status === "Cancelled" && (
                    <small className="cancellation-meta">
                      {j.cancellation
                        ? new Date(j.cancellation.at).toLocaleString() +
                          " · " +
                          (j.cancellation.reason ?? "No reason given")
                        : "Cancellation time not recorded in sample record"}
                    </small>
                  )}
                </td>
                <td>
                  <JobActions job={j} onCancel={onCancel} onReopen={onReopen} />
                </td>
              </tr>
            ))}
            {!filtered.length && (
              <tr>
                <td colSpan={9} className="empty">
                  No jobs match these filters. Try another search or area.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="table-footer" aria-live="polite">
        Showing {filtered.length} of {jobs.length} jobs{" "}
        <span>Customer charges are estimates in GBP</span>
      </div>
    </section>
  );
}
export default function App() {
  const { state, dispatch, ready, error, retry } = useSharedWorkspace();
  const [adding, setAdding] = useState(false);
  const [recentJobId, setRecentJobId] = useState("");
  const pendingRequestCount = pendingBreweryRequests(state.requests).length;
  const [date, setDate] = useState(localDateKey());
  const [filters, setFilters] = useState<JobFilters>(emptyFilters);
  const [page, setPage] = useState<WorkspacePage>(pageFromHash);
  const [groups, setGroups] = useState<string[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const jobs = useMemo(
    () =>
      resolvedJobs({
        jobs: state.jobs,
        routes: state.routes,
        offRoute: state.offRoute,
      }),
    [state.jobs, state.routes, state.offRoute],
  );
  const datedJobs = jobsForDate(jobs, date);
  const filteredJobs = filterJobs(datedJobs, filters);
  const routeLayers = useMemo(
    () =>
      routeMapViews(
        state.routes.filter((r) => r.date === date && !!r.driverId),
        jobs,
      ),
    [state.routes, jobs, date],
  );
  const assignmentLabels = Object.fromEntries(
    datedJobs.map((j) => [
      j.id,
      routeForJob(state.routes, j.id)?.name ??
        (state.offRoute.some((a) => a.jobId === j.id)
          ? "Off route collection"
          : "Direct assignment"),
    ]),
  );
  useEffect(() => {
    const handle = () => setPage(pageFromHash());
    window.addEventListener("hashchange", handle);
    return () => window.removeEventListener("hashchange", handle);
  }, []);
  useEffect(() => {
    document.getElementById("page-title")?.focus();
  }, [page]);
  const navigate = (target: WorkspacePage) => {
    setPage(target);
    window.location.hash = target;
  };
  const openPlanner = (district: string) => {
    setGroups([district]);
    navigate("routes");
  };
  const cancelJob = (job: Job) =>
    setConfirmation({
      title: "Cancel job?",
      description:
        job.customer.name +
        " · " +
        job.postcode +
        ". The original record and charge will be retained. Active route stops and driver workload will be removed. Dispatched routes will be flagged as changed. If loading or travelling has started, operational follow-up may be required. No driver notification is sent.",
      confirmLabel: "Cancel job",
      askReason: true,
      onConfirm: (reason) =>
        dispatch({
          type: "cancel",
          expectedVersion: job.version,
          jobId: job.id,
          reason,
          at: new Date().toISOString(),
        }),
    });
  const reopenJob = (job: Job) =>
    setConfirmation({
      title: "Reopen cancelled job?",
      description:
        job.customer.name +
        " will become Pending and unassigned. Previous driver and route assignments will not be restored. Cancellation history is retained.",
      confirmLabel: "Reopen job",
      onConfirm: () =>
        dispatch({
          type: "reopen",
          jobId: job.id,
          expectedVersion: job.version,
        }),
    });
  const areas = Object.entries(
    datedJobs
      .filter((j) => j.status !== "Cancelled")
      .reduce<Record<string, number>>((acc, j) => {
        const a = areaOf(j.postcode);
        acc[a] = (acc[a] ?? 0) + 1;
        return acc;
      }, {}),
  ).sort(([a], [b]) => a.localeCompare(b));
  if (!ready)
    return (
      <main className="connection-start">
        <h1>WDS shared development workspace</h1>
        <p role={error ? "alert" : "status"}>
          {error || "Connecting to the local API…"}
        </p>
        <p>
          Start the Go API and verify PostgreSQL access. No local demo fallback
          is used.
        </p>
        <button onClick={() => void retry()}>Retry connection</button>
      </main>
    );
  return (
    <>
      <div
        className={"connection-status " + (error ? "connection-error" : "")}
        role={error ? "alert" : "status"}
      >
        {error ||
          "Connected to shared local development database · Demo accounts are not authentication"}
        {error && (
          <button onClick={() => void retry()}>Retry connection</button>
        )}
      </div>
      {page !== "brewery" && (
        <Header
          hideOperationsActions={false}
          onAdd={() => setAdding(true)}
          plannerDate={page === "routes" ? date : undefined}
          onPlanningDateChange={(next) => {
            setDate(next);
            setGroups([]);
            setSelectedRouteId("");
          }}
        />
      )}
      <div
        className={
          page === "brewery" ? "app-shell brewery-app-shell" : "app-shell"
        }
      >
        {page !== "brewery" && <Sidebar page={page} onNavigate={navigate} />}
        <main>
          {page === "dashboard" && (
            <div className="page-heading">
              <div>
                <div className="eyebrow">YOUR DAILY OVERVIEW</div>
                <h1 id="page-title" tabIndex={-1}>
                  Operations Dashboard
                </h1>
              </div>
              <span className="demo-badge">
                <span />
                Demo Data
              </span>
            </div>
          )}
          {page === "brewery" ? (
            <BreweryPortal
              state={state}
              dispatch={dispatch}
              date={date}
              onOperations={navigate}
            />
          ) : page === "deliveries" ? (
            <DeliveriesPage
              state={state}
              dispatch={dispatch}
              recentJobId={recentJobId}
            />
          ) : page === "routes" ? (
            <RoutePlanner
              state={state}
              dispatch={dispatch}
              date={date}
              onDateChange={setDate}
              groups={groups}
              onGroupsChange={setGroups}
              selectedRouteId={selectedRouteId}
              onSelectRoute={setSelectedRouteId}
              confirm={setConfirmation}
              onCancel={cancelJob}
              onReopen={reopenJob}
            />
          ) : (
            <>
              <button
                className="dashboard-request-indicator"
                onClick={() => navigate("deliveries")}
                aria-label={
                  "New Brewery Requests: " +
                  pendingRequestCount +
                  ". View New Requests"
                }
              >
                <Package size={20} aria-hidden="true" />
                <strong>New Brewery Requests</strong>
                <span className="dashboard-request-count" aria-live="polite">
                  {pendingRequestCount}
                </span>
                <span>
                  {pendingRequestCount
                    ? "Delivery & collection requests · All dates"
                    : "No requests awaiting review"}
                </span>
                <span className="dashboard-request-link">
                  View New Requests →
                </span>
              </button>
              <div className="dashboard-controls">
                <label>
                  Dashboard date{" "}
                  <input
                    aria-label="Dashboard date"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => e.target.value && setDate(e.target.value)}
                  />
                </label>
                <p>
                  Sample customer names only · All orders, loads and charges are
                  fictional.
                  <br />
                  Summaries: all records on {date}. Active jobs exclude
                  cancelled. Map and table share filters.
                </p>
              </div>
              <KPICards jobs={datedJobs} />
              <p className="metrics-definition">
                {datedJobs.length} total records ·{" "}
                {datedJobs.filter((j) => j.status === "Cancelled").length}{" "}
                cancelled. Active deliveries and collections exclude cancelled;
                completed records remain in active totals. Charges are
                estimates.
              </p>
              <div className="overview">
                <section className="panel areas">
                  <div className="panel-heading">
                    <h2>Jobs by Postcode Area</h2>
                  </div>
                  {areas.map(([a, n], i) => (
                    <div className="area-row" key={a}>
                      <span className={"area-dot color-" + i} />
                      <span>
                        {areaNames[a] ?? a} <small>({a})</small>
                      </span>
                      <b>{n}</b>
                    </div>
                  ))}
                  <p className="panel-note">
                    All non-cancelled jobs on {date}, grouped by postcode area.
                  </p>
                </section>
                <PostcodeMap
                  jobs={filteredJobs}
                  date={date}
                  routeLayers={routeLayers}
                  onOpenPlanner={openPlanner}
                  onDistrictClick={openPlanner}
                />
                <DriversPanel
                  jobs={datedJobs}
                  assignmentLabels={assignmentLabels}
                />
              </div>
              <div className="bottom-grid">
                <JobsTable
                  jobs={datedJobs}
                  filtered={filteredJobs}
                  filters={filters}
                  onFiltersChange={setFilters}
                  onCancel={cancelJob}
                  onReopen={reopenJob}
                />
                <RevenueSummary jobs={datedJobs} />
              </div>
            </>
          )}
          <footer>
            WDS Operations · Portfolio demo
            <span>
              Fictional demo orders · Requests, jobs and assignments persist
              locally · No driver notifications
            </span>
          </footer>
          <div className="operations-message" role="status" aria-live="polite">
            {state.message}
          </div>
        </main>
      </div>
      {adding && (
        <AddJob
          date={date}
          onClose={() => setAdding(false)}
          onSave={async (job) => {
            const saved = await dispatch({
              type: "addJob",
              job:
                job.status === "Cancelled"
                  ? {
                      ...job,
                      driverId: "",
                      cancellation: {
                        at: new Date().toISOString(),
                        reason: "Created as cancelled sample record",
                        previousStatus: "Pending",
                        previousDriverId: job.driverId,
                        previousRouteIds: [],
                      },
                    }
                  : job,
            });
            if (saved === false) return;
            if (job.date !== date) {
              setDate(job.date);
              setGroups([]);
              setSelectedRouteId("");
            }
            setRecentJobId(job.id);
            setAdding(false);
          }}
        />
      )}
      {confirmation && (
        <ConfirmDialog
          confirmation={confirmation}
          onClose={() => setConfirmation(null)}
        />
      )}
    </>
  );
}

