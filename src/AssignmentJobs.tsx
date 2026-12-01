import { MessageSquare, X } from "lucide-react";
import type { Job } from "./data";
import { districtOf } from "./jobQueries";
import { cargoText } from "./cargo";
import { lineName, packagingText, productForLine } from "./catalogue";

export function groupAssignmentJobs(jobs: Job[]) {
  const groups = new Map<string, Job[]>();
  for (const job of jobs) {
    const district = districtOf(job.postcode) ?? "Postcode unavailable";
    groups.set(district, [...(groups.get(district) ?? []), job]);
  }
  return [...groups];
}
export function AssignmentJobDetails({ job }: { job: Job }) {
  const notes = [
    job.notes,
    ...(job.items?.map((line) => line.notes) ?? []),
  ].filter(Boolean);
  return (
    <div className="assignment-job-details">
      <b>
        {job.postcode} | {job.customer.name}
      </b>
      <span className={"job-type " + job.type.toLowerCase()}>{job.type}</span>
      {job.address && <p className="job-destination">{job.address}</p>}
      {!!job.items?.length && job.collectionDescription && (
        <p className="job-cargo">Collection: {job.collectionDescription}</p>
      )}
      {job.items?.length ? (
        <ul className="assignment-products">
          {job.items.map((line) => (
            <li key={line.id}>
              <strong>
                {line.quantity} × {lineName(line)}
              </strong>
              <span>
                {line.unit === "units" ? "individual units" : line.unit} ·{" "}
                {packagingText(
                  line.packaging ?? productForLine(line)?.packaging,
                )}
                {line.contents && line.contents !== "Unspecified"
                  ? " · " + line.contents
                  : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="job-cargo">
          {cargoText(job)}
          {!job.collectionDescription && " · Product not supplied"}
        </p>
      )}
      {!!notes.length && (
        <details className="assignment-notes">
          <summary>
            <MessageSquare size={15} aria-hidden="true" /> Notes / instructions{" "}
            <span className="sr-only">
              for {job.customer.name} {job.postcode}
            </span>
          </summary>
          {notes.map((note, i) => (
            <p key={i}>{note}</p>
          ))}
        </details>
      )}
    </div>
  );
}
export function AssignmentJobs({
  jobs,
  onRemove,
}: {
  jobs: Job[];
  onRemove?: (job: Job) => void;
}) {
  return (
    <div className="assignment-groups">
      {groupAssignmentJobs(jobs).map(([district, districtJobs]) => (
        <section
          key={district}
          className="assignment-district"
          aria-label={district + " assignment jobs"}
        >
          <h3>
            {district}{" "}
            <small>
              {districtJobs.length} {districtJobs.length === 1 ? "job" : "jobs"}
            </small>
          </h3>
          <ul>
            {districtJobs.map((job) => (
              <li key={job.id} className="assignment-job">
                <AssignmentJobDetails job={job} />
                {onRemove && (
                  <button
                    className="remove-assignment-job"
                    aria-label={
                      "Remove " +
                      job.customer.name +
                      " " +
                      job.postcode +
                      " from assignment"
                    }
                    onClick={() => onRemove(job)}
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
