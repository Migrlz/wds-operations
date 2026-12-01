package wds

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"
	_ "time/tzdata"
)

type Doc map[string]any
type State struct {
	CustomerAliases []Doc  `json:"customerAliases"`
	Jobs            []Doc  `json:"jobs"`
	Routes          []Doc  `json:"routes"`
	OffRoute        []Doc  `json:"offRoute"`
	Requests        []Doc  `json:"requests"`
	Products        []Doc  `json:"breweryProducts"`
	Breweries       []Doc  `json:"breweries"`
	Drivers         []Doc  `json:"drivers"`
	Message         string `json:"message"`
	Revision        int64  `json:"revision"`
}

func Empty() State {
	return State{Jobs: []Doc{}, Routes: []Doc{}, OffRoute: []Doc{}, Requests: []Doc{}, Products: []Doc{}, Breweries: []Doc{}, Drivers: []Doc{}}
}
func S(v any) string { s, _ := v.(string); return s }
func N(v any) float64 {
	switch n := v.(type) {
	case float64:
		return n
	case int:
		return float64(n)
	case int64:
		return float64(n)
	}
	return 0
}
func B(v any) bool { b, _ := v.(bool); return b }
func D(v any) Doc {
	switch d := v.(type) {
	case Doc:
		return d
	case map[string]any:
		return Doc(d)
	}
	return Doc{}
}
func L(v any) []Doc {
	r := []Doc{}
	switch a := v.(type) {
	case []Doc:
		return a
	case []any:
		for _, v := range a {
			r = append(r, D(v))
		}
	}
	return r
}
func IDs(v any) []string {
	r := []string{}
	switch a := v.(type) {
	case []string:
		return a
	case []any:
		for _, v := range a {
			r = append(r, S(v))
		}
	}
	return r
}
func Find(a []Doc, id string) Doc {
	for _, d := range a {
		if S(d["id"]) == id {
			return d
		}
	}
	return nil
}
func Clone(d Doc) Doc   { p, _ := json.Marshal(d); r := Doc{}; _ = json.Unmarshal(p, &r); return r }
func JSON(v any) []byte { p, _ := json.Marshal(v); return p }
func Has(a []string, id string) bool {
	for _, s := range a {
		if s == id {
			return true
		}
	}
	return false
}
func Date(v string) bool {
	t, e := time.Parse("2006-01-02", v)
	return e == nil && t.Format("2006-01-02") == v
}
func Today() string {
	loc, _ := time.LoadLocation("Europe/London")
	return time.Now().In(loc).Format("2006-01-02")
}

var postcode = regexp.MustCompile(`^(?:GIR0AA|[A-PR-UWYZ][A-HK-Y]?\d[A-Z\d]?\d[ABD-HJLNP-UW-Z]{2})$`)

func Postcode(v string) (string, error) {
	v = strings.ToUpper(strings.Join(strings.Fields(v), ""))
	if !postcode.MatchString(v) {
		return "", errors.New("Enter a valid full UK postcode")
	}
	return v[:len(v)-3] + " " + v[len(v)-3:], nil
}
func eligible(j Doc) bool {
	return j != nil && (S(j["status"]) == "Pending" || S(j["status"]) == "Assigned")
}
func checkedVersion(d, action Doc) error {
	if d != nil && N(d["version"]) > 0 {
		v, ok := action["expectedVersion"]
		if !ok || N(v) != N(d["version"]) {
			return Conflict("This record changed in another tab. Review the latest data before saving.")
		}
	}
	return nil
}

type Conflict string

