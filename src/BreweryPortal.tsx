import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Building2,
  LayoutDashboard,
  ListChecks,
  Menu,
  Package,
  Truck,
  X,
} from "lucide-react";
import { catalogueCustomers } from "./catalogue";
import type { WorkspaceDispatch } from "./workspaceState";
import type { WorkspaceState } from "./requestModels";
import type { WorkspacePage } from "./navigation";
import { CatalogueEditor } from "./CatalogueEditor";
import { BreweryRequestForm } from "./BreweryRequestForm";
import { RequestDetails } from "./RequestDetails";
import { BreweryDashboard, BreweryRequestTable } from "./BreweryDashboard";
import {
  breweryDashboard,
  breweryRequestStatus,
  breweryStatuses,
  type BreweryStatus,
} from "./breweryQueries";
import { localDateKey } from "./jobQueries";
import "./requests.css";
import "./brewery-dashboard.css";
export type BreweryPage =
  "Dashboard" | "Request Delivery" | "My Requests" | "My Products";
const pages = [
  ["Dashboard", LayoutDashboard],
  ["Request Delivery", Truck],
  ["My Requests", ListChecks],
  ["My Products", Package],
] as const;
export function BreweryPortal({
  state,
  dispatch,
  date,
  onOperations,
}: {
  state: WorkspaceState;
  dispatch: WorkspaceDispatch;
  date: string;
  onOperations: (page: WorkspacePage) => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  const [breweryId, setBreweryId] = useState(catalogueCustomers[0].id);
  const [page, setPage] = useState<BreweryPage>("Dashboard");
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [viewId, setViewId] = useState("");
  const [filter, setFilter] = useState<BreweryStatus | "">("");
  useEffect(() => {
    title.current?.focus();
  }, [page, breweryId]);
  const brewery = catalogueCustomers.find((b) => b.id === breweryId)!;
  const data = breweryDashboard(state, breweryId, localDateKey(new Date()));
  const revision = data.requests.find(
    (r) => r.id === editing && r.status === "Changes requested",
  );
  const selected = data.requests.find((r) => r.id === viewId);
  const navigate = (next: BreweryPage) => {
    setPage(next);
    setMenuOpen(false);
  };
  const revise = (id: string) => {
    setViewId("");
    setEditing(id);
    navigate("Request Delivery");
  };
  const showAll = () => {
    setFilter("");
    navigate("My Requests");
  };
  return (
    <div className="bp-shell request-workspace">
      <aside className="bp-sidebar">
        <div className="bp-identity">
          <span className="bp-monogram">
            <Building2 size={30} />
          </span>
          <strong>{brewery.name}</strong>
          <span>Brewery Portal</span>
        </div>
        <button
          className="bp-menu-toggle"
          aria-expanded={menuOpen}
          aria-controls="brewery-navigation"
          onClick={() => setMenuOpen((v) => !v)}
        >
          <Menu size={18} /> Brewery menu
        </button>
        <nav
          id="brewery-navigation"
          aria-label="Brewery navigation"
          className={menuOpen ? "is-open" : ""}
        >
          {pages.map(([name, Icon]) => (
            <button
              key={name}
              aria-current={page === name ? "page" : undefined}
              onClick={() => navigate(name)}
            >
              <Icon size={21} />
              {name}
            </button>
          ))}
        </nav>
        <div className="bp-sidebar-bottom">
          <label>
            Demo brewery account
            <select
              value={breweryId}
              onChange={(e) => {
                setBreweryId(e.target.value);
                setEditing("");
                setSubmitted("");
                setViewId("");
                setFilter("");
                setMenuOpen(false);
              }}
            >
              {catalogueCustomers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <small>Non-secure demo switching · No login</small>
          <details className="bp-operations">
            <summary>Internal operations demo</summary>
            <nav aria-label="Internal demo navigation">
              <button onClick={() => onOperations("dashboard")}>
                Operations Dashboard
              </button>
              <button onClick={() => onOperations("deliveries")}>
                Deliveries
              </button>
              <button onClick={() => onOperations("routes")}>
                Routes &amp; Zones
              </button>
            </nav>
          </details>
        </div>
      </aside>
      <div className="bp-content">
        <header className="bp-welcome">
          <div>
            <span className="bp-eyebrow">WDS · BREWERY PORTAL</span>
            <h1 ref={title} id="page-title" tabIndex={-1}>
              {page === "Dashboard" ? "Welcome, " + brewery.name : page}
            </h1>
            <p>Manage your delivery requests and products.</p>
          </div>
          <div className="bp-account">
            <Building2 size={30} />
            <div>
              <strong>{brewery.name}</strong>
              <span>Demo brewery account</span>
            </div>
          </div>
        </header>
        <div className="bp-body">
          <p className="bp-demo">
            Demo functionality only. Non-secure account switching; requests,
            catalogues and jobs are stored in the local development database. No
            notifications are sent. Real accounts will require server-enforced
            access control.
          </p>
          {data.requests.some((r) => r.id === submitted) && (
            <section className="request-confirmation" role="status">
              <strong>Request received for review</strong>
              <p>
                Reference {submitted.slice(0, 8)} ·{" "}
                {data.requests.find((r) => r.id === submitted)?.status}. Will
                must accept it before it becomes an active job. No messages
                sent.
              </p>
              <button onClick={() => setViewId(submitted)}>
                View submitted request
              </button>
              <button
                aria-label="Dismiss request confirmation"
                onClick={() => setSubmitted("")}
              >
                <X size={16} />
              </button>
            </section>
          )}
          {page === "Dashboard" && (
            <BreweryDashboard
              state={state}
              data={data}
              onRequest={() => {
                setEditing("");
                navigate("Request Delivery");
              }}
              onProducts={() => navigate("My Products")}
              onAll={showAll}
              onView={setViewId}
              onRevise={revise}
            />
          )}
          {page === "Request Delivery" && (
            <BreweryRequestForm
              key={breweryId + editing + submitted}
              breweryId={breweryId}
              state={state}
              date={date}
              revision={revision}
              onCancel={() => {
                setEditing("");
                showAll();
              }}
              onSubmit={async (input) => {
                const saved = await dispatch({
                  type: "submitRequest",
                  input,
                  resubmit: !!revision,
                });
                if (saved === false) return false;
                setSubmitted(input.id);
                setEditing("");
                showAll();
              }}
            />
          )}
          {page === "My Requests" && (
            <section aria-label="My requests" className="bp-requests">
              <div className="bp-section-heading">
                <div>
                  <h2>
                    My Requests <span>{data.total}</span>
                  </h2>
                  <p>
                    All dates and history for {brewery.name}. Approval and job
                    progress are separate.
                  </p>
                </div>
                <label>
                  Request status
                  <select
                    value={filter}
                    onChange={(e) =>
                      setFilter(e.target.value as BreweryStatus | "")
                    }
                  >
                    <option value="">All statuses</option>
                    {breweryStatuses.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
              </div>
              <BreweryRequestTable
                requests={data.requests.filter(
                  (r) => !filter || breweryRequestStatus(r, state) === filter,
                )}
                state={state}
                onView={setViewId}
                onRevise={revise}
              />
            </section>
          )}
          {page === "My Products" && (
            <section aria-label="My products">
              <h2>My Products</h2>
              <p className="request-muted">
                Your brewery's products and packaging options.
              </p>
              <CatalogueEditor
                key={breweryId}
                breweryId={breweryId}
                products={state.breweryProducts}
                dispatch={dispatch}
              />
            </section>
          )}
        </div>
        <footer className="bp-footer">
          WDS Operations · Portfolio demo · Brewery demo · Shared local development
          database
        </footer>
      </div>
      {selected && (
        <BreweryDetails onClose={() => setViewId("")}>
          <div className="bp-section-heading">
            <h2>Request details</h2>
            <button
              aria-label="Close brewery request details"
              onClick={() => setViewId("")}
            >
              <X size={20} />
            </button>
          </div>
          <p className="bp-current-status">
            Current status:{" "}
            <strong>{breweryRequestStatus(selected, state)}</strong>
          </p>
          <RequestDetails request={selected} />
          {selected.status === "Changes requested" && (
            <button className="gold-button" onClick={() => revise(selected.id)}>
              Revise request <ArrowRight size={16} />
            </button>
          )}
        </BreweryDetails>
      )}
    </div>
  );
}
function BreweryDetails({
  children,
  onClose,
}: {
  children: React.ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const node = ref.current;
    node?.showModal();
    return () => {
      node?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, []);
  return (
    <dialog
      className="bp-details request-review"
      aria-label="Brewery request details"
      ref={ref}
      onCancel={onClose}
    >
      {children}
    </dialog>
  );
}
