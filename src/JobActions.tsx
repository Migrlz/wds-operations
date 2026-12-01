import type { Job } from "./data";
export function JobActions({
  job,
  onCancel,
  onReopen,
}: {
  job: Job;
  onCancel: (job: Job) => void;
  onReopen: (job: Job) => void;
}) {
  return job.status === "Cancelled" ? (
    <button className="small-button" onClick={() => onReopen(job)}>
      Reopen job
    </button>
  ) : job.status === "Completed" ? (
    <span
      className="muted-action"
      title="Completed jobs require a separate future correction workflow."
    >
      Correction planned
    </span>
  ) : (
    <button className="small-button cancel-job" onClick={() => onCancel(job)}>
      Cancel job
    </button>
  );
}
