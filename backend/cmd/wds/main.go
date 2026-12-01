package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"strings"
	"time"
	"wds.local/operations/internal/wds"
)

func main() {
	if e := run(); e != nil {
		log.Fatal(e)
	}
}
func env(k, fallback string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return fallback
}
func run() error {
	if raw, e := os.ReadFile(".env"); e == nil {
		for _, line := range strings.Split(string(raw), "\n") {
			line = strings.TrimSpace(strings.TrimPrefix(line, "\ufeff"))
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			p := strings.SplitN(line, "=", 2)
			if len(p) == 2 && os.Getenv(p[0]) == "" {
				os.Setenv(p[0], strings.Trim(strings.TrimSpace(p[1]), `"'`))
			}
		}
	}
	if len(os.Args) < 2 {
		return fmt.Errorf("Use: go run ./cmd/wds migrate|seed|serve")
	}
	st, e := wds.Open(env("DATABASE_URL", "postgres://wds_dev@127.0.0.1:5432/wds_operations_dev?sslmode=disable"))
	if e != nil {
		return e
	}
	defer st.DB.Close()
	ctx := context.Background()
	switch os.Args[1] {
	case "migrate":
		flags := flag.NewFlagSet("migrate", flag.ContinueOnError)
		to := flags.Int("to", 2, "highest migration to apply")
		if e = flags.Parse(os.Args[2:]); e != nil {
			return e
		}
		return st.Migrate(ctx, *to)
	case "seed":
		p, e := os.ReadFile("seed/seed.json")
		if e != nil {
			return e
		}
		s := wds.Empty()
		if e = json.Unmarshal(p, &s); e != nil {
			return e
		}
		if e = st.Seed(ctx, s); e != nil {
			return e
		}
		fmt.Println("Development seed inserted missing IDs only. Existing records preserved.")
		return nil
	case "serve":
		if _, e = st.Snapshot(ctx); e != nil {
			return fmt.Errorf("Database schema unavailable; run the explicit migrate command first")
		}
		addr := env("API_ADDR", "127.0.0.1:8080")
		host, _, e := net.SplitHostPort(addr)
		if e != nil || host != "127.0.0.1" {
			return fmt.Errorf("Development API must bind to 127.0.0.1")
		}
		srv := http.Server{Addr: addr, Handler: wds.Handler(st, strings.Split(env("CORS_ORIGINS", "http://127.0.0.1:5173,http://127.0.0.1:5174"), ",")), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 15 * time.Second, IdleTimeout: 60 * time.Second}
		log.Printf("Unauthenticated fictional-data development API listening at %s", addr)
		return srv.ListenAndServe()
	default:
		return fmt.Errorf("Unknown command")
	}
}
