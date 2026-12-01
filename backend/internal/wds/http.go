package wds

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5/pgconn"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

type HTTPStore interface {
	Snapshot(context.Context) (State, error)
	Command(context.Context, string, Doc) (State, error)
}

func Handler(st HTTPStore, origins []string) http.Handler {
	allowed := map[string]bool{}
	for _, o := range origins {
		u, e := url.Parse(o)
		if e != nil || u.Scheme != "http" || !Has([]string{"localhost", "127.0.0.1", "::1"}, u.Hostname()) || u.Port() == "" {
			panic("CORS requires explicitly configured local HTTP origins")
		}
		allowed[o] = true
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-cache")
		origin := r.Header.Get("Origin")
		if origin != "" {
			if !allowed[origin] {
				http.Error(w, `{"error":"Origin is not allowed"}`, 403)
				return
			}
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, X-Command-ID, If-None-Match")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Expose-Headers", "ETag")
		}
		if r.Method == "OPTIONS" {
			w.WriteHeader(204)
			return
		}
		if r.Method == "GET" {
			s, e := st.Snapshot(r.Context())
			if e != nil {
				respondError(w, e)
				return
			}
			if r.URL.Path == "/api/health" {
				_ = json.NewEncoder(w).Encode(Doc{"connected": true, "revision": s.Revision, "developmentOnly": true})
				return
			}
			if r.URL.Path == "/api/workspace" {
				tag := `"` + strconv.FormatInt(s.Revision, 10) + `"`
				w.Header().Set("ETag", tag)
				if r.Header.Get("If-None-Match") == tag {
					w.WriteHeader(304)
					return
				}
				_ = json.NewEncoder(w).Encode(s)
				return
			}
			parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
			if len(parts) >= 2 {
				var rows []Doc
				switch parts[1] {
				case "requests":
					rows = s.Requests
				case "jobs":
					rows = s.Jobs
				case "routes":
					rows = s.Routes
				case "drivers":
					rows = s.Drivers
				case "breweries":
					rows = s.Breweries
				case "products":
					rows = s.Products
				default:
					http.NotFound(w, r)
					return
				}
				if len(parts) == 3 {
					row := Find(rows, parts[2])
					if row == nil {
						http.NotFound(w, r)
						return
					}
					_ = json.NewEncoder(w).Encode(row)
				} else {
					_ = json.NewEncoder(w).Encode(rows)
				}
				return
			}
			http.NotFound(w, r)
			return
		}
		if r.Method != "POST" {
			http.Error(w, `{"error":"Method not allowed"}`, 405)
			return
		}
		if !strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
			http.Error(w, `{"error":"JSON required"}`, 415)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 2<<20)
		a := Doc{}
		dec := json.NewDecoder(r.Body)
		if e := dec.Decode(&a); e != nil {
			http.Error(w, `{"error":"Invalid JSON"}`, 400)
			return
		}
		var trailing any
		if dec.Decode(&trailing) != io.EOF {
			http.Error(w, `{"error":"One JSON value required"}`, 400)
			return
		}
		parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
		switch {
		case r.URL.Path == "/api/commands":
		case r.URL.Path == "/api/requests":
			a = Doc{"type": "submitRequest", "input": a}
		case r.URL.Path == "/api/jobs":
			a = Doc{"type": "addJob", "job": a}
		case len(parts) == 4 && parts[1] == "requests" && parts[3] == "review":
			a["type"] = "reviewRequest"
			a["id"] = parts[2]
		case len(parts) == 4 && parts[1] == "requests" && parts[3] == "resubmit":
			a = Doc{"type": "submitRequest", "input": a, "resubmit": true}
			D(a["input"])["id"] = parts[2]
		default:
			http.NotFound(w, r)
			return
		}
		s, e := st.Command(r.Context(), r.Header.Get("X-Command-ID"), a)
		if e != nil {
			respondError(w, e)
			return
		}
		_ = json.NewEncoder(w).Encode(s)
	})
}
func respondError(w http.ResponseWriter, e error) {
	status := 400
	message := e.Error()
	var c Conflict
	var pg *pgconn.PgError
	if errors.As(e, &c) {
		status = 409
	} else if errors.As(e, &pg) {
		status = 409
		message = "Database rejected an inconsistent or conflicting update. Refresh and review your draft."
	} else if strings.Contains(message, "connection") || strings.Contains(message, "relation") || strings.Contains(message, "sql:") {
		status = 503
		message = "Database unavailable or migrations missing. Nothing was saved."
	}
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(Doc{"error": message})
}
func ETag(n int64) string { return fmt.Sprintf(`"%d"`, n) }
