# WDS Operations: from dashboard to a shared dispatch workflow

## Context and problem

This portfolio prototype was inspired by the coordination problems of a London distribution operation: requests arriving from several breweries, delivery and collection work sharing a day, product quantities that matter at loading time, and changes after drivers have been assigned. It is not evidence of a commercial deployment or client adoption. The public sample businesses and orders are fictional.

The project history consists of user-authored implementation tickets and local iteration notes. It does not include interviews, controlled usability studies, customer testimonials or measured business outcomes. The discussion below describes design reasoning and implemented behavior, not invented research findings.

## Initial dashboard

The first concept emphasized a daily overview: job counts, drivers, today's jobs, customer-charge estimates and a London postcode visualization in a dark charcoal/gold interface. Later tickets required every count and financial summary to derive from shared records, rather than decorative static figures. The static postcode image was replaced with MapLibre and real community district geometry. This added geographic context without pretending postcode polygons were official boundaries or road routes.

## Why the first planner became too complicated

The ticket history explicitly described the desktop planner as too dense. Separate postcode/jobs, map and route-details columns competed for width, and primary route-building actions were hard to identify. Earlier route-centric controls also suggested optimization capabilities that did not exist.

The user directed successive refinements: make the map central; improve action hierarchy; use tabs/collapsible panels on narrower screens; make postcode job selection prominent; keep cancellations out of eligible work; and preserve keyboard ordering and saved route history. These were design constraints from the project owner, not conclusions from fabricated user testing.

## Driver-first postcode assignment

The later simplification made the operational sequence explicit: select a driver, select postcode areas, inspect the grouped preview and save an assignment. The label changed from a route-generation metaphor to Save Driver Assignment. The software does not invent an optimized path, distance or travel time.

Postcode tiles and map highlighting share the same selection intent. Individual removals update the draft; removing the last job in a district also releases its selected styling. A partially selected district stays selected. Saved edits remain staged until Save Changes succeeds, so removing a stop is not cancellation or deletion. Today's Routes rows expand for inspection; map visibility toggles do not alter ownership.

This is a product decision about making commitments explicit: new work should appear as waiting work, not silently change an assignment already reviewed by the coordinator. Cancellation/reopening retains history, while changed dispatched routes carry redispatch warnings without claiming messages were sent.

## Product catalogues and loading

Fast job entry evolved from a single generic load field into optional brewery-filtered product lines with quantities, cargo units and packaging. Unknown size/weight remains unknown. Product-level loading manifests expose saved stop order, instructions and packaging; off-route collections remain separate from warehouse departure loads.

A brewery-facing catalogue supports its own request entry, with product snapshots preserved at submission/acceptance. This prevents a later catalogue edit from rewriting historical job details. The public seed uses fictional products and unverified example specifications rather than presenting manufacturer claims.

## Requests, approval and flexible collections

A separate brewery dashboard makes a request's status visible. Submitting a delivery is not the same as accepting work: requests stay outside the active-job and driver-assignment pool until operations approves them. Accept, Request Changes and Reject are explicit transitions with history. Acceptance creates one operational job with an unset charge, avoiding invented pricing.

Collection requests exposed a limitation of a product-only form. Empty containers and miscellaneous returns do not always map neatly to a brewery catalogue. The owner requested free-text collection descriptions with optional structured products. That description now survives request review, job creation, preview and manifests without being parsed into fabricated quantities.

## From React state to Go and PostgreSQL

The original reducer model was useful for fast frontend iteration but could not share state between tabs or survive refresh. A Go API and PostgreSQL persistence layer were introduced around the established models rather than rebuilding the interface.

The shared workspace now polls revisions and updates on focus. Mutations use transactions, entity versions and stable command IDs. Unique request/job links and active-assignment constraints protect against repeated approval and competing assignments. Saved routes, ordered stops, snapshots and cancellation history survive browser refresh and API restart. Explicit migrations/seeding avoid destructive automatic resets.

The release review retained these behaviors while improving test portability, numeric charge validation and pence aggregation. It also replaced company-owned imagery with an original text badge and sanitized identities in a separate release copy, preserving the original private project locally.

## Reliability and evidence

The original 156-test frontend suite expanded to cover shared API state and London dates. Release tests retain those interactions, add financial regressions and exercise actual PostgreSQL transactions. Integration tests use isolated schemas in a dedicated test database, including concurrent acceptance/assignment and stale edits. Browser checks cover the full request-to-manifest workflow, late arrivals, cancellations, refresh/restart and connection failures. The release verification document records actual results and limitations rather than treating reducer tests as API end-to-end proof.

## Lessons

- Simplifying the sequence can matter more than adding planning controls. A manual assignment workflow should be honest about its capabilities.
- Approval, operational status, draft selection and committed ownership are distinct states. Mixing them creates duplicate work and misleading feedback.
- Unknown data deserves a visible representation. A collection description is more truthful than forced catalogue choices or inferred weight.
- Persistence changes the meaning of Save. The UI must wait for acknowledgement, retain failed drafts and handle stale edits.
- Geographic context can improve inspection without claiming authoritative postal boundaries or road optimization.
- A public portfolio needs its own privacy, asset-rights and reproducibility review, not just a successful build.

## Authorship and assistance

The project owner provided the business context, approved visual direction and ticket-driven product decisions, including the driver-first simplification and flexible collection workflow. Code implementation, debugging, test execution, documentation drafting and release preparation were assisted by AI coding tools. This case study does not present AI-assisted implementation as independently performed professional client work, or claim unverified research or business results.

Production authentication/authorization, driver notifications, automatic optimization, accounting/inventory integration and deployment remain future development.
