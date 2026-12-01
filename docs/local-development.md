# Local development

Run commands from the repository root. Required versions: Node.js 24, Go 1.27.1 (see backend/go.mod), PostgreSQL 18. Do not use a PostgreSQL administrator account for the application.

## Database setup

The versioned helper backend/scripts/setup-dev.sql uses psql and creates only missing objects:

- Ordinary application role wds_dev (no superuser/createdb/createrole/bypassrls).
- wds_operations_dev and separate wds_operations_test, owned by that ordinary role.
- It prompts locally for the new role's password and refuses unexpected pre-existing privileges/owners. Existing passwords are not changed. No tables or records are removed.

Windows PowerShell:

```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -f backend/scripts/setup-dev.sql
```

macOS/Linux:

```sh
psql -U postgres -f backend/scripts/setup-dev.sql
```

Choose passwords on your computer. Never paste passwords/tokens into chat, screenshots or source. Administrator credentials are needed only for this initial role/database setup.

## Password file

Windows: `%APPDATA%\postgresql\pgpass.conf` (ensure it is not pgpass.conf.txt).
Linux/macOS: `~/.pgpass`; run `chmod 600 ~/.pgpass`.

Enter this template locally, replacing the placeholder with your chosen application password:

```text
127.0.0.1:5432:*:wds_dev:YOUR_LOCAL_PASSWORD
```

Do not quote the password. Escape colons as `\:` and backslashes as `\\`. The wildcard covers both WDS databases; PostgreSQL role permissions still apply. Keep this file outside Git and do not store the administrator password in it.

Verify with psql (use the full Windows path above if psql is not on PATH):

```sh
psql -h 127.0.0.1 -U wds_dev -d wds_operations_dev -w -c 'SELECT current_user,current_database();'
psql -h 127.0.0.1 -U wds_dev -d wds_operations_test -w -c 'SELECT current_user,current_database();'
```

`-w` fails instead of prompting, so it checks the password file. If another local port/account is needed, set DATABASE_URL and TEST_DATABASE_URL locally. Test execution reads TEST_DATABASE_URL from the process environment, not backend/.env; the default dedicated test URL uses pgpass.

## Install, migrate and explicitly seed

```sh
npm ci
go -C backend mod download
go -C backend run ./cmd/wds migrate
go -C backend run ./cmd/wds seed
```

The CLI reads optional backend/.env because `go -C backend` changes its working directory. Defaults work with the role/databases above. Safe templates are root/.env.example and backend/.env.example. The frontend receives only the API path. Do not add a database password to a VITE variable.

Seed contains deterministic synthetic sample records, not copied database contents. Dates are resolved once on first import. Existing IDs are preserved. On a database with conflicting assignments the transaction fails instead of moving/deleting existing jobs. Never edit an applied migration or run an automatic reset. Read-only inspection of historical records uses the date picker.

## Start

In one terminal: `go -C backend run ./cmd/wds serve`.
In another: `npm run dev -- --port 5173 --strictPort` (PowerShell can use npm.cmd).

Open http://127.0.0.1:5173/#dashboard and /#brewery in separate tabs. Defaults: API 127.0.0.1:8080, frontend :5173. CORS explicitly allows :5173 and :5174. For a second frontend run `npm run dev -- --port 5174 --strictPort`.

WDS_API_PROXY changes only Vite's local API proxy target. API_ADDR and CORS_ORIGINS configure the Go service. Keep API_ADDR on loopback; the service refuses a public bind. Port changes must match the proxy and exact origin list. No production host is supplied.

## Tests and troubleshooting

Run the commands in README.md. Database tests are isolated in generated schemas inside wds_operations_test; their identity guard remains active even when TEST_DATABASE_URL is overridden. CI uses disposable credentials scoped to its service container, not local accounts.

If the workspace cannot connect, check PostgreSQL, the local Go process, ports and pgpass. The initial error view deliberately has no demo fallback. Existing loaded data may be stale during an outage. Unconfirmed saves retain their drafts; review the restored server state before retrying. Never infer that a network failure proves a transaction did not commit.

Production build output is generated under dist and must not be committed. Do not expose this unauthenticated service, use real customer data, or depend on it without backups. Docker support is intentionally omitted: no untested container setup is claimed.
