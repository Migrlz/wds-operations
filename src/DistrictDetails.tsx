import { cargoText } from "./cargo";
import type { Job } from "./data";
import { districtSummary } from "./jobQueries";

export function DistrictDetails({
  jobs,
  district,
  date,
}: {
  jobs: Job[];
  district: string;
  date: string;
}) {
  const summary = districtSummary(jobs, district, date);
  return (
    <div className="district-details">
      <h3>
        POSTCODE DISTRICT: <strong>{district}</strong>
      </h3>
      <p className="district-date">{date} · Filtered demo jobs</p>
      <dl className="district-totals">
        <div>
          <dt>Jobs today</dt>
          <dd>{summary.total}</dd>
        </div>
        <div>
          <dt>Deliveries</dt>
          <dd>{summary.deliveries}</dd>
        </div>
        <div>
          <dt>Collections</dt>
          <dd>{summary.collections}</dd>
        </div>
      </dl>
      {summary.jobs.length ? (
        <ul className="district-job-list">
          {summary.jobs.map((job) => (
            <li key={job.id}>
              <strong>{job.customer.name}</strong>
              <span>
                {job.type} · {cargoText(job)}
              </span>
              <span className={"status " + job.status.toLowerCase()}>
                <i />
                {job.status}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="district-empty">No jobs scheduled for this district.</p>
      )}
    </div>
  );
}
