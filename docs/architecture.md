# Architecture

```mermaid
flowchart TD
  B[Brewery dashboard / request form] --> W[useSharedWorkspace]
  O[Operations / delivery review / assignments] --> W
  W -->|GET workspace + ETag| A[Go net/http API]
  W -->|POST command + command ID + entity version| A
  A --> V[Validate transitions and eligibility]
  V --> T[PostgreSQL transaction / workspace lock]
  T --> R[Requests / lines / history]
  T --> J[Jobs / lines / nullable charge pence]
  T --> P[Products / packaging snapshots]
  T --> D[Drivers / routes / ordered stops / active ownership]
  T --> H[Revision / replay receipt / operation history]
  T -->|Committed snapshot| W
  W --> M[MapLibre genuine postcode visualization]
```

The API is the production-code source of truth for this local prototype. Existing reducers remain explicit test fixtures and the deterministic fictional seed generator. The frontend does not persist operations in localStorage. Visible tabs poll every three seconds and pull on focus; revision ordering and mutation epochs reject stale responses. In-flight changes are serialized in each tab and acknowledged after server commit. Draft selections/forms remain local until saved.

The backend uses database/sql with pgx. Writes lock the singleton workspace revision row, load the authoritative snapshot, validate command/entity versions, apply business rules and persist changed rows. Request acceptance and its unique linked job are atomic. Active assignment ownership uses a job primary key and database checks; concurrent competing assignments cannot both succeed. Stable command IDs/payload hashes make retries replay-safe. A single write lock and full snapshots are deliberate prototype limits.

Normalized tables store breweries/customer aliases, products/packaging options, requests/lines/history, jobs/lines, drivers, routes/stops, off-route assignments, active assignments, operation history, command receipts and migration/revision metadata. JSONB stores snapshot details that preserve existing models. Request approval is separate from operational job status. Accepted products retain their original names/packaging even when the catalogue changes.

Cancellation retains the original job/charge and releases active ownership; reopening creates a Pending/unassigned job while retaining cancellation history. Completed route stops remain historical. Editing uses a captured version and does not change committed assignments until Save Changes succeeds. Dispatched is explicitly a planning status, not notification delivery.

Customer charges use nullable integer pence in SQL and integer-pence aggregation in frontend summaries. Unknown cargo, free-text collection descriptions and zero quantities are not confused. No free-text description is parsed into invented structured inventory or verified weights. Calendar dates are DATE/Europe-London; audit events are timestamptz/UTC.

MapLibre renders remote OpenFreeMap tiles beneath bundled real district polygons. District interactions query the same dated state as the rest of the interface. District overlays are coverage, not road routing. No verified warehouse/stop coordinates or routing estimates are invented.

## API surface

- GET /api/health (actual database read), /api/workspace (revision/ETag), and collection/item reads for requests, jobs, routes, drivers, breweries and products.
- POST /api/commands with JSON WorkspaceAction and X-Command-ID for all mutations.
- Convenience POST /api/requests, /api/jobs and /api/requests/{id}/review or /resubmit.
- Existing edits require expectedVersion; product edits carry product.version. Conflict responses are 409. Invalid input is 400; unavailable database is reported without exposing connection credentials.
- Body size is capped, JSON is required, origins are explicit local origins, and API binding is loopback-only. These controls do not substitute for authentication/authorization.

## Code map

src/App.tsx composes views; useSharedWorkspace.ts/apiClient.ts synchronize; RoutePlanner.tsx maintains draft assignment intent; routeUtils/cargo/jobQueries derive totals and filters. Backend cmd/wds exposes migrate/seed/serve; internal/wds contains domain operations, HTTP handlers, SQL persistence and integration tests. Migrations are embedded/checksummed and applied explicitly. No startup migration or seed side effect exists.

See README.md and release-verification.md for limitations and actual validation. Real account isolation, scoped API queries, backups, tracing, production deployment and notifications are intentionally future work.
