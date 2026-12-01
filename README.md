# WDS Operations

### Full-stack logistics management prototype

A portfolio project inspired by London delivery, collection and brewery distribution workflows. WDS Operations connects incoming brewery requests with operational approval, postcode-based driver assignments and product-level loading manifests.

**Local development prototype — not production-ready or commercially deployed.** The public release uses original fictional breweries, destinations, orders and a neutral text badge. It does not imply affiliation with a real business. Demo account switching is not authentication.

![Operations dashboard with genuine London postcode map](docs/screenshots/01-operations-dashboard.png)

## Business problem

Coordinating requests across breweries, delivery locations and drivers involves more than drawing routes. The coordinator must distinguish unapproved requests from active work, preserve product quantities and instructions, handle collections with incomplete product details, and react to changes after assignments are saved.

This prototype keeps that workflow in one shared workspace: **brewery request → approval → operational job → driver assignment → loading manifest**. New requests never enter the assignment pool before acceptance. Saved assignments remain explicit commitments; newly arriving jobs do not silently change them.

## Implemented features

- **Operations Dashboard:** date-driven job counts, driver workloads, estimated customer-charge totals and a genuine interactive London postcode map.
- **Brewery Portal:** demo account switching, delivery/collection requests, multiple product/packaging lines, notes, request history, revisions and catalogue maintenance.
- **Deliveries Management:** New Requests, Accepted and All Deliveries; search, review, accept, request changes or reject. Approval creates one unassigned job atomically, with its charge unset.
- **Driver assignment:** choose a driver, select postcode groups, review individual jobs, remove/re-add jobs, save an assignment and edit that same assignment later. Cancelled jobs are never eligible.
- **Loading manifests:** product quantities, packaging, stop order, instructions and clearly marked unknown weights. Off-route collections remain separate.
- **Last-minute changes:** quick internal delivery entry, explicit reassignment, cancellation/reopening history and retained original records.
- **Shared persistence:** Go/PostgreSQL transactions, entity versions, replay-safe command IDs, unique active assignments and automatic cross-tab synchronization.

![Driver-first postcode assignment with grouped preview](docs/screenshots/03-driver-assignment.png)

![Brewery dashboard](docs/screenshots/05-brewery-dashboard.png)

[All eight application screenshots](docs/screenshots/README.md) · [UX and development case study](docs/case-study.md) · [Architecture](docs/architecture.md)

## Technology

| Layer | Implementation |
|---|---|
| Frontend | React 19, TypeScript 5.7, Vite 6, Lucide |
| Geography | MapLibre GL JS 6, Turf, OpenFreeMap dark style, community postcode polygons |
| Backend | Go 1.27.1, net/http, database/sql, pgx 5 |
| Database | PostgreSQL 18 |
| Checks | ESLint, TypeScript, Vitest 5, Testing Library, Go tests/vet, PostgreSQL integration, GitHub Actions |

Exact package versions are locked in package-lock.json and backend/go.sum. There is no backend framework, database in the browser or hidden cloud service.

## Architecture and business rules

```mermaid
flowchart LR
  B[Brewery portal] --> R[React shared workspace]
  O[Operations interface] --> R
  R -->|JSON commands and revision polling| A[Local Go API]
  A -->|Atomic transactions| P[(PostgreSQL 18)]
  R --> M[MapLibre postcode visualization]
```

The frontend submits explicit commands and installs the committed server snapshot. Visible tabs poll every three seconds and refresh on focus; this does not reload pages or clear draft forms. Database acknowledgement is required before a successful save is shown. There is no localStorage copy of operational records and no silent in-memory fallback when the API fails.

PostgreSQL normalizes requests/lines/history, products/packaging, jobs/lines, routes/ordered stops, drivers and active assignments. JSONB preserves established snapshot metadata. A workspace revision lock serializes writes; entity versions reject stale edits. Request/job uniqueness and active-assignment constraints protect approval and ownership. Customer charges are nullable integer pence; zero and unset are distinct. Calendar dates follow Europe/London; audit events use UTC timestamps.

## Run locally

Requires **Node.js 24**, **Go 1.27.1 or compatible newer Go**, **PostgreSQL 18**, and Git. Windows, macOS and Linux are supported by the source; release verification was performed on Windows, with Linux checks in CI when reported green.

```sh
git clone https://github.com/Migrlz/wds-operations.git
cd wds-operations
npm ci
go -C backend mod download
```

### Database (first setup only)

[Follow the complete database guide](docs/local-development.md). It creates an ordinary `wds_dev` login and dedicated development/test databases, with passwords entered locally. No personal development database or credentials are distributed.

Windows PowerShell, with PostgreSQL's administrator login available:

```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -f backend/scripts/setup-dev.sql
```

On macOS/Linux, with your local PostgreSQL administrator available:

