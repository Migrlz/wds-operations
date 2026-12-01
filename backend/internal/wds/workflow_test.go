package wds

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"
)

func fixture() State {
	s := Empty()
	s.Breweries = []Doc{{"id": "alder", "name": "Alder Brewery"}}
	s.Products = []Doc{{"id": "p1", "customerId": "alder", "name": "Demo Ale", "category": "Beer", "options": []Doc{{"id": "cases", "label": "Cases, size unspecified", "unit": "cases", "packaging": Doc{"format": "Packaged", "verification": "Unspecified"}}}}}
	return s
}
func request(id string, collection bool) Doc {
	input := Doc{"id": id, "breweryId": "alder", "type": "Delivery", "address": "1 Fictional Lane", "postcode": "e16an", "date": "2035-03-14", "notes": "Use side entrance", "lines": []Doc{{"id": "line1", "productId": "p1", "optionId": "cases", "quantity": 5}}}
	if collection {
		input["type"] = "Collection"
		input["lines"] = []Doc{}
		input["collectionDescription"] = "8 empty 30L kegs at the back entrance."
	}
	return Doc{"type": "submitRequest", "input": input}
}
func TestRequestDomain(t *testing.T) {
	s := fixture()
	if e := Apply(&s, request("r1", true)); e != nil {
		t.Fatal(e)
	}
	if len(s.Jobs) != 0 || len(s.Requests) != 1 {
		t.Fatal("Unaccepted request became a job")
	}
	if e := Apply(&s, Doc{"type": "reviewRequest", "id": "r1", "status": "Accepted"}); e != nil {
		t.Fatal(e)
	}
	if len(s.Jobs) != 1 || S(s.Jobs[0]["collectionDescription"]) == "" || s.Jobs[0]["charge"] != nil || len(L(s.Jobs[0]["items"])) != 0 {
		t.Fatal("Collection snapshot was not preserved")
	}
	if e := Apply(&s, Doc{"type": "reviewRequest", "id": "r1", "status": "Accepted"}); e != nil || len(s.Jobs) != 1 {
		t.Fatal("Duplicate approval")
	}
}
func TestValidation(t *testing.T) {
	for _, pc := range []string{"E1", "invalid", "E1 6A!"} {
		if _, e := Postcode(pc); e == nil {
			t.Fatal(pc)
		}
	}
	if p, e := Postcode(" nw10 7aa "); e != nil || p != "NW10 7AA" {
		t.Fatal(p, e)
	}
	if Date("2035-02-30") {
		t.Fatal("Invalid date")
	}
	s := fixture()
	a := request("r", true)
	D(a["input"])["collectionDescription"] = "kegs"
	if Apply(&s, a) == nil {
		t.Fatal("Short description accepted")
	}
	a = request("r", false)
	D(a["input"])["lines"] = []Doc{}
	if Apply(&s, a) == nil {
		t.Fatal("Delivery without products accepted")
	}
}
func testStore(t *testing.T, upto int) *Store {
	t.Helper()
	if testing.Short() {
		t.Skip("PostgreSQL integration omitted in short mode")
	}
	testURL := os.Getenv("TEST_DATABASE_URL")
	if testURL == "" {
		testURL = "postgres://wds_dev@127.0.0.1:5432/wds_operations_test?sslmode=disable"
	}
	cfg, e := pgx.ParseConfig(testURL)
	if e != nil {
		t.Fatal(e)
	}
	admin := stdlib.OpenDB(*cfg)
	var database string
	if e = admin.QueryRow("SELECT current_database()").Scan(&database); e != nil {
		admin.Close()
		t.Fatal("PostgreSQL integration connection failed; check local TEST_DATABASE_URL or pgpass")
	}
	if database != "wds_operations_test" {
		t.Fatal("Refusing integration tests outside dedicated test database")
	}
	schema := fmt.Sprintf("wds_test_%d", time.Now().UnixNano())
	q := pgx.Identifier{schema}.Sanitize()
	if _, e = admin.Exec("CREATE SCHEMA " + q); e != nil {
		t.Fatal(e)
	}
	cfg.RuntimeParams["search_path"] = schema
	db := stdlib.OpenDB(*cfg)
	st := &Store{db}
	t.Cleanup(func() { db.Close(); _, _ = admin.Exec("DROP SCHEMA " + q + " CASCADE"); admin.Close() })
	if e = st.Migrate(context.Background(), upto); e != nil {
		t.Fatal(e)
	}
	if e = st.Seed(context.Background(), fixture()); e != nil {
		t.Fatal(e)
	}
	return st
}
func call(t *testing.T, handler http.Handler, method, path string, body Doc, id string) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(method, path, strings.NewReader(string(JSON(body))))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("X-Command-ID", id)
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	return w
}
func TestPostgresRequestWorkflow(t *testing.T) {
	st := testStore(t, 1)
	h := Handler(st, []string{"http://127.0.0.1:5173", "http://127.0.0.1:5174"})
	for _, collection := range []bool{false, true} {
		id := fmt.Sprint("req-", collection)
		a := request(id, collection)
		w := call(t, h, "POST", "/api/requests", D(a["input"]), "submit-"+id)
		if w.Code != 200 {
			t.Fatal(w.Code, w.Body.String())
		}
		s, e := st.Snapshot(context.Background())
		if e != nil {
			t.Fatal(e)
		}
		r := Find(s.Requests, id)
		if r == nil || len(s.Jobs) != map[bool]int{false: 0, true: 1}[collection] {
			t.Fatal("Request/job separation failed")
		}
		var wg sync.WaitGroup
		errs := make(chan error, 10)
		for i := 0; i < 10; i++ {
			wg.Add(1)
			go func(i int) {
				defer wg.Done()
				_, e := st.Command(context.Background(), fmt.Sprintf("accept-%s-%d", id, i), Doc{"type": "reviewRequest", "id": id, "status": "Accepted", "expectedVersion": r["version"]})
				errs <- e
			}(i)
		}
		wg.Wait()
		close(errs)
		for e := range errs {
			if e != nil {
				t.Fatal(e)
			}
		}
		s, e = st.Snapshot(context.Background())
		if e != nil {
			t.Fatal(e)
		}
		count := 0
		for _, j := range s.Jobs {
			if S(j["requestId"]) == id {
				count++
				if collection && S(j["collectionDescription"]) == "" {
					t.Fatal("Collection description lost")
				}
			}
		}
		if count != 1 {
			t.Fatal("Duplicate jobs", count)
		}
		w = call(t, h, "GET", "/api/requests/"+id, nil, "")
		if w.Code != 200 || !strings.Contains(w.Body.String(), "Accepted") {
			t.Fatal(w.Body.String())
		}
	}
	fresh := &Store{st.DB}
	s, e := fresh.Snapshot(context.Background())
	if e != nil || len(s.Jobs) != 2 || len(s.Requests) != 2 {
		t.Fatal("Connection refresh lost records", e)
	}
	var count int
	if e = st.DB.QueryRow("SELECT count(*) FROM job_lines").Scan(&count); e != nil || count != 1 {
		t.Fatal("Normalized product lines", e, count)
	}
}
func TestPostgresRevisionAndHistory(t *testing.T) {
	st := testStore(t, 1)
	ctx := context.Background()
	s, e := st.Command(ctx, "s1", request("r", false))
	if e != nil {
		t.Fatal(e)
	}
	r := Find(s.Requests, "r")
	s, e = st.Command(ctx, "review1", Doc{"type": "reviewRequest", "id": "r", "status": "Changes requested", "note": "Confirm access", "expectedVersion": r["version"]})
	if e != nil {
		t.Fatal(e)
	}
	a := request("r", false)
	a["resubmit"] = true
	D(a["input"])["expectedVersion"] = float64(1)
	if _, e = st.Command(ctx, "stale", a); e == nil {
		t.Fatal("Stale revision accepted")
	}
	D(a["input"])["expectedVersion"] = Find(s.Requests, "r")["version"]
	s, e = st.Command(ctx, "s2", a)
	if e != nil {
		t.Fatal(e)
	}
	if len(L(Find(s.Requests, "r")["history"])) != 3 {
		t.Fatal("History lost")
	}
	before := s.Revision
	s, e = st.Command(ctx, "s2", a)
	if e != nil || s.Revision != before {
		t.Fatal("Idempotent replay changed revision")
	}
	D(a["input"])["notes"] = "Different payload"
	if _, e = st.Command(ctx, "s2", a); e == nil {
		t.Fatal("Command ID reuse accepted")
	}
}
func TestHTTPGuards(t *testing.T) {
	st := testStore(t, 1)
	h := Handler(st, []string{"http://127.0.0.1:5173"})
	r := httptest.NewRequest("POST", "/api/commands", strings.NewReader(`{}`))
	r.Header.Set("Origin", "https://untrusted.example")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatal(w.Code)
	}
	w = call(t, h, "POST", "/api/commands", Doc{}, "")
	if w.Code != 400 {
		t.Fatal(w.Code)
	}
	w = call(t, h, "GET", "/api/workspace", nil, "")
	var s State
	if e := json.Unmarshal(w.Body.Bytes(), &s); e != nil {
		t.Fatal(e)
	}
	r = httptest.NewRequest("GET", "/api/workspace", nil)
	r.Header.Set("If-None-Match", ETag(s.Revision))
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 304 {
		t.Fatal(w.Code)
	}
}

