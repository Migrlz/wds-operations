# Backend

Go net/http + database/sql/pgx, PostgreSQL 18. From the repository root:

```sh
go -C backend run ./cmd/wds migrate
go -C backend run ./cmd/wds seed
go -C backend run ./cmd/wds serve
```

Defaults use the ordinary wds_dev role and local pgpass. See ../docs/local-development.md for configuration, setup and safe password storage. Startup never migrates or seeds automatically. Explicit seed inserts generated fictional fixtures with stable IDs only; conflicting ownership fails instead of overwriting records. Never edit applied migration files.

See ../docs/architecture.md for normalized tables, transaction rules and endpoints. The API binds to loopback only and has no authentication; fictional local development data only. It does not send notifications or deploy a service.

Tests:

```sh
go -C backend test ./... -count=1
go -C backend vet ./...
```

TEST_DATABASE_URL can override the default dedicated test connection. Tests verify current_database() is wds_operations_test, create isolated generated schemas and clean up only those schemas. They fail on unavailable PostgreSQL. `-short` explicitly skips database integration and cannot establish persistence.
