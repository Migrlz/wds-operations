import { useEffect, useRef } from "react";
import type { Route } from "./routeModels";
import type { Job } from "./data";
import { drivers } from "./data";
import { jobsOnRoute } from "./routeUtils";
import { lineName, productForLine, packagingText } from "./catalogue";
import { cargoText } from "./cargo";
import { LoadSummary } from "./LoadSummary";
import "./job-entry.css";
export function RouteManifest({
  route,
  jobs,
  onClose,
}: {
  route: Route;
  jobs: Job[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const node = dialog.current;
    node?.showModal();
    close.current?.focus();
    return () => {
      node?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
    };
  }, []);
  const stops = jobsOnRoute(route, jobs);
  return (
    <dialog
      className="loading-manifest"
      ref={dialog}
      onCancel={onClose}
      aria-labelledby="manifest-title"
    >
      <div className="dialog-heading">
        <div>
          <span className="eyebrow">READ-ONLY · DEMO CARGO</span>
          <h2 id="manifest-title">Loading manifest · {route.name}</h2>
        </div>
        <button
          ref={close}
          aria-label="Close loading manifest"
          onClick={onClose}
        >
          Close
        </button>
      </div>
      <p>
        {drivers.find((d) => d.id === route.driverId)?.name ??
          "Driver unassigned"}{" "}
        · {route.date} · {route.status}
      </p>
      {route.changedSinceDispatch && (
        <p className="manifest-warning">
          Redispatch required · no instructions sent.
        </p>
      )}
      <p className="panel-note">
        Cargo for the saved stop order. This view does not confirm loading,
        change stock or send driver instructions. Off-route collections are
        separate.
      </p>
      <div className="manifest-table-scroll">
        <table aria-label="Route product manifest">
          <thead>
            <tr>
              {[
                "Stop / type",
                "Customer",
                "Destination",
                "Product",
                "Quantity / unit",
                "Packaging",
                "Weight",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stops.flatMap((job, index) =>
              job.items?.length
                ? job.items.map((line) => (
                    <tr key={job.id + "-" + line.id}>
                      <td>
                        {index + 1} · {job.type}
                      </td>
                      <td>{job.customer.name}</td>
                      <td>
                        {job.address}
                        <small>{job.postcode}</small>
                      </td>
                      <td>
                        {lineName(line)}
                        {(line.notes ||
                          job.notes ||
                          job.collectionDescription) && (
                          <small>
                            {[job.collectionDescription, job.notes, line.notes]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        )}
                      </td>
                      <td>
                        {line.quantity}{" "}
                        {line.unit === "units" ? "individual units" : line.unit}
                        {line.contents && line.contents !== "Unspecified" && (
                          <small>{line.contents} contents</small>
                        )}
                      </td>
                      <td>
                        {packagingText(
                          line.packaging ?? productForLine(line)?.packaging,
                        )}
                      </td>
                      <td>
                        {line.weight?.verified
                          ? line.weight.kg + " kg"
                          : "Unknown"}
                      </td>
                    </tr>
                  ))
                : [
                    <tr key={job.id}>
                      <td>
                        {index + 1} · {job.type}
                      </td>
                      <td>{job.customer.name}</td>
                      <td>
                        {job.address}
                        <small>{job.postcode}</small>
                      </td>
                      <td>
                        {job.collectionDescription || "Product not supplied"}
                        {job.notes && <small>{job.notes}</small>}
                      </td>
                      <td>
                        {job.collectionDescription
                          ? "Not structured — see description"
                          : cargoText(job)}
                      </td>
                      <td>Unspecified</td>
                      <td>
                        {job.estimatedWeightKg !== undefined
                          ? job.estimatedWeightKg + " kg (legacy estimate)"
                          : "Unknown"}
                      </td>
                    </tr>,
                  ],
            )}
          </tbody>
        </table>
      </div>
      {!stops.length && (
        <p className="builder-empty">No current stops in this route.</p>
      )}
      <LoadSummary jobs={stops} title="Manifest cargo totals" />
    </dialog>
  );
}