func TestPostgresOperations(t *testing.T) {
	st := testStore(t, 2)
	ctx := context.Background()
	seed := fixture()
	seed.Drivers = []Doc{{"id": "d1", "name": "Demo driver", "active": true}, {"id": "d2", "name": "Other driver", "active": true}}
	if e := st.Seed(ctx, seed); e != nil {
		t.Fatal(e)
	}
	command := func(id string, a Doc) State {
		t.Helper()
		s, e := st.Command(ctx, id, a)
		if e != nil {
			t.Fatal(id, e)
		}
		return s
	}
	s := command("submit", request("delivery", false))
	if len(s.Jobs) != 0 {
		t.Fatal("Unapproved job visible")
	}
	s = command("accept", Doc{"type": "reviewRequest", "id": "delivery", "status": "Accepted", "expectedVersion": Find(s.Requests, "delivery")["version"]})
	jid := "request-job-delivery"
	s = command("route", Doc{"type": "commitRoute", "id": "route1", "date": "2035-03-14", "name": "QA Route", "driverId": "d1", "jobIds": []string{jid}})
	route := Find(s.Routes, "route1")
	v := route["version"]
	if _, e := st.Command(ctx, "duplicate", Doc{"type": "commitRoute", "id": "route2", "date": "2035-03-14", "driverId": "d2", "jobIds": []string{jid}}); e == nil {
		t.Fatal("Duplicate assignment accepted")
	}
	s = command("rename", Doc{"type": "commitRoute", "id": "route1", "editing": true, "expectedVersion": v, "date": "2035-03-14", "name": "Edited route", "driverId": "d2", "jobIds": []string{jid}})
	if _, e := st.Command(ctx, "stale", Doc{"type": "commitRoute", "id": "route1", "editing": true, "expectedVersion": v, "date": "2035-03-14", "driverId": "d1", "jobIds": []string{jid}}); e == nil {
		t.Fatal("Stale route edit accepted")
	}
	s = command("dispatch", Doc{"type": "routeStatus", "routeId": "route1", "status": "Dispatched", "expectedVersion": Find(s.Routes, "route1")["version"]})
	s = command("cancel", Doc{"type": "cancel", "jobId": jid, "reason": "QA only", "expectedVersion": Find(s.Jobs, jid)["version"]})
	if len(L(Find(s.Routes, "route1")["stops"])) != 0 || !B(Find(s.Routes, "route1")["changedSinceDispatch"]) || S(Find(s.Jobs, jid)["status"]) != "Cancelled" {
		t.Fatal("Cancellation did not release route")
	}
	s = command("reopen", Doc{"type": "reopen", "jobId": jid, "expectedVersion": Find(s.Jobs, jid)["version"]})
	job := Find(s.Jobs, jid)
	if S(job["status"]) != "Pending" || len(L(job["cancellationHistory"])) != 1 || S(job["driverId"]) != "" {
		t.Fatal("Reopening lost history or restored assignment")
	}
	s = command("zero", Doc{"type": "setJobCharge", "jobId": jid, "charge": 0, "expectedVersion": job["version"]})
	var cents *int64
	if e := st.DB.QueryRow("SELECT charge_pence FROM jobs WHERE id=$1", jid).Scan(&cents); e != nil || cents == nil || *cents != 0 {
		t.Fatal("Zero charge lost", e)
	}
	s = command("unset", Doc{"type": "setJobCharge", "jobId": jid, "expectedVersion": Find(s.Jobs, jid)["version"]})
	if Find(s.Jobs, jid)["charge"] != nil {
		t.Fatal("Unset charge became zero")
	}
	s = command("collection", request("collection", true))
	s = command("approveCollection", Doc{"type": "reviewRequest", "id": "collection", "status": "Accepted", "expectedVersion": Find(s.Requests, "collection")["version"]})
	cid := "request-job-collection"
	s = command("off", Doc{"type": "offRoute", "jobId": cid, "driverId": "d1", "expectedVersion": Find(s.Jobs, cid)["version"]})
	internal := Clone(Find(s.Jobs, jid))
	internal["id"] = "internal-job"
	delete(internal, "requestId")
	delete(internal, "version")
	s = command("internal", Doc{"type": "addJob", "job": internal})
	s = command("saveAgain", Doc{"type": "commitRoute", "id": "route1", "editing": true, "expectedVersion": Find(s.Routes, "route1")["version"], "date": "2035-03-14", "name": "Edited route", "driverId": "d2", "jobIds": []string{jid, "internal-job"}})
	fresh, e := (&Store{st.DB}).Snapshot(ctx)
	if e != nil || len(fresh.Routes) != 1 || len(L(fresh.Routes[0]["stops"])) != 2 || len(fresh.OffRoute) != 1 || S(Find(fresh.Jobs, cid)["collectionDescription"]) == "" {
		t.Fatal("Saved assignments did not persist", e)
	}
	var n int
	if e = st.DB.QueryRow("SELECT count(*) FROM active_assignments").Scan(&n); e != nil || n != 3 {
		t.Fatal("Active assignment count", n, e)
	}
	if e = st.Migrate(ctx, 2); e != nil {
		t.Fatal("Migration replay", e)
	}
	if e = st.Seed(ctx, seed); e != nil {
		t.Fatal("Seed replay", e)
	}
	fresh, e = st.Snapshot(ctx)
	if e != nil || len(fresh.Jobs) != 3 || S(fresh.Routes[0]["name"]) != "Edited route" {
		t.Fatal("Seed overwrote state", e)
	}
}

