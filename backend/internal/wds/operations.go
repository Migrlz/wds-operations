package wds

import (
	"errors"
	"strings"
)

func active(r Doc) bool { return S(r["status"]) != "Completed" }
func changedRoute(r Doc) {
	delete(r, "roadRoute")
	if S(r["status"]) == "Dispatched" {
		r["changedSinceDispatch"] = true
	}
}
func owner(s *State, id string) Doc {
	for _, r := range s.Routes {
		if active(r) {
			for _, stop := range L(r["stops"]) {
				if S(stop["jobId"]) == id {
					return r
				}
			}
		}
	}
	return nil
}
func offOwner(s *State, id string) Doc {
	for _, o := range s.OffRoute {
		if S(o["jobId"]) == id {
			return o
		}
	}
	return nil
}
func removeAssignment(s *State, id string) {
	for _, r := range s.Routes {
		if !active(r) {
			continue
		}
		stops := []Doc{}
		for _, stop := range L(r["stops"]) {
			if S(stop["jobId"]) != id {
				stops = append(stops, stop)
			} else {
				changedRoute(r)
			}
		}
		r["stops"] = stops
	}
	off := []Doc{}
	for _, o := range s.OffRoute {
		if S(o["jobId"]) != id {
			off = append(off, o)
		}
	}
	s.OffRoute = off
	if j := Find(s.Jobs, id); j != nil {
		j["driverId"] = ""
		if S(j["status"]) == "Assigned" {
			j["status"] = "Pending"
		}
	}
}
func driverOK(s *State, id string) bool { d := Find(s.Drivers, id); return d != nil && B(d["active"]) }
func stringsList(v any) []string {
	out := []string{}
	switch a := v.(type) {
	case []any:
		for _, v := range a {
			out = append(out, S(v))
		}
	case []string:
		return a
	}
	return out
}
func groupMatches(group, pc string) bool {
	d := strings.Split(pc, " ")[0]
	return group == d || (Has([]string{"WC1", "WC2", "EC1", "EC2", "EC3", "EC4", "W1", "SW1"}, group) && strings.HasPrefix(d, group) && len(d) == len(group)+1 && d[len(d)-1] >= 'A' && d[len(d)-1] <= 'Z')
}
func ApplyOperations(s *State, a Doc, now string) error {
	fail := func(msg string) error { return errors.New(msg) }
	typ := S(a["type"])
	j := Find(s.Jobs, S(a["jobId"]))
	r := Find(s.Routes, S(a["routeId"]))
	switch typ {
	case "addJob":
		job := Clone(D(a["job"]))
		if Find(s.Jobs, S(job["id"])) != nil {
			return Conflict("A job with this ID already exists")
		}
		if !Has([]string{"Pending", "Assigned", "Completed", "Cancelled"}, S(job["status"])) {
			return fail("New jobs must be pending or assigned")
		}
		if S(job["driverId"]) != "" && !driverOK(s, S(job["driverId"])) {
			return fail("Choose an active driver")
		}
		if customerBrewery(s, job) == "" {
			c := D(job["customer"])
			if S(c["id"]) == "" || strings.TrimSpace(S(c["name"])) == "" {
				return fail("Enter a customer name")
			}
			s.Breweries = append(s.Breweries, Clone(c))
		}
		if S(job["status"]) == "Assigned" && S(job["driverId"]) == "" {
			return fail("Assigned jobs need a driver")
		}
		if e := validJob(s, job); e != nil {
			return e
		}
		s.Jobs = append([]Doc{job}, s.Jobs...)
	case "setJobCharge", "cancel", "reopen", "offRoute", "clearOffRoute":
		if j == nil {
			return fail("Job not found")
		}
		if e := checkedVersion(j, a); e != nil {
			return e
		}
		switch typ {
		case "setJobCharge":
			if a["charge"] == nil {
				delete(j, "charge")
			} else {
				j["charge"] = a["charge"]
			}
			if e := validJob(s, j); e != nil {
				return e
			}
		case "cancel":
			if !eligible(j) {
				return fail("Only pending or assigned jobs can be cancelled")
			}
			did := S(j["driverId"])
			routes := []string{}
			for _, rt := range s.Routes {
				for _, stop := range L(rt["stops"]) {
					if S(stop["jobId"]) == S(j["id"]) {
						routes = append(routes, S(rt["id"]))
						if active(rt) {
							did = S(rt["driverId"])
						}
					}
				}
			}
			if o := offOwner(s, S(j["id"])); o != nil {
				did = S(o["driverId"])
			}
			prev := j["status"]
			removeAssignment(s, S(j["id"]))
			j["status"] = "Cancelled"
			j["cancellation"] = Doc{"at": now, "reason": strings.TrimSpace(S(a["reason"])), "previousStatus": prev, "previousDriverId": did, "previousRouteIds": routes}
		case "reopen":
			if S(j["status"]) != "Cancelled" {
				return fail("Only cancelled jobs can be reopened")
			}
			removeAssignment(s, S(j["id"]))
			j["status"] = "Pending"
			history := L(j["cancellationHistory"])
			if j["cancellation"] != nil {
				history = append(history, D(j["cancellation"]))
			}
			j["cancellationHistory"] = history
			delete(j, "cancellation")
		case "clearOffRoute":
			if offOwner(s, S(j["id"])) == nil {
				return fail("No off-route assignment to remove")
			}
			removeAssignment(s, S(j["id"]))
		case "offRoute":
			if S(j["type"]) != "Collection" || !eligible(j) || !driverOK(s, S(a["driverId"])) {
				return fail("Choose an eligible collection and active driver")
			}
			if owner(s, S(j["id"])) != nil && !B(a["reassign"]) {
				return Conflict("Confirm moving this collection off its route")
			}
			removeAssignment(s, S(j["id"]))
			j["status"] = "Assigned"
			s.OffRoute = append(s.OffRoute, Doc{"id": "off-" + S(j["id"]), "jobId": j["id"], "driverId": a["driverId"], "date": j["date"]})
		}
	case "commitRoute":
		id := S(a["id"])
		existing := Find(s.Routes, id)
		editing := B(a["editing"])
		ids := stringsList(a["jobIds"])
		unique := []string{}
		for _, id := range ids {
			if !Has(unique, id) {
				unique = append(unique, id)
			}
		}
		ids = unique
		if id == "" || !Date(S(a["date"])) || !driverOK(s, S(a["driverId"])) || (!editing && len(ids) == 0) {
			return fail("Review route identity, driver, date and eligible jobs")
		}
		if editing {
			if existing == nil || !active(existing) || S(existing["date"]) != S(a["date"]) {
				return Conflict("Route is unavailable for editing")
			}
			if e := checkedVersion(existing, a); e != nil {
				return e
			}
		} else if existing != nil {
			return Conflict("A route with this ID already exists")
		}
		for _, id := range ids {
			job := Find(s.Jobs, id)
			if job == nil || !eligible(job) || S(job["date"]) != S(a["date"]) {
				return Conflict("Route contains an ineligible or different-date job")
			}
			own := owner(s, id)
			if (own != nil && S(own["id"]) != S(a["id"]) || offOwner(s, id) != nil) && !Has(stringsList(a["reassignIds"]), id) {
				return Conflict("Assignment conflict; confirm explicit reassignment")
			}
		}
		oldStops := L(existing["stops"])
		all := append([]string{}, ids...)
		for _, stop := range oldStops {
			all = append(all, S(stop["jobId"]))
		}
		for _, id := range all {
			removeAssignment(s, id)
		}
		if existing == nil {
			colors := []string{"#d6b866", "#7c9b82", "#7c9db5", "#ad8bac", "#bc9777"}
			existing = Doc{"id": id, "date": a["date"], "name": "London route", "status": "Draft", "color": colors[len(s.Routes)%len(colors)], "changedSinceDispatch": false}
			s.Routes = append(s.Routes, existing)
		} else {
			changedRoute(existing)
		}
		name := strings.TrimSpace(S(a["name"]))
		if name != "" {
			existing["name"] = name
		}
		existing["driverId"] = a["driverId"]
		stops := []Doc{}
		for _, jid := range ids {
			stop := Doc{"id": "stop-" + id + "-" + jid, "jobId": jid}
			for _, old := range oldStops {
				if S(old["jobId"]) == jid {
					stop = old
				}
			}
			stops = append(stops, stop)
			job := Find(s.Jobs, jid)
			job["status"] = "Assigned"
			job["driverId"] = ""
		}
		existing["stops"] = stops
	case "createRoute":
		if S(a["id"]) == "" || !Date(S(a["date"])) || Find(s.Routes, S(a["id"])) != nil {
			return fail("Invalid or duplicate route")
		}
		s.Routes = append(s.Routes, Doc{"id": a["id"], "date": a["date"], "name": "London route", "driverId": "", "status": "Draft", "stops": []Doc{}, "color": "#d6b866", "changedSinceDispatch": false})
	case "renameRoute", "routeDriver", "routeStatus", "toggleJob", "bulk", "clearGroup", "reorder":
		if r == nil {
			return fail("Route not found")
		}
		if e := checkedVersion(r, a); e != nil {
			return e
		}
		if !active(r) {
			if typ == "routeStatus" && S(a["status"]) == "Completed" {
				return nil
			}
			return fail("Completed routes are retained for history")
		}
		switch typ {
		case "renameRoute":
			name := strings.TrimSpace(S(a["name"]))
			if name == "" {
				return fail("Route name cannot be empty")
			}
			r["name"] = name
			changedRoute(r)
		case "routeDriver":
			if !driverOK(s, S(a["driverId"])) {
				return fail("Choose an active driver")
			}
			r["driverId"] = a["driverId"]
			changedRoute(r)
		case "routeStatus":
			status := S(a["status"])
			if !Has([]string{"Draft", "Ready", "Dispatched", "Completed"}, status) {
				return fail("Invalid route status")
			}
			r["status"] = status
			if status == "Completed" {
				for _, stop := range L(r["stops"]) {
					job := Find(s.Jobs, S(stop["jobId"]))
					if job != nil && S(job["status"]) != "Cancelled" {
						job["status"] = "Completed"
						job["driverId"] = r["driverId"]
					}
				}
			}
		case "reorder":
			stops := L(r["stops"])
			next := []Doc{}
			var moved Doc
			for _, stop := range stops {
				if S(stop["jobId"]) == S(a["jobId"]) {
					moved = stop
				} else {
					next = append(next, stop)
				}
			}
			if moved == nil {
				return fail("Stop not found")
			}
			out := []Doc{}
			inserted := false
			for _, stop := range next {
				if S(stop["jobId"]) == S(a["beforeJobId"]) {
					out = append(out, moved)
					inserted = true
				}
				out = append(out, stop)
			}
			if !inserted {
				out = append(out, moved)
			}
			r["stops"] = out
			changedRoute(r)
		default:
			toggle := func(job Doc, remove, reassign bool) error {
				if job == nil || !eligible(job) || S(job["date"]) != S(r["date"]) {
					return fail("Choose an eligible job on this route date")
				}
				if remove {
					removeAssignment(s, S(job["id"]))
					return nil
				}
				own := owner(s, S(job["id"]))
				if (own != nil && S(own["id"]) != S(r["id"]) || offOwner(s, S(job["id"])) != nil) && !reassign {
					return Conflict("Confirm explicit reassignment")
				}
				if !driverOK(s, S(r["driverId"])) {
					return fail("Choose an active driver before adding stops")
				}
				removeAssignment(s, S(job["id"]))
				r["stops"] = append(L(r["stops"]), Doc{"id": "stop-" + S(r["id"]) + "-" + S(job["id"]), "jobId": job["id"]})
				job["status"] = "Assigned"
				return nil
			}
			if typ == "toggleJob" {
				remove := false
				for _, stop := range L(r["stops"]) {
					if S(stop["jobId"]) == S(a["jobId"]) {
						remove = true
					}
				}
				if e := toggle(j, remove, B(a["reassign"])); e != nil {
					return e
				}
			} else {
				for _, job := range s.Jobs {
					if !eligible(job) || S(job["date"]) != S(r["date"]) || !groupMatches(S(a["group"]), S(job["postcode"])) {
						continue
					}
					included := false
					for _, stop := range L(r["stops"]) {
						if S(stop["jobId"]) == S(job["id"]) {
							included = true
						}
					}
					if typ == "clearGroup" || B(a["remove"]) {
						if included && (typ == "clearGroup" || S(job["type"]) == S(a["jobType"])) {
							removeAssignment(s, S(job["id"]))
						}
					} else if !included && S(job["type"]) == S(a["jobType"]) && owner(s, S(job["id"])) == nil && offOwner(s, S(job["id"])) == nil {
						if e := toggle(job, false, false); e != nil {
							return e
						}
					}
				}
			}
			changedRoute(r)
		}
	default:
		return fail("Unknown workspace command")
	}
	s.Message = "Saved to the shared development database. No driver instructions sent."
	return nil
}
