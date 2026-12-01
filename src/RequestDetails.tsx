import { MessageSquare } from "lucide-react";
import type { DeliveryRequest } from "./requestModels";
import { CargoDetails } from "./CargoDetails";
export function RequestNotesIndicator({
  notes,
  hasLineNotes = false,
}: {
  notes?: string;
  hasLineNotes?: boolean;
}) {
  return notes?.trim() || hasLineNotes ? (
    <span
      className="request-notes-indicator"
      title="Instructions / packaging notes available"
    >
      <MessageSquare size={16} aria-hidden="true" />
      <span>Instructions / notes</span>
    </span>
  ) : null;
}
export function RequestDetails({ request }: { request: DeliveryRequest }) {
  return (
    <div className="request-details">
      <dl>
        <div>
          <dt>Brewery</dt>
          <dd>{request.brewery.name}</dd>
        </div>
        <div>
          <dt>Destination</dt>
          <dd>{request.destinationName || "Name not supplied"}</dd>
        </div>
        <div>
          <dt>Address</dt>
          <dd>
            {request.address} · {request.postcode}
          </dd>
        </div>
        <div>
          <dt>Requested date</dt>
          <dd>{request.date}</dd>
        </div>
        <div>
          <dt>Request type</dt>
          <dd>{request.type}</dd>
        </div>
        <div>
          <dt>Request status</dt>
          <dd>{request.status}</dd>
        </div>
      </dl>
      <h3>Products & instructions</h3>
      <CargoDetails
        job={{
          id: request.id,
          customer: request.brewery,
          date: request.date,
          address: request.address,
          postcode: request.postcode,
          type: request.type,
          items: request.items.map((line) => ({
            ...line,
            description: line.description + " — " + line.packagingLabel,
          })),
          notes: request.notes,
          collectionDescription: request.collectionDescription,
          driverId: "",
          status: "Pending",
        }}
      />
      <h3>Request history</h3>
      <ol className="request-history">
        {request.history.map((event, index) => (
          <li key={index}>
            <strong>{event.status}</strong> · {event.actor} ·{" "}
            <time dateTime={event.at}>
              {new Date(event.at).toLocaleString("en-GB")}
            </time>
            {event.note && <p>{event.note}</p>}
          </li>
        ))}
      </ol>
      <p className="request-muted">
        Request approval is separate from job progress. No external
        notifications are sent.
      </p>
    </div>
  );
}