func TestPostgresCatalogueAndConcurrentAssignment(t *testing.T) {
	st := testStore(t, 2)
	ctx := context.Background()
	seed := fixture()
	seed.Drivers = []Doc{{"id": "d1", "active": true}}
	if e := st.Seed(ctx, seed); e != nil {
		t.Fatal(e)
	}
	s, e := st.Snapshot(ctx)
	if e != nil {
		t.Fatal(e)
	}
	p := Clone(s.Products[0])
	p["name"] = "Updated demo ale"
	s, e = st.Command(ctx, "product", Doc{"type": "saveBreweryProduct", "breweryId": "alder", "product": p})
	if e != nil {
		t.Fatal(e)
	}
	if _, e = st.Command(ctx, "stale-product", Doc{"type": "saveBreweryProduct", "breweryId": "alder", "product": p}); e == nil {
		t.Fatal("Stale product save accepted")
	}
	s, e = st.Command(ctx, "submit", request("r", false))
	if e != nil {
		t.Fatal(e)
	}
	s, e = st.Command(ctx, "accept", Doc{"type": "reviewRequest", "id": "r", "status": "Accepted", "expectedVersion": s.Requests[0]["version"]})
	if e != nil {
		t.Fatal(e)
	}
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			_, e := st.Command(ctx, fmt.Sprint("route-", i), Doc{"type": "commitRoute", "id": fmt.Sprint("r", i), "driverId": "d1", "date": "2035-03-14", "jobIds": []string{"request-job-r"}})
			results <- e
		}(i)
	}
	wg.Wait()
	close(results)
	success := 0
	for e := range results {
		if e == nil {
			success++
		}
	}
	if success != 1 {
		t.Fatal("Concurrent assignments succeeded", success)
	}
	s, e = st.Snapshot(ctx)
	if e != nil || len(s.Routes) != 1 {
		t.Fatal("Concurrent route transaction not atomic", e)
	}
	if S(L(s.Requests[0]["items"])[0]["description"]) != "Updated demo ale" {
		t.Fatal("Catalogue snapshot missing")
	}
	for _, group := range []string{"WC1", "WC2", "EC1", "EC2", "EC3", "EC4", "W1", "SW1"} {
		if !groupMatches(group, group+"A 1AA") || groupMatches(group, group+"0 1AA") {
			t.Fatal("Postcode group mismatch", group)
		}
	}
}

func TestChargeInputValidation(t *testing.T) {
	s := fixture()
	if e := Apply(&s, request("charge", false)); e != nil {
		t.Fatal(e)
	}
	if e := Apply(&s, Doc{"type": "reviewRequest", "id": "charge", "status": "Accepted"}); e != nil {
		t.Fatal(e)
	}
	for _, value := range []any{"12.34", true, -1.0, 1.005} {
		j := Clone(s.Jobs[0])
		j["charge"] = value
		if validJob(&s, j) == nil {
			t.Fatalf("Invalid charge accepted: %T", value)
		}
	}
	for _, value := range []float64{0, 0.1, 12.34} {
		j := Clone(s.Jobs[0])
		j["charge"] = value
		if e := validJob(&s, j); e != nil {
			t.Fatal(e)
		}
	}
}
