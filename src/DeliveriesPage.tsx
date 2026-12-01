import { useState } from "react";
import {
  Search,
  MessageSquare,
  CheckCircle2,
  SlidersHorizontal,
  ArrowUpRight,
} from "lucide-react";
import { drivers, statuses, type Job } from "./data";
import type { DeliveryRequest, WorkspaceState } from "./requestModels";
import type { WorkspaceDispatch } from "./workspaceState";
import { cargoText } from "./cargo";
import { lineName } from "./catalogue";
import { resolvedJobs } from "./routeUtils";
import {
  emptyDeliveryFilters,
  pendingBreweryRequests,
  managementRequests,
  operationalDeliveries,
  type DeliveryFilters,
} from "./deliveryQueries";
import {
  DeliveryDetailsPanel,
  EmptyDeliveryDetails,
} from "./DeliveryDetailsPanel";
import "./deliveries-management.css";
type Section = "New Requests" | "Accepted" | "All Deliveries";
export function DeliveriesPage({
  state,
  dispatch,
  recentJobId,
}: {
  state: WorkspaceState;
  dispatch: WorkspaceDispatch;
  recentJobId?: string;
}) {
  const [section, setSection] = useState<Section>("New Requests"),
    [filters, setFilters] = useState<DeliveryFilters>({
      ...emptyDeliveryFilters,
    }),
    [approval, setApproval] = useState("open"),
    [reviewId, setReviewId] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const attention = pendingBreweryRequests(state.requests).length,
    accepted = state.requests.filter((r) => r.status === "Accepted").length;
  const requests = managementRequests(
      state.requests,
      section === "Accepted" ? "Accepted" : "New Requests",
      filters,
      approval,
    ),
    jobs = operationalDeliveries(state, filters);
  const review = state.requests.find((r) => r.id === reviewId),
    job = resolvedJobs(state).find(
      (j) => j.id === (review?.acceptedJobId ?? reviewId),
    ),
    recent = state.jobs.find((j) => j.id === recentJobId);
  const update = (values: Partial<DeliveryFilters>) =>
    setFilters((current) => ({ ...current, ...values }));
  const clear = () => {
    setFilters({ ...emptyDeliveryFilters });
    setApproval("open");
  };
  const showAdded = () => {
    clear();
    setSection("All Deliveries");
    setReviewId(recent!.id);
  };
  const reviewJob = (job: Job) =>
    setReviewId(
      state.requests.find((r) => r.acceptedJobId === job.id)?.id ?? job.id,
    );
  const quickAccept = (request: DeliveryRequest) => {
    setReviewId(request.id);
    dispatch({
      type: "reviewRequest",
      id: request.id,
      status: "Accepted",
      note: notes[request.id],
      at: new Date().toISOString(),
    });
  };
  const filtered = !!(
    filters.search ||
    filters.date ||
    filters.type ||
    (section === "All Deliveries" && (filters.status || filters.source)) ||
    (section === "New Requests" && approval !== "open")
  );
  return (
    <div className="deliveries-management dm-workspace">
      <header className="dm-titlebar">
        <div>
          <span className="eyebrow">OPERATIONS WORKSPACE</span>
          <h1 id="page-title" tabIndex={-1}>
            Deliveries
          </h1>
          <p>Manage brewery requests, deliveries and collections.</p>
        </div>
        <div className="dm-attention">
          <span>{attention}</span>
          <div>
            <strong>New requests</strong>
            <small>Awaiting your review</small>
          </div>
        </div>
      </header>
      {recent && (
        <section className="dm-created-notice" role="status">
          <CheckCircle2 size={19} aria-hidden="true" />
          <div>
            <strong>{recent.type} added successfully.</strong>
            <span>
              {recent.customer.name} · {recent.postcode} · Scheduled{" "}
              {recent.date}. Saved as an operational job; no brewery approval
              needed.
            </span>
          </div>
          <button onClick={showAdded}>
            View in All Deliveries <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        </section>
      )}
      <nav className="dm-tabs" aria-label="Deliveries sections">
        {(["New Requests", "Accepted", "All Deliveries"] as const).map(
          (tab) => (
            <button
              key={tab}
              aria-label={tab}
              aria-pressed={section === tab}
              onClick={() => setSection(tab)}
            >
              {tab}
              <span>
                {tab === "New Requests"
                  ? attention
                  : tab === "Accepted"
                    ? accepted
                    : state.jobs.length}
              </span>
            </button>
          ),
        )}
      </nav>
      <div className="dm-scope-note">
        <strong>
          {section === "New Requests"
            ? "Brewery requests awaiting review"
            : section === "Accepted"
              ? "Accepted brewery requests only"
              : "All operational deliveries & collections"}
        </strong>
        <span>
          {section === "All Deliveries"
            ? "Includes internal, accepted, assigned, completed and cancelled jobs. All scheduled dates are shown unless you filter."
            : "Internal jobs go straight to All Deliveries. Request approval is separate from job status."}
        </span>
      </div>
      <section className="dm-filterbar" aria-label="Delivery filters">
        <label className="dm-search">
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">Search deliveries</span>
          <input
            aria-label="Search deliveries"
            placeholder="Search brewery, destination or postcode"
            value={filters.search}
            onChange={(e) => update({ search: e.target.value })}
          />
        </label>
        <label>
          Scheduled date
          <input
            aria-label="Filter scheduled date"
            type="date"
            value={filters.date}
            onChange={(e) => update({ date: e.target.value })}
          />
        </label>
        <label>
          Type
          <select
            aria-label="Filter delivery type"
            value={filters.type}
            onChange={(e) =>
              update({ type: e.target.value as DeliveryFilters["type"] })
            }
          >
            <option value="">Deliveries & collections</option>
            <option>Delivery</option>
            <option>Collection</option>
          </select>
        </label>
        {section === "All Deliveries" ? (
          <>
            <label>
              Status
              <select
                aria-label="Filter operational status"
                value={filters.status}
                onChange={(e) =>
                  update({
                    status: e.target.value as DeliveryFilters["status"],
                  })
                }
              >
                <option value="">All statuses</option>
                {statuses.map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </label>
            <label>
              Source
              <select
                aria-label="Filter job source"
                value={filters.source}
                onChange={(e) =>
                  update({
                    source: e.target.value as DeliveryFilters["source"],
                  })
                }
              >
                <option value="">All sources</option>
                <option value="internal">Created internally</option>
                <option value="brewery">Accepted brewery</option>
              </select>
            </label>
            <label>
              Sort
              <select
                aria-label="Sort deliveries"
                value={filters.sort}
                onChange={(e) =>
                  update({ sort: e.target.value as DeliveryFilters["sort"] })
                }
              >
                <option value="recent">Recently added</option>
                <option value="scheduled">Scheduled date</option>
              </select>
            </label>
          </>
        ) : section === "New Requests" ? (
          <label>
            Approval status
            <select
              aria-label="Filter request status"
              value={approval}
              onChange={(e) => setApproval(e.target.value)}
            >
              <option value="open">Awaiting review / changes</option>
              <option>New</option>
              <option>Changes requested</option>
              <option>Rejected</option>
              <option value="all">All unaccepted requests</option>
            </select>
          </label>
        ) : null}
        <button className="dm-clear" onClick={clear}>
          <SlidersHorizontal size={15} aria-hidden="true" />
          Clear filters
        </button>
      </section>
      <div className="dm-content">
        <section className="dm-table-panel" aria-label={section}>
          <header>
            <h2>{section}</h2>
            <span>
              {section === "All Deliveries" ? jobs.length : requests.length}{" "}
              records{filtered ? " · Filtered" : ""}
            </span>
          </header>
          <div
            className="dm-table-scroll"
            tabIndex={0}
            role="region"
            aria-label={section + " table"}
          >
            {section === "All Deliveries" ? (
              <table className="dm-table" aria-label="Operational deliveries">
                <thead>
                  <tr>
                    {[
                      "Date",
                      "Customer / source",
                      "Destination / postcode",
                      "Products",
                      "Driver / type",
                      "Status",
                      "Notes",
                      "Actions",
                    ].map((title) => (
                      <th key={title} scope="col">
                        {title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((item) => (
                    <JobRow
                      key={item.id}
                      job={item}
                      recent={item.id === recentJobId}
                      selected={item.id === job?.id}
                      onReview={() => reviewJob(item)}
                    />
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="dm-table" aria-label="Brewery requests">
                <thead>
                  <tr>
                    {[
                      "Brewery",
                      "Destination / postcode",
                      "Requested",
                      "Products",
                      "Notes",
                      "Request status",
                      "Actions",
                    ].map((title) => (
                      <th key={title} scope="col">
                        {title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {requests.map((request) => (
                    <RequestRow
                      key={request.id}
                      request={request}
                      selected={request.id === reviewId}
                      onReview={() => setReviewId(request.id)}
                      onAccept={() => quickAccept(request)}
                    />
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {(section === "All Deliveries" ? !jobs.length : !requests.length) && (
            <div className="dm-empty">
              <Search size={24} aria-hidden="true" />
              <h3>
                {filtered
                  ? "No matching records"
                  : "No records in this section"}
              </h3>
              <p>
                {section === "All Deliveries"
                  ? "Internal jobs appear here immediately, including future dates. Clear filters to see every operational record."
                  : "Brewery requests appear here. Internally created jobs are available in All Deliveries."}
              </p>
              <button
                onClick={() => {
                  clear();
                  if (section !== "All Deliveries")
                    setSection("All Deliveries");
                }}
              >
                {section === "All Deliveries"
                  ? "Reset filters"
                  : "Go to All Deliveries"}
              </button>
            </div>
          )}
          <footer className="dm-table-footer">
            <span>
              {filters.date
                ? "Scheduled " + filters.date
                : "All scheduled dates"}{" "}
              ·{" "}
              {section === "All Deliveries"
                ? "Approval is not required for internal jobs"
                : "No notifications sent"}
            </span>
            {section === "All Deliveries" && (
              <small>Cancelled records remain available.</small>
            )}
          </footer>
        </section>
        {review || job ? (
          <DeliveryDetailsPanel
            key={reviewId}
            request={review}
            job={job}
            dispatch={dispatch}
            note={notes[reviewId] ?? ""}
            onNoteChange={(value) =>
              setNotes((current) => ({ ...current, [reviewId]: value }))
            }
            onClose={() => setReviewId("")}
          />
        ) : (
          <EmptyDeliveryDetails />
        )}
      </div>
    </div>
  );
}
function NotesCell({ job }: { job: Pick<Job, "notes" | "items"> }) {
  return (
    <td data-label="Notes">
      {job.notes?.trim() || job.items?.some((line) => line.notes?.trim()) ? (
        <span className="dm-notes" title="Instructions / notes available">
          <MessageSquare size={16} aria-hidden="true" />
          <span className="sr-only">Instructions / notes</span>
        </span>
      ) : (
        <span className="dm-dash" aria-label="No instructions">
          —
        </span>
      )}
    </td>
  );
}
function ProductsCell({ job }: { job: Job | DeliveryRequest }) {
  const products = job.items?.length
    ? job.items
        .map((line) => line.quantity + " " + line.unit + " × " + lineName(line))
        .join(" · ")
    : job.collectionDescription
      ? ""
      : "brewery" in job
        ? "No product quantities supplied"
        : cargoText(job);
  const summary = [job.collectionDescription, products]
    .filter(Boolean)
    .join(" · ");
  return (
    <td data-label="Products / collection">
      <span className="dm-product-summary" title={summary}>
        {summary}
      </span>
    </td>
  );
}
function RequestRow({
  request,
  selected,
  onReview,
  onAccept,
}: {
  request: DeliveryRequest;
  selected: boolean;
  onReview: () => void;
  onAccept: () => void;
}) {
  return (
    <tr className={selected ? "dm-selected" : ""} onClick={onReview}>
      <td data-label="Brewery">
        <strong>{request.brewery.name}</strong>
        <small>{request.type}</small>
      </td>
      <td data-label="Destination">
        <strong>{request.destinationName || request.address}</strong>
        <small>{request.postcode}</small>
      </td>
      <td data-label="Requested">{request.date}</td>
      <ProductsCell job={request} />
      <NotesCell job={request} />
      <td data-label="Request status">
        <span
          className={
            "dm-status " + request.status.toLowerCase().replaceAll(" ", "-")
          }
        >
          {request.status}
        </span>
      </td>
      <td data-label="Actions" onClick={(e) => e.stopPropagation()}>
        <div className="dm-row-actions">
          {request.status === "New" && (
            <button
              className="dm-accept"
              aria-label={
                "Accept " +
                (request.destinationName || request.address) +
                " " +
                request.brewery.name
              }
              onClick={onAccept}
            >
              Accept
            </button>
          )}
          <button
            aria-label={
              "Review " +
              (request.destinationName || request.address) +
              " " +
              request.brewery.name
            }
            onClick={onReview}
          >
            Review
          </button>
        </div>
      </td>
    </tr>
  );
}
function JobRow({
  job,
  recent,
  selected,
  onReview,
}: {
  job: Job;
  recent: boolean;
  selected: boolean;
  onReview: () => void;
}) {
  return (
    <tr
      className={(selected ? "dm-selected " : "") + (recent ? "dm-recent" : "")}
      onClick={onReview}
    >
      <td data-label="Date">
        {job.date}
        {recent && <small className="dm-new-label">Recently added</small>}
      </td>
      <td data-label="Customer / source">
        <strong>{job.customer.name}</strong>
        <small>
          {job.requestId ? "Accepted brewery" : "Created internally"}
        </small>
      </td>
      <td data-label="Destination">
        <strong>{job.address}</strong>
        <small>{job.postcode}</small>
      </td>
      <ProductsCell job={job} />
      <td data-label="Driver / type">
        <span>
          {drivers.find((driver) => driver.id === job.driverId)?.name ??
            "Unassigned"}
        </span>
        <small>{job.type}</small>
      </td>
      <td data-label="Status">
        <span className={"dm-status " + job.status.toLowerCase()}>
          {job.status}
        </span>
      </td>
      <NotesCell job={job} />
      <td data-label="Actions" onClick={(e) => e.stopPropagation()}>
        <button
          aria-label={"Review job " + job.customer.name + " " + job.postcode}
          onClick={onReview}
        >
          Review
        </button>
      </td>
    </tr>
  );
}
