# Portfolio release verification

Date: 1 December 2026. Scope: sanitized WDS Operations portfolio prototype, not a production deployment. Original project/private assets and development database were preserved in their separate local location.

## Automated checks

The release currently passes ESLint, TypeScript, **161 frontend tests in 20 files**, production build, **8 top-level Go tests including PostgreSQL integration**, and Go vet. No required tests were disabled. npm audit reports **zero known vulnerabilities** after compatible lockfile updates. The previous cross-spawn critical and minimatch-related development dependency findings were remediated.

The release minimum was raised from Go 1.27.1 to Go 1.27.4 after govulncheck identified standard-library advisories in the older installed toolchain. The patched toolchain is used by local commands and CI; scan results are recorded below.

The original interaction tests remain as explicit reducer fixtures; separate hook tests exercise real API-client acknowledgement/failure, focus polling and London dates. New regressions cover numeric charge validation and integer-pence aggregation. These unit/interaction checks are not misrepresented as browser end-to-end coverage.

Go integration tests use only wds_operations_test, enforce database identity and create isolated schemas. They cover concurrent acceptance (one job), request resubmission/history, entity-version conflicts, catalogue snapshots, replay IDs, HTTP origin/ETag controls, competing assignments (one owner), route save/edit, cancellation/reopening, off-route work, nullable/zero charges, migrations and non-replacing seed. Tests fail when database access is unavailable; no -short skip was used.

## Real browser / API / PostgreSQL scenarios

A fresh isolated schema inside the dedicated test database was used. No development records were overwritten/deleted. Synthetic records use the current London calendar date and original fictional identities; these browser records are not a database dump in this repository.

- **Delivery:** maintained Alder Brewery's catalogue by adding Amber Ale and its cases-of-24 packaging. Submitted The Lantern House request with six cases of Amber Ale, four Pale Ale kegs and instructions. It appeared automatically in an already-open Operations tab; approval created one Pending/unassigned job, with no charge invented. Brewery status updated to Accepted.
- **Collection:** submitted Canal Taproom with no products and an explicit empty-keg description. Accepted it and verified that description through job, postcode preview and manifest. Also submitted Market Hall with optional structured products plus a description; it remained New and did not add an operational job.
- **Assignment:** selected a driver and E1/W2. Removed one W2 job (selection remained), removed its last job (selection cleared and both available jobs returned), then selected it again. Saved the assignment, expanded Today's Routes and checked exact product quantities/instructions in the manifest. Edited the same route to another driver; it remained one route, not a duplicate.
- **Last-minute change:** added an internal Canal Works delivery for Harbour Kitchen with an explicitly entered fictional £42.50 quote. It appeared unassigned, then was added through an explicit saved-route edit. Cancelled an existing £75 Citrus Press delivery: it stayed in history, became unassigned, left the route and load totals, and was excluded by Show Cancelled filtering. Customer-charge totals follow the same cancelled exclusion.
- **Persistence:** refreshed both views and restarted the actual Go API. Requests, added product, jobs, driver, ordered stops and cancellation history remained. The verified browser schema ended with three requests (two accepted, one New), 15 jobs, one five-stop saved assignment and two cancelled records.
- **Outage:** stopped the actual API. Loaded tabs displayed an explicit stale-data connection warning. A request submission showed failure feedback and retained the form rather than a false confirmation. A newly opened tab showed only a connection error, without demo fallback. Restarting the API restored connection automatically and retained database records.

Duplicate acceptance/assignment races and stale route edits were verified against PostgreSQL by the automated integration suite. No network-mocked browser run is substituted for these real workflows.

## Responsive review and screenshots

Reviewed Operations Dashboard, Deliveries and Routes & Zones at 1440/1280/768/390 pixels; reviewed Brewery Dashboard, Request Delivery/Collection, My Requests and My Products at all four widths. Loading manifest was reviewed at all four widths, including a mobile screenshot showing reachable Close and internal table scrolling. No page-level horizontal overflow was measured in the sampled layouts. Wide data tables and mobile navigation deliberately scroll internally.

The desktop manifest was widened and table cells wrapped to prevent unnecessary clipped columns. Existing approved dark/gold layouts and route interactions were preserved. All eight required screenshots are actual application captures, with fictional data, no company imagery, no QA-only names, no browser developer overlays and retained map attribution. Images are lossless PNGs below one megabyte each. Some map labels still require zoom; no physical touch hardware or exhaustive browser matrix is claimed.

## Public-file review

The public release is a separate sanitized copy with a clean Git history. There was no existing original Git history to rewrite, no force push and no unrelated remote change. The authenticated publication account was verified as Migrlz and the intended repository name checked before creation.

Real company logo/reference artwork is excluded and retained only in the original local project. Release branding is an original text badge; brewery/product identities are fictional. No actual environment files, pgpass, keys, personal configuration, real orders, database files/dumps, node_modules, dist or build caches are staged. Staged/source scans check credential patterns and unnecessary personal absolute paths. The only password-bearing URL intentionally permitted in source is the visibly disposable GitHub Actions service URL, which grants no access outside its ephemeral CI database.

The pinned postcode source revision and README's explicit CC BY-SA 3.0 data declaration were reverified. All 171 bundled geometries were compared with the eight pinned upstream files; attribution and applicable ShareAlike notices remain. Package licence files and font sources are documented in THIRD_PARTY_NOTICES.md. No blanket licence is assigned to third-party assets.

## Reproducibility and CI

See the final clean-checkout result below. CI is configured to run frontend dependency installation, lint/types/tests/build and Go dependencies/tests/vet with a disposable PostgreSQL 18 service. Test credentials are CI-only; the test database identity guard remains enabled. Live workflow results are available under the repository's Actions tab. Remote CI is only described as passed when an actual successful run has been observed.

## Limits

Unauthenticated local prototype only. No driver messages, automatic road routing, live tracking, payments/payroll, warehouse inventory, invoicing, backup automation or public application hosting. Full snapshots and a global write lock are not performance claims. The separated MapLibre vendor chunk remains over the build advisory threshold; this is not suppressed or treated as a failed build. Polling is eventual; network ambiguity requires reviewing latest records before retry. Production use requires server-side accounts, authorization, backups and security hardening.

## Clean-checkout result

A clean local Git clone with no node_modules, dist, .env, private assets or personal configuration installed dependencies with npm ci and Go module download, applied migrations to a fresh isolated schema, seeded twice without duplicate records, and passed lint, typecheck, all 161 frontend tests, build, all Go/PostgreSQL tests and vet. Direct SQL verified two accepted sample requests, 15 jobs, one route, five ordered stops and five active assignments after repeated seeding. The setup helper was also rerun non-destructively against the existing ordinary role/databases. Fresh administrator role/database creation was not repeated locally; CI supplies a newly created disposable PostgreSQL service database.

The final Go 1.27.4 toolchain passed tests and vet; govulncheck v1.10.0 reported no vulnerabilities found. Both services were started from the clean checkout, and the frontend proxy returned the expected PostgreSQL workspace (two requests, 15 jobs, one five-stop route). The clean checkout required no original private assets or actual .env. The application's default development database was not reset or reused for these checks.
