package wds

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	_ "github.com/jackc/pgx/v5/stdlib"
	"math"
	"reflect"
	"strings"
	"time"
	"wds.local/operations/migrations"
)

type Store struct{ DB *sql.DB }

func Open(url string) (*Store, error) {
	db, e := sql.Open("pgx", url)
	if e != nil {
		return nil, errors.New("Invalid database configuration")
	}
	db.SetMaxOpenConns(8)
	if e = db.Ping(); e != nil {
		db.Close()
		return nil, errors.New("Database connection failed; verify local PostgreSQL credentials")
	}
	return &Store{db}, nil
}
func (st *Store) Migrate(ctx context.Context, upto int) error {
	c, e := st.DB.Conn(ctx)
	if e != nil {
		return e
	}
	defer c.Close()
	if _, e = c.ExecContext(ctx, "SELECT pg_advisory_lock(98231)"); e != nil {
		return e
	}
	defer c.ExecContext(ctx, "SELECT pg_advisory_unlock(98231)")
	names := []string{"001_requests.sql", "002_operations.sql"}
	for i, name := range names {
		if i+1 > upto {
			break
		}
		raw, _ := migrations.Files.ReadFile(name)
		h := sha256.Sum256(raw)
		checksum := hex.EncodeToString(h[:])
		var exists bool
		_ = c.QueryRowContext(ctx, "SELECT to_regclass('schema_migrations') IS NOT NULL").Scan(&exists)
		if exists {
			var old string
			e = c.QueryRowContext(ctx, "SELECT checksum FROM schema_migrations WHERE version=$1", i+1).Scan(&old)
			if e == nil {
				if old != checksum {
					return fmt.Errorf("Migration %d checksum changed", i+1)
				}
				continue
			}
			if !errors.Is(e, sql.ErrNoRows) {
				return e
			}
		}
		tx, e := c.BeginTx(ctx, nil)
		if e != nil {
			return e
		}
		if _, e = tx.ExecContext(ctx, string(raw)); e == nil {
			_, e = tx.ExecContext(ctx, "INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)", i+1, checksum)
		}
		if e != nil {
			tx.Rollback()
			return e
		}
		if e = tx.Commit(); e != nil {
			return e
		}
	}
	return nil
}
func stage(ctx context.Context, tx *sql.Tx) int {
	var n int
	_ = tx.QueryRowContext(ctx, "SELECT COALESCE(max(version),0) FROM schema_migrations").Scan(&n)
	return n
}
func docs(ctx context.Context, tx *sql.Tx, table string) ([]Doc, error) {
	rows, e := tx.QueryContext(ctx, "SELECT id,body,version,created_at,updated_at FROM "+table+" ORDER BY created_at DESC,id")
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	result := []Doc{}
	for rows.Next() {
		var id string
		var raw []byte
		var version int64
		var created, updated any
		if e = rows.Scan(&id, &raw, &version, &created, &updated); e != nil {
			return nil, e
		}
		d := Doc{}
		if e = json.Unmarshal(raw, &d); e != nil {
			return nil, e
		}
		d["id"] = id
		d["version"] = float64(version)
		d["createdAt"] = created
		d["updatedAt"] = updated
		result = append(result, d)
	}
	return result, rows.Err()
}
func children(ctx context.Context, tx *sql.Tx, query string, id string) ([]Doc, error) {
	rows, e := tx.QueryContext(ctx, query, id)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	ds := []Doc{}
	for rows.Next() {
		var raw []byte
		if e = rows.Scan(&raw); e != nil {
			return nil, e
		}
		d := Doc{}
		if e = json.Unmarshal(raw, &d); e != nil {
			return nil, e
		}
		ds = append(ds, d)
	}
	return ds, rows.Err()
}
func load(ctx context.Context, tx *sql.Tx) (State, error) {
	s := Empty()
	var e error
	if e = tx.QueryRowContext(ctx, "SELECT revision FROM workspace_revision WHERE id=1").Scan(&s.Revision); e != nil {
		return s, e
	}
	for _, p := range []struct {
		table  string
		target *[]Doc
	}{{"breweries", &s.Breweries}, {"products", &s.Products}, {"requests", &s.Requests}, {"jobs", &s.Jobs}} {
		*p.target, e = docs(ctx, tx, p.table)
		if e != nil {
			return s, e
		}
	}
	for _, p := range s.Products {
		p["options"], e = children(ctx, tx, "SELECT body FROM packaging_options WHERE product_id=$1 ORDER BY id", S(p["id"]))
		if e != nil {
			return s, e
		}
	}
	for _, r := range s.Requests {
		r["items"], e = children(ctx, tx, "SELECT body FROM request_lines WHERE request_id=$1 ORDER BY position", S(r["id"]))
		if e != nil {
			return s, e
		}
		r["history"], e = children(ctx, tx, "SELECT body FROM request_history WHERE request_id=$1 ORDER BY position", S(r["id"]))
		if e != nil {
			return s, e
		}
	}
	for _, j := range s.Jobs {
		j["items"], e = children(ctx, tx, "SELECT body FROM job_lines WHERE job_id=$1 ORDER BY position", S(j["id"]))
		if e != nil {
			return s, e
		}
		var cents sql.NullInt64
		if e = tx.QueryRowContext(ctx, "SELECT charge_pence FROM jobs WHERE id=$1", S(j["id"])).Scan(&cents); e != nil {
			return s, e
		}
		delete(j, "charge")
		if cents.Valid {
			j["charge"] = float64(cents.Int64) / 100
		}
	}
	if stage(ctx, tx) >= 2 {
		for _, p := range []struct {
			table  string
			target *[]Doc
		}{{"customer_aliases", &s.CustomerAliases}, {"drivers", &s.Drivers}, {"routes", &s.Routes}, {"off_route", &s.OffRoute}} {
			*p.target, e = docs(ctx, tx, p.table)
			if e != nil {
				return s, e
			}
		}
		for _, r := range s.Routes {
			r["stops"], e = children(ctx, tx, "SELECT jsonb_build_object('id',id,'jobId',job_id) FROM route_stops WHERE route_id=$1 ORDER BY position", S(r["id"]))
			if e != nil {
				return s, e
			}
		}
	}
	return s, nil
}
func (st *Store) Snapshot(ctx context.Context) (State, error) {
	tx, e := st.DB.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if e != nil {
		return Empty(), e
	}
	defer tx.Rollback()
	s, e := load(ctx, tx)
	if e == nil {
		e = tx.Commit()
	}
	return s, e
}
func clean(d Doc, keys ...string) Doc {
	d = Clone(d)
	for _, k := range append([]string{"version", "createdAt", "updatedAt"}, keys...) {
		delete(d, k)
	}
	return d
}
func same(a, b Doc) bool { return reflect.DeepEqual(clean(a), clean(b)) }
func put(ctx context.Context, tx *sql.Tx, table string, d Doc, extra []string, values []any, omit ...string) error {
	body := clean(d, omit...)
	cols := append([]string{"id", "body"}, extra...)
	args := append([]any{S(d["id"]), string(JSON(body))}, values...)
	params := []string{}
	updates := []string{"body=EXCLUDED.body", "version=" + table + ".version+1", "updated_at=now()"}
	for i := range args {
		params = append(params, fmt.Sprintf("$%d", i+1))
	}
	for _, c := range extra {
		updates = append(updates, c+"=EXCLUDED."+c)
	}
	_, e := tx.ExecContext(ctx, "INSERT INTO "+table+"("+strings.Join(cols, ",")+") VALUES("+strings.Join(params, ",")+") ON CONFLICT(id) DO UPDATE SET "+strings.Join(updates, ","), args...)
	return e
}
func lines(ctx context.Context, tx *sql.Tx, table, parent, id string, ls []Doc) error {
	if _, e := tx.ExecContext(ctx, "DELETE FROM "+table+" WHERE "+parent+"=$1", id); e != nil {
		return e
	}
	for i, l := range ls {
		if _, e := tx.ExecContext(ctx, "INSERT INTO "+table+"("+parent+",id,position,quantity,body) VALUES($1,$2,$3,$4,$5)", id, S(l["id"]), i, int(N(l["quantity"])), string(JSON(l))); e != nil {
			return e
		}
	}
	return nil
}
func persist(ctx context.Context, tx *sql.Tx, s, before State, action string) error {
	op := stage(ctx, tx) >= 2
	for _, b := range s.Breweries {
		if old := Find(before.Breweries, S(b["id"])); old == nil || !same(b, old) {
			if e := put(ctx, tx, "breweries", b, nil, nil); e != nil {
				return e
			}
		}
	}
	if op {
		for _, alias := range s.CustomerAliases {
			if old := Find(before.CustomerAliases, S(alias["id"])); old == nil || !same(alias, old) {
				if e := put(ctx, tx, "customer_aliases", alias, []string{"brewery_id"}, []any{S(alias["breweryId"])}); e != nil {
					return e
				}
			}
		}
		for _, d := range s.Drivers {
			if old := Find(before.Drivers, S(d["id"])); old == nil || !same(d, old) {
				if e := put(ctx, tx, "drivers", d, []string{"active"}, []any{d["active"]}); e != nil {
					return e
				}
			}
		}
	}
	for _, p := range s.Products {
		if old := Find(before.Products, S(p["id"])); old != nil && same(p, old) {
			continue
		}
		if e := put(ctx, tx, "products", p, []string{"brewery_id"}, []any{S(p["customerId"])}, "options"); e != nil {
			return e
		}
		if _, e := tx.ExecContext(ctx, "DELETE FROM packaging_options WHERE product_id=$1", S(p["id"])); e != nil {
			return e
		}
		for _, o := range L(p["options"]) {
			if _, e := tx.ExecContext(ctx, "INSERT INTO packaging_options(product_id,id,body) VALUES($1,$2,$3)", S(p["id"]), S(o["id"]), string(JSON(o))); e != nil {
				return e
			}
		}
	}
	for _, r := range s.Requests {
		if old := Find(before.Requests, S(r["id"])); old != nil && same(r, old) {
			continue
		}
		id := S(r["id"])
		if e := put(ctx, tx, "requests", r, []string{"brewery_id", "scheduled_date", "kind", "status"}, []any{S(D(r["brewery"])["id"]), S(r["date"]), S(r["type"]), S(r["status"])}, "items", "history"); e != nil {
			return e
		}
		if e := lines(ctx, tx, "request_lines", "request_id", id, L(r["items"])); e != nil {
			return e
		}
		for i, h := range L(r["history"]) {
			if _, e := tx.ExecContext(ctx, "INSERT INTO request_history(request_id,position,status,at,body) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING", id, i, S(h["status"]), S(h["at"]), string(JSON(h))); e != nil {
				return e
			}
		}
	}
	if op {
		if _, e := tx.ExecContext(ctx, "DELETE FROM active_assignments"); e != nil {
			return e
		}
	}
	for _, j := range s.Jobs {
		old := Find(before.Jobs, S(j["id"]))
		if old != nil && same(j, old) {
			continue
		}
		if e := validJob(&s, j); e != nil {
			return e
		}
		var cents any
		if j["charge"] != nil {
			cents = int64(math.Round(N(j["charge"]) * 100))
		}
		var request any
		if S(j["requestId"]) != "" {
			request = S(j["requestId"])
		}
		pc := S(j["postcode"])
		if e := put(ctx, tx, "jobs", j, []string{"request_id", "brewery_id", "scheduled_date", "postcode", "district", "kind", "status", "charge_pence"}, []any{request, customerBrewery(&s, j), S(j["date"]), pc, strings.Split(pc, " ")[0], S(j["type"]), S(j["status"]), cents}, "items", "charge"); e != nil {
			return e
		}
		if e := lines(ctx, tx, "job_lines", "job_id", S(j["id"]), L(j["items"])); e != nil {
			return e
		}
		if op {
			if e := event(ctx, tx, "job", j, old, action); e != nil {
				return e
			}
		}
	}
	if !op {
		return nil
	}
	for _, r := range s.Routes {
		old := Find(before.Routes, S(r["id"]))
		if old != nil && same(r, old) {
			continue
		}
		var driver any
		if S(r["driverId"]) != "" {
			driver = S(r["driverId"])
		}
		if e := put(ctx, tx, "routes", r, []string{"driver_id", "scheduled_date", "status"}, []any{driver, S(r["date"]), S(r["status"])}, "stops"); e != nil {
			return e
		}
		if _, e := tx.ExecContext(ctx, "DELETE FROM route_stops WHERE route_id=$1", S(r["id"])); e != nil {
			return e
		}
		for i, stop := range L(r["stops"]) {
			if _, e := tx.ExecContext(ctx, "INSERT INTO route_stops(route_id,job_id,id,position) VALUES($1,$2,$3,$4)", S(r["id"]), S(stop["jobId"]), S(stop["id"]), i); e != nil {
				return e
			}
		}
		if e := event(ctx, tx, "route", r, old, action); e != nil {
			return e
		}
	}
	for _, o := range before.OffRoute {
		if Find(s.OffRoute, S(o["id"])) == nil {
			if _, e := tx.ExecContext(ctx, "DELETE FROM off_route WHERE id=$1", S(o["id"])); e != nil {
				return e
			}
			if e := event(ctx, tx, "assignment", Doc{"id": o["id"]}, o, action); e != nil {
				return e
			}
		}
	}
	for _, o := range s.OffRoute {
		old := Find(before.OffRoute, S(o["id"]))
		if old != nil && same(o, old) {
			continue
		}
		if e := put(ctx, tx, "off_route", o, []string{"job_id", "driver_id", "scheduled_date"}, []any{S(o["jobId"]), S(o["driverId"]), S(o["date"])}); e != nil {
			return e
		}
		if e := event(ctx, tx, "assignment", o, old, action); e != nil {
			return e
		}
	}
	assigned := map[string]bool{}
	insert := func(jid, rid, did, kind string) error {
		if assigned[jid] {
			return Conflict("A job cannot belong to two active assignments")
		}
		assigned[jid] = true
		var r any
		if rid != "" {
			r = rid
		}
		_, e := tx.ExecContext(ctx, "INSERT INTO active_assignments(job_id,route_id,driver_id,kind) VALUES($1,$2,$3,$4)", jid, r, did, kind)
		return e
	}
	for _, r := range s.Routes {
		if S(r["status"]) == "Completed" {
			continue
		}
		for _, stop := range L(r["stops"]) {
			j := Find(s.Jobs, S(stop["jobId"]))
			if j == nil || !eligible(j) || S(j["date"]) != S(r["date"]) {
				return Conflict("Route contains an ineligible job")
			}
			if e := insert(S(j["id"]), S(r["id"]), S(r["driverId"]), "route"); e != nil {
				return e
			}
		}
	}
	for _, o := range s.OffRoute {
		if e := insert(S(o["jobId"]), "", S(o["driverId"]), "off-route"); e != nil {
			return e
		}
	}
	for _, j := range s.Jobs {
		if S(j["status"]) == "Assigned" && S(j["driverId"]) != "" && !assigned[S(j["id"])] {
			if e := insert(S(j["id"]), "", S(j["driverId"]), "direct"); e != nil {
				return e
			}
		}
	}
	return nil
}
func event(ctx context.Context, tx *sql.Tx, kind string, d, old Doc, action string) error {
	_, e := tx.ExecContext(ctx, "INSERT INTO operation_history(entity_type,entity_id,action,before_value,after_value) VALUES($1,$2,$3,$4,$5)", kind, S(d["id"]), action, string(JSON(old)), string(JSON(d)))
	return e
}
func (st *Store) Command(ctx context.Context, id string, a Doc) (State, error) {
	if id == "" || len(id) > 255 {
		return Empty(), errors.New("A stable command ID is required")
	}
	tx, e := st.DB.BeginTx(ctx, nil)
	if e != nil {
		return Empty(), e
	}
	defer tx.Rollback()
	var rev int64
	if e = tx.QueryRowContext(ctx, "SELECT revision FROM workspace_revision WHERE id=1 FOR UPDATE").Scan(&rev); e != nil {
		return Empty(), e
	}
	sum := sha256.Sum256(JSON(a))
	hash := hex.EncodeToString(sum[:])
	var prior string
	e = tx.QueryRowContext(ctx, "SELECT payload_hash FROM commands WHERE id=$1", id).Scan(&prior)
	if e == nil {
		if prior != hash {
			return Empty(), Conflict("Command ID reused with different content")
		}
		s, e := load(ctx, tx)
		return s, e
	}
	if !errors.Is(e, sql.ErrNoRows) {
		return Empty(), e
	}
	before, e := load(ctx, tx)
	if e != nil {
		return Empty(), e
	}
	s := Empty()
	_ = json.Unmarshal(JSON(before), &s)
	if e = Apply(&s, a); e != nil {
		return Empty(), e
	}
	if e = persist(ctx, tx, s, before, S(a["type"])); e != nil {
		return Empty(), e
	}
	if _, e = tx.ExecContext(ctx, "INSERT INTO commands(id,payload_hash) VALUES($1,$2)", id, hash); e != nil {
		return Empty(), e
	}
	if _, e = tx.ExecContext(ctx, "UPDATE workspace_revision SET revision=revision+1 WHERE id=1"); e != nil {
		return Empty(), e
	}
	out, e := load(ctx, tx)
	out.Message = s.Message
	if e == nil {
		e = tx.Commit()
	}
	return out, e
}
func (st *Store) Seed(ctx context.Context, seed State) error {
	tx, e := st.DB.BeginTx(ctx, nil)
	if e != nil {
		return e
	}
	defer tx.Rollback()
	var n int64
	if e = tx.QueryRowContext(ctx, "SELECT revision FROM workspace_revision WHERE id=1 FOR UPDATE").Scan(&n); e != nil {
		return e
	}
	before, e := load(ctx, tx)
	if e != nil {
		return e
	}
	s := before
	appendMissing := func(dst *[]Doc, src []Doc) {
		for _, d := range src {
			if Find(*dst, S(d["id"])) == nil {
				*dst = append(*dst, Clone(d))
			}
		}
	}
	appendMissing(&s.Breweries, seed.Breweries)
	appendMissing(&s.Products, seed.Products)
	appendMissing(&s.Drivers, seed.Drivers)
	appendMissing(&s.CustomerAliases, seed.CustomerAliases)
	for _, rows := range [][]Doc{seed.Jobs, seed.Requests, seed.Routes, seed.OffRoute} {
		for _, j := range rows {
			if S(j["date"]) == "LONDON_TODAY" {
				j["date"] = Today()
			}
			for _, h := range L(j["history"]) {
				if S(h["at"]) == "SEED_TIME" {
					h["at"] = time.Now().UTC().Format(time.RFC3339Nano)
				}
			}
			if h := D(j["cancellation"]); S(h["at"]) == "SEED_TIME" {
				h["at"] = time.Now().UTC().Format(time.RFC3339Nano)
			}
		}
	}
	appendMissing(&s.Requests, seed.Requests)
	if stage(ctx, tx) >= 2 {
		appendMissing(&s.Jobs, seed.Jobs)
		appendMissing(&s.Routes, seed.Routes)
		appendMissing(&s.OffRoute, seed.OffRoute)
	}
	if e = persist(ctx, tx, s, before, "developmentSeed"); e != nil {
		return e
	}
	_, e = tx.ExecContext(ctx, "UPDATE workspace_revision SET revision=revision+1 WHERE id=1")
	if e == nil {
		e = tx.Commit()
	}
	return e
}
