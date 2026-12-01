import { useEffect, useRef, useState } from "react";
import { X, FileText, Truck } from "lucide-react";
import { drivers, money, type Job } from "./data";
import type { DeliveryRequest } from "./requestModels";
import type { WorkspaceDispatch } from "./workspaceState";
import { RequestDetails } from "./RequestDetails";
import { CargoDetails } from "./CargoDetails";
function useCompactDetails() {
  const [compact, setCompact] = useState(
    () => window.matchMedia?.("(max-width: 850px)").matches ?? false,
  );
  useEffect(() => {
    const media = window.matchMedia?.("(max-width: 850px)");
    if (!media) return;
    const update = () => setCompact(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return compact;
}
export function DeliveryDetailsPanel({
  request,
  job,
  dispatch,
  onClose,
  note,
  onNoteChange,
}: {
  request?: DeliveryRequest;
  job?: Job;
  dispatch: WorkspaceDispatch;
  onClose: () => void;
  note: string;
  onNoteChange: (note: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    close = useRef<HTMLButtonElement>(null),
    compact = useCompactDetails();
  const [error, setError] = useState("");
  useEffect(() => {
    const previous = document.activeElement,
      node = dialog.current;
    if (compact) node?.showModal();
    else node?.setAttribute("open", "");
    close.current?.focus({ preventScroll: true });
    return () => {
      node?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, [compact]);
  const review = async (
    status: "Accepted" | "Changes requested" | "Rejected",
  ) => {
    if (!request) return;
    if (status !== "Accepted" && !note.trim()) {
      setError("Enter a review note explaining the changes or rejection.");
      return;
    }
    setError("");
    const saved = await dispatch({
      type: "reviewRequest",
      id: request.id,
      status,
      note,
      at: new Date().toISOString(),
    });
    if (saved === false) return;
    onNoteChange("");
  };
  return (
    <dialog
      ref={dialog}
      onCancel={onClose}
      className="dm-details-pane"
      aria-modal={compact ? true : undefined}
      aria-labelledby="dm-details-title"
    >
      <header className="dm-pane-heading">
        <div>
          <span className="eyebrow">
            {request ? "BREWERY REQUEST" : "OPERATIONAL JOB"}
          </span>
          <h2 id="dm-details-title">
            {request ? "Review request" : "Job details"}
          </h2>
        </div>
        <button
          ref={close}
          aria-label={request ? "Close request review" : "Close job details"}
          onClick={onClose}
        >
          <X size={19} />
        </button>
      </header>
      {request ? (
        <>
          <div className="dm-pane-status">
            <span
              className={
                "dm-status " + request.status.toLowerCase().replaceAll(" ", "-")
              }
            >
              {request.status}
            </span>
            <small>
              {request.type} · {request.date}
            </small>
          </div>
          <RequestDetails request={request} />
          {request.status === "New" ||
          request.status === "Changes requested" ? (
            <div className="dm-review-actions">
              <label>
                Review note
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={note}
                  onChange={(e) => onNoteChange(e.target.value)}
                />
              </label>
              {error && (
                <p role="alert" className="request-error">
                  {error}
                </p>
              )}
              <button
                className="gold-button"
                disabled={request.status !== "New"}
                onClick={() => review("Accepted")}
              >
                Accept Request
              </button>
              <div>
                <button
                  disabled={request.status !== "New"}
                  onClick={() => review("Changes requested")}
                >
                  Request Changes
                </button>
                <button onClick={() => review("Rejected")}>
                  Reject Request
                </button>
              </div>
              <p className="dm-muted">
                Status changes are saved to the local database. No brewery
                notifications are sent.
              </p>
            </div>
          ) : null}
        </>
      ) : job ? (
        <>
          <div className="dm-pane-status">
            <span className={"dm-status " + job.status.toLowerCase()}>
              {job.status}
            </span>
            <small>
              {job.requestId
                ? "Accepted brewery delivery"
                : "Created internally"}
            </small>
          </div>
          <dl className="dm-job-metadata">
            <div>
              <dt>Customer</dt>
              <dd>{job.customer.name}</dd>
            </div>
            <div>
              <dt>Destination</dt>
              <dd>{job.address}</dd>
            </div>
            <div>
              <dt>Postcode</dt>
              <dd>{job.postcode}</dd>
            </div>
            <div>
              <dt>Scheduled</dt>
              <dd>{job.date}</dd>
            </div>
            <div>
              <dt>Type</dt>
              <dd>{job.type}</dd>
            </div>
            <div>
              <dt>Driver</dt>
              <dd>
                {drivers.find((driver) => driver.id === job.driverId)?.name ??
                  "Unassigned"}
              </dd>
            </div>
          </dl>
          <h3>Products & instructions</h3>
          <CargoDetails job={job} />
          {job.cancellation && (
            <section className="dm-cancellation">
              <h3>Cancellation history</h3>
              {(job.cancellationHistory?.length
                ? job.cancellationHistory
                : [job.cancellation]
              ).map((event, index) => (
                <p key={index}>
                  {event.at} · {event.reason || "No reason supplied"}
                </p>
              ))}
            </section>
          )}
        </>
      ) : null}
      {job && (
        <>
          <h3 className="dm-operational-status">
            Operational job: {job.status}
          </h3>
          <p className="dm-muted">
            {request
              ? "Accepted as an unassigned job on " + job.date + ". "
              : ""}
            Driver assignment and cancellation remain in their existing
            workflows.
          </p>
          <ChargeEditor key={job.id} job={job} dispatch={dispatch} />
        </>
      )}
    </dialog>
  );
}
export function EmptyDeliveryDetails() {
  return (
    <aside className="dm-details-empty">
      <FileText size={28} aria-hidden="true" />
      <h2>Delivery details</h2>
      <p>
        Select Review on a request or job to see its full destination, products
        and instructions.
      </p>
      <div>
        <Truck size={17} aria-hidden="true" />
        <span>
          Internal jobs are ready for operations. Brewery requests need approval
          first.
        </span>
      </div>
    </aside>
  );
}
function ChargeEditor({
  job,
  dispatch,
}: {
  job: Job;
  dispatch: WorkspaceDispatch;
}) {
  const [expectedVersion] = useState(job.version);
  const [charge, setCharge] = useState(job.charge?.toString() ?? "");
  return (
    <form
      className="dm-charge-editor"
      onSubmit={(event) => {
        event.preventDefault();
        dispatch({
          type: "setJobCharge",
          expectedVersion,
          jobId: job.id,
          charge: charge.trim() === "" ? undefined : Number(charge),
        });
      }}
    >
      <label>
        Customer charge (£)
        <input
          type="number"
          min={0}
          max={1000000}
          step="0.01"
          value={charge}
          placeholder="Not set"
          onChange={(e) => setCharge(e.target.value)}
        />
      </label>
      <button type="submit">Save customer charge</button>
      <p>
        Current charge:{" "}
        {job.charge === undefined ? "Not set" : money(job.charge)}. Leave blank
        for unset; only quoted values enter charge totals.
      </p>
    </form>
  );
}