func (c Conflict) Error() string { return string(c) }
func validLines(lines []Doc) error {
	seen := map[string]bool{}
	for _, l := range lines {
		id := S(l["id"])
		q := N(l["quantity"])
		if id == "" || seen[id] || q < 1 || q > 100000 || math.Trunc(q) != q || !Has([]string{"cases", "boxes", "kegs", "pallets", "units"}, S(l["unit"])) {
			return errors.New("Invalid cargo line ID, quantity or unit")
		}
		seen[id] = true
		if w := D(l["weight"]); l["weight"] != nil && (N(w["kg"]) < 0 || math.IsNaN(N(w["kg"]))) {
			return errors.New("Invalid supplied weight")
		}
	}
	return nil
}
func Apply(s *State, a Doc) error {
	now := time.Now().UTC().Format(time.RFC3339Nano)
	switch S(a["type"]) {
	case "submitRequest":
		in := D(a["input"])
		id := S(in["id"])
		existing := Find(s.Requests, id)
		brew := Find(s.Breweries, S(in["breweryId"]))
		typ := S(in["type"])
		if id == "" || len(id) > 255 || brew == nil || !Has([]string{"Delivery", "Collection"}, typ) || strings.TrimSpace(S(in["address"])) == "" || !Date(S(in["date"])) {
			return errors.New("Choose brewery, request type, address and a valid requested date")
		}
		pc, e := Postcode(S(in["postcode"]))
		if e != nil {
			return e
		}
		lines := L(in["lines"])
		desc := strings.TrimSpace(S(in["collectionDescription"]))
		if len([]rune(desc)) > 2000 {
			return errors.New("Collection description is too long")
		}
		if typ == "Delivery" && len(lines) == 0 {
			return errors.New("Add at least one product line")
		}
		if typ == "Collection" && len(lines) == 0 && (len([]rune(desc)) < 10 || !regexp.MustCompile(`\p{L}`).MatchString(desc)) {
			return errors.New("Describe what needs collecting (at least 10 characters including letters)")
		}
		if B(a["resubmit"]) {
			if existing == nil || S(existing["status"]) != "Changes requested" || S(D(existing["brewery"])["id"]) != S(brew["id"]) {
				return Conflict("This request cannot be revised in its current state")
			}
			if e := checkedVersion(existing, in); e != nil {
				return e
			}
		} else if existing != nil {
			return Conflict("This request ID already exists")
		}
		items := []Doc{}
		for _, l := range lines {
			p := Find(s.Products, S(l["productId"]))
			if p == nil || B(p["archived"]) || S(p["customerId"]) != S(brew["id"]) {
				return errors.New("Choose a product from this brewery catalogue")
			}
			o := Find(L(p["options"]), S(l["optionId"]))
			if o == nil {
				return errors.New("Choose a valid packaging option")
			}
			items = append(items, Doc{"id": l["id"], "productId": p["id"], "description": p["name"], "quantity": l["quantity"], "unit": o["unit"], "packaging": Clone(D(o["packaging"])), "optionId": o["id"], "packagingLabel": o["label"]})
		}
		if e := validLines(items); e != nil {
			return e
		}
		hist := []Doc{}
		if existing != nil {
			hist = L(existing["history"])
		}
		hist = append(hist, Doc{"status": "New", "at": now, "actor": "Brewery", "note": "Demo request submitted for operations review."})
		r := Doc{"id": id, "brewery": Clone(brew), "type": typ, "destinationName": strings.TrimSpace(S(in["destinationName"])), "address": strings.TrimSpace(S(in["address"])), "postcode": pc, "date": in["date"], "items": items, "notes": strings.TrimSpace(S(in["notes"])), "status": "New", "history": hist}
		if typ == "Collection" && desc != "" {
			r["collectionDescription"] = desc
		}
		if existing == nil {
			s.Requests = append([]Doc{r}, s.Requests...)
		} else {
			for k := range existing {
				delete(existing, k)
			}
			for k, v := range r {
				existing[k] = v
			}
		}
	case "reviewRequest":
		r := Find(s.Requests, S(a["id"]))
		status := S(a["status"])
		if r == nil {
			return errors.New("Request not found")
		}
		if S(r["status"]) == "Accepted" && status == "Accepted" {
			s.Message = "Request was already accepted. No duplicate job created."
			return nil
		}
		if e := checkedVersion(r, a); e != nil {
			return e
		}
		if !Has([]string{"Accepted", "Changes requested", "Rejected"}, status) || !(S(r["status"]) == "New" || S(r["status"]) == "Changes requested" && status == "Rejected") {
			return Conflict("Request has already been reviewed or awaits a brewery revision")
		}
		note := strings.TrimSpace(S(a["note"]))
		if status != "Accepted" && note == "" {
			return errors.New("Enter a review note")
		}
		r["status"] = status
		r["history"] = append(L(r["history"]), Doc{"status": status, "at": now, "actor": "Operations", "note": note})
		if status == "Accepted" {
			id := "request-job-" + S(r["id"])
			if Find(s.Jobs, id) != nil {
				return Conflict("A job already exists for this request")
			}
			items := []Doc{}
			for _, l := range L(r["items"]) {
				line := Clone(l)
				line["description"] = S(l["description"]) + " — " + S(l["packagingLabel"])
				items = append(items, line)
			}
			address := S(r["address"])
			if S(r["destinationName"]) != "" {
				address = S(r["destinationName"]) + ", " + address
			}
			job := Doc{"id": id, "requestId": r["id"], "date": r["date"], "destinationName": r["destinationName"], "customer": Clone(D(r["brewery"])), "address": address, "postcode": r["postcode"], "type": r["type"], "items": items, "notes": r["notes"], "collectionDescription": r["collectionDescription"], "driverId": "", "status": "Pending"}
			s.Jobs = append([]Doc{job}, s.Jobs...)
			r["acceptedJobId"] = id
		}
	case "saveBreweryProduct":
		p := Clone(D(a["product"]))
		old := Find(s.Products, S(p["id"]))
		if Find(s.Breweries, S(a["breweryId"])) == nil || S(p["customerId"]) != S(a["breweryId"]) || old != nil && S(old["customerId"]) != S(a["breweryId"]) {
			return errors.New("Invalid brewery catalogue owner")
		}
		if e := checkedVersion(old, Doc{"expectedVersion": p["version"]}); e != nil {
			return e
		}
		if S(p["id"]) == "" || strings.TrimSpace(S(p["name"])) == "" || !Has([]string{"Beer", "Soft drink", "Goods"}, S(p["category"])) || len(L(p["options"])) == 0 {
			return errors.New("Enter product name, category and packaging")
		}
		seen := map[string]bool{}
		for _, o := range L(p["options"]) {
			if S(o["id"]) == "" || seen[S(o["id"])] || strings.TrimSpace(S(o["label"])) == "" || !Has([]string{"cases", "boxes", "kegs", "pallets", "units"}, S(o["unit"])) || !Has([]string{"Packaged", "Bottles", "Cans", "Keg", "Unspecified"}, S(D(o["packaging"])["format"])) {
				return errors.New("Invalid packaging option")
			}
			seen[S(o["id"])] = true
			prior := Find(L(old["options"]), S(o["id"]))
			if prior == nil || string(JSON(prior["packaging"])) != string(JSON(o["packaging"])) || S(prior["label"]) != S(o["label"]) || S(prior["unit"]) != S(o["unit"]) {
				D(o["packaging"])["verification"] = "Unverified"
			}
		}
		p["archived"] = false
		if old == nil {
			s.Products = append(s.Products, p)
		} else {
			for k := range old {
				delete(old, k)
			}
			for k, v := range p {
				old[k] = v
			}
		}
	case "archiveBreweryProduct":
		p := Find(s.Products, S(a["id"]))
		if p == nil || S(p["customerId"]) != S(a["breweryId"]) {
			return errors.New("Product not found for this brewery")
		}
		if e := checkedVersion(p, a); e != nil {
			return e
		}
		p["archived"] = true
	default:
		return ApplyOperations(s, a, now)
	}
	s.Message = "Saved to the shared development database. No notifications sent."
	return nil
}
func validJob(s *State, j Doc) error {
	if S(j["id"]) == "" || customerBrewery(s, j) == "" || !Date(S(j["date"])) || strings.TrimSpace(S(j["address"])) == "" || !Has([]string{"Delivery", "Collection"}, S(j["type"])) || !Has([]string{"Pending", "Assigned", "Completed", "Cancelled"}, S(j["status"])) {
		return errors.New("Invalid job identity, customer, date, address, type or status")
	}
	p, e := Postcode(S(j["postcode"]))
	if e != nil {
		return e
	}
	j["postcode"] = p
	if e = validLines(L(j["items"])); e != nil {
		return e
	}
	if c, ok := j["charge"]; ok && c != nil {
		switch c.(type) {
		case float64, int, int64:
		default:
			return errors.New("Customer charge must be numeric")
		}
		n := N(c) * 100
		if math.IsNaN(n) || math.IsInf(n, 0) || n < 0 || n > 100000000 || math.Abs(n-math.Round(n)) > 0.000001 {
			return fmt.Errorf("Customer charge must be a nonnegative amount with at most two decimal places")
		}
	}
	return nil
}

func customerBrewery(s *State, j Doc) string {
	id := S(D(j["customer"])["id"])
	if Find(s.Breweries, id) != nil {
		return id
	}
	if alias := Find(s.CustomerAliases, id); alias != nil {
		return S(alias["breweryId"])
	}
	return ""
}