```sh
psql -U postgres -f backend/scripts/setup-dev.sql
```

The helper creates missing role/databases only and refuses unexpected existing ownership/privileges. It never resets existing records. Save the application password in your local PostgreSQL password file; see the guide for exact paths and escaping. Never put credentials in `VITE_` variables or commit an actual `.env`.

The API defaults to `postgres://wds_dev@127.0.0.1:5432/wds_operations_dev?sslmode=disable` and uses the local password file. Optional settings are documented in backend/.env.example. From the repository root:

```sh
go -C backend run ./cmd/wds migrate
go -C backend run ./cmd/wds seed
```

Migrations are explicit, additive and checksum checked. Seed data is generated fictional source data, not a database export. It inserts missing IDs only and prepares sample requests, jobs and an assignment. First-import dates follow the London date; later restarts do not move existing jobs to a new day. Use the dashboard date picker to inspect previously seeded records. Seeding never runs automatically at startup; assignment conflicts fail transactionally instead of overwriting records.

### Start both services

Terminal 1:

```sh
go -C backend run ./cmd/wds serve
```

Terminal 2:

```sh
npm run dev -- --port 5173 --strictPort
```

In Windows PowerShell, use `npm.cmd` if your execution policy blocks `npm.ps1`. Keep both terminals open; Ctrl+C stops their service.

Open [Operations](http://127.0.0.1:5173/#dashboard) and [Brewery Portal](http://127.0.0.1:5173/#brewery) in separate tabs. Vite proxies `/api` to the loopback Go service on port 8080. No deployment is required or provided.

## Testing

```sh
npm run lint
npm run typecheck
npm test -- --reporter=dot
npm run build
go -C backend test ./... -count=1
go -C backend vet ./...
```

PostgreSQL integration tests require `wds_operations_test`. They create isolated schemas inside that exact database and remove only those generated test schemas. They do not truncate/reset development records. `TEST_DATABASE_URL` supports CI or a different local account; a database-name guard prevents accidentally targeting development. Missing database access fails the suite. `-short` deliberately skips database tests and must not be reported as persistence verification.

Existing frontend interaction tests use explicit reducer fixtures. Separate shared-state tests cover API synchronization, no-demo fallback, acknowledgement/failure and London dates. Real browser/API/PostgreSQL checks supplement these tests; see [release verification](docs/release-verification.md) for actual counts, clean-checkout and browser results. GitHub Actions runs frontend checks and Go tests against a disposable PostgreSQL 18 service, without personal credentials.

## Data, licensing and privacy

The London boundary bundle contains 171 real district polygons across eight postal areas. It is approximate community data, not authoritative Royal Mail/ONS geography or complete Greater London coverage. Source: [missinglink/uk-postcode-polygons](https://github.com/missinglink/uk-postcode-polygons), © Wikipedia contributors, CC BY-SA 3.0. Attribution, source revision, change notice and applicable data ShareAlike obligations are retained in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [map documentation](docs/map-data.md).

OpenFreeMap / OpenMapTiles / OpenStreetMap credits stay visible. Internet and WebGL are needed for basemap rendering; accessible district details remain available if it fails. No fictional district boundaries, road routes, travel times or verified stop positions are invented.

The real company logo, product imagery and private reference mockups are excluded. The release uses an original WDS text badge and fictional businesses. No real orders, private addresses, database dumps or credentials are included. Application source is provided for portfolio review without a blanket open-source grant; third-party material retains its own licences. See [LICENSE.md](LICENSE.md).

## Limitations

- Demo switching is **not secure authentication**. Any reachable local API client can access the demo workspace; use fictional data only.
- The API binds to loopback. CORS is an origin check, not authorization. Production use requires server-side authentication, access control, TLS, backups and security hardening.
- Polling is eventual, normally within three seconds in a visible tab. Hidden tabs update on focus. There is no offline queue; unconfirmed saves retain drafts for review/retry.
- Full workspace snapshots and a global write lock favor prototype correctness over scale. No performance benchmark or business-saving claim is made.
- No automatic road-route optimization, real driver notifications, live tracking, inventory, invoicing, accounting integration, payroll or production deployment.
- The map renderer remains a substantial vendor bundle. Separating it reduces the application chunk; the vendor-size advisory is documented rather than hidden.

## Purpose and future development

This project demonstrates iterative product/UX decisions, React/TypeScript development, Go API design, transactional database modeling and geospatial visualization. The case study distinguishes user-directed design decisions from AI-assisted implementation and validation. No interviews, customer adoption, measured savings, testimonials or commercial deployment are claimed.

Possible next steps are real server-enforced accounts, scoped/paginated APIs, backup/restore workflows, stronger operational security and a driver experience connected to actual notification delivery. These are future work, not simulated features.
