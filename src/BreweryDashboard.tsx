import {
  ArrowRight,
  CalendarDays,
  CircleAlert,
  Clock3,
  Package,
  Truck,
} from "lucide-react";
import type { DeliveryRequest, WorkspaceState } from "./requestModels";
import {
  breweryRequestStatus,
  breweryStatuses,
  type breweryDashboard,
} from "./breweryQueries";
import { RequestNotesIndicator } from "./RequestDetails";
export const statusClass = (status: string) =>
  status.toLowerCase().replaceAll(" ", "-");
function ProductSummary({ request }: { request: DeliveryRequest }) {
  return (
    <div className="bp-product-summary">
      {request.collectionDescription && (
        <div>
          <strong>{request.collectionDescription}</strong>
        </div>
      )}
      {request.items.map((item) => (
        <div key={item.id}>
          <strong>
            {item.quantity} × {item.description}
          </strong>
          <small>{item.packagingLabel}</small>
        </div>
      ))}
    </div>
  );
}
export function BreweryRequestTable({
  requests,
  state,
  onView,
  onRevise,
}: {
  requests: DeliveryRequest[];
  state: WorkspaceState;
  onView: (id: string) => void;
  onRevise: (id: string) => void;
}) {
  if (!requests.length)
    return (
      <div className="bp-empty">
        <Package size={30} />
        <h3>No requests to show</h3>
        <p>
          Send a delivery or collection request to WDS to get started, or choose
          another status.
        </p>
      </div>
    );
  return (
    <div className="bp-table-scroll">
      <table className="bp-table">
        <thead>
          <tr>
            {[
              "Requested date",
              "Destination",
              "Product summary",
              "Type",
              "Request status",
              "Actions",
            ].map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {requests.map((request) => {
            const status = breweryRequestStatus(request, state);
            return (
              <tr
                key={request.id}
                className={status === "Needs Changes" ? "bp-needs-changes" : ""}
              >
                <td data-label="Requested date">
                  <time dateTime={request.date}>{request.date}</time>
                </td>
                <td data-label="Destination">
                  <strong>{request.destinationName || request.address}</strong>
                  <small>{request.postcode}</small>
                  <RequestNotesIndicator notes={request.notes} />
                </td>
                <td data-label="Products">
                  <ProductSummary request={request} />
                </td>
                <td data-label="Type">
                  <span className="bp-type">
                    <Truck size={16} />
                    {request.type}
                  </span>
                </td>
                <td data-label="Status">
                  <span className={"bp-status " + statusClass(status)}>
                    {status === "Needs Changes" ? "Changes Requested" : status}
                  </span>
                </td>
                <td data-label="Actions">
                  <button
                    aria-label={
                      "View " + (request.destinationName || request.address)
                    }
                    onClick={() => onView(request.id)}
                  >
                    View
                  </button>
                  {request.status === "Changes requested" && (
                    <button
                      className="bp-revise"
                      onClick={() => onRevise(request.id)}
                    >
                      Revise request
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
export function BreweryDashboard({
  state,
  data,
  onRequest,
  onProducts,
  onAll,
  onView,
  onRevise,
}: {
  state: WorkspaceState;
  data: ReturnType<typeof breweryDashboard>;
  onRequest: () => void;
  onProducts: () => void;
  onAll: () => void;
  onView: (id: string) => void;
  onRevise: (id: string) => void;
}) {
  const { counts, total, requests, upcoming } = data;
  const stats = [
    [
      "Awaiting Review",
      counts["Awaiting Review"],
      "Requests waiting for approval",
      Clock3,
    ],
    [
      "Accepted",
      counts.Accepted,
      "Approved requests awaiting completion",
      Truck,
    ],
    [
      "Needs Changes",
      counts["Needs Changes"],
      "Action required from you",
      CircleAlert,
    ],
    ["Total Requests", total, "All request records", Package],
  ] as const;
  let angle = 0;
  const slices = breweryStatuses.map((s, i) => {
    const start = angle;
    angle += total ? (counts[s] / total) * 100 : 0;
    return `var(--bp-status-${i}) ${start}% ${angle}%`;
  });
  return (
    <div className="bp-dashboard-grid">
      <div className="bp-primary">
        <button className="bp-cta" onClick={onRequest}>
          <span className="bp-cta-icon">
            <Truck size={32} />
          </span>
          <span>
            <strong>Request a Delivery or Collection</strong>
            <small>Send a new job to WDS for approval.</small>
          </span>
          <ArrowRight size={25} />
        </button>
        <section className="bp-stats" aria-label="Brewery request statistics">
          {stats.map(([label, count, note, Icon]) => (
            <article className="bp-stat" key={label} aria-label={label}>
              <div>
                <strong>{count}</strong>
                <Icon size={28} />
              </div>
              <h2>{label}</h2>
              <p>{note}</p>
            </article>
          ))}
        </section>
        {counts["Needs Changes"] > 0 && (
          <p className="bp-attention">
            <CircleAlert size={18} />
            {counts["Needs Changes"]} request(s) need your attention. Review
            Will's notes and revise below.
          </p>
        )}
        <section aria-label="Recent requests">
          <div className="bp-section-heading">
            <h2>Recent requests</h2>
            <button className="bp-link" onClick={onAll}>
              View All Requests <ArrowRight size={16} />
            </button>
          </div>
          <BreweryRequestTable
            requests={requests.slice(0, 5)}
            state={state}
            onView={onView}
            onRevise={onRevise}
          />
        </section>
      </div>
      <aside className="bp-information">
        <section className="bp-info-card" aria-label="Request status summary">
          <h2>Request status</h2>
          <div className="bp-chart-wrap">
            <div
              className="bp-donut"
              role="img"
              aria-label={
                total +
                " requests. " +
                breweryStatuses.map((s) => s + ": " + counts[s]).join(", ")
              }
              style={{
                background: total
                  ? `conic-gradient(${slices.join(",")})`
                  : "#334047",
              }}
            >
              <div>
                <strong>{total}</strong>
                <span>Total</span>
              </div>
            </div>
            <ul className="bp-legend">
              {breweryStatuses.map((s, i) => (
                <li key={s}>
                  <i style={{ background: `var(--bp-status-${i})` }} />
                  <strong>{counts[s]}</strong>
                  {s}
                </li>
              ))}
            </ul>
          </div>
          <p>
            Each request appears once. Completed and cancelled reflect linked
            jobs.
          </p>
        </section>
        <section
          className="bp-info-card"
          aria-label="Upcoming accepted deliveries"
        >
          <h2>
            <CalendarDays size={21} />
            Upcoming accepted deliveries
          </h2>
          {!upcoming.length ? (
            <p>No upcoming accepted deliveries.</p>
          ) : (
            <ul className="bp-upcoming">
              {upcoming.slice(0, 3).map((r) => (
                <li key={r.id}>
                  <button
                    aria-label={r.date + " " + (r.destinationName || r.address)}
                    onClick={() => onView(r.id)}
                  >
                    <time dateTime={r.date}>{r.date}</time>
                    <span>
                      <strong>{r.destinationName || r.address}</strong>
                      <small>
                        {r.items
                          .map((l) => `${l.quantity} × ${l.description}`)
                          .join(", ")}
                      </small>
                    </span>
                    <ArrowRight size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p>Requested dates only; arrival times are not confirmed.</p>
          <button className="bp-link" onClick={onAll}>
            View all my requests <ArrowRight size={15} />
          </button>
        </section>
        <section className="bp-info-card bp-quick" aria-label="Quick actions">
          <h2>Quick actions</h2>
          {(
            [
              [
                "Request a new delivery",
                "Send a job to WDS for approval",
                onRequest,
                Truck,
              ],
              [
                "Manage my products",
                "Add or edit your product list",
                onProducts,
                Package,
              ],
              [
                "View all my requests",
                "Check request status and history",
                onAll,
                CalendarDays,
              ],
            ] as const
          ).map(([label, note, action, Icon]) => (
            <button
              key={label}
              aria-label={label + " · " + note}
              onClick={action}
            >
              <Icon size={25} />
              <span>
                <strong>{label}</strong>
                <small>{note}</small>
              </span>
              <ArrowRight size={16} />
            </button>
          ))}
        </section>
      </aside>
    </div>
  );
}
