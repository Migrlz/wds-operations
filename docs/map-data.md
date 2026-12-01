# London postcode district data

## Source and reuse

© Wikipedia contributors. CC BY-SA 3.0 Unported: https://creativecommons.org/licenses/by-sa/3.0/
Source repository: https://github.com/missinglink/uk-postcode-polygons
Pinned commit: 660f1d1d54a0524731a0ec688d63a3d913508ca3 (2025-11-27).
Retrieved 2026-10-21 from geojson/{E,EC,N,NW,SE,SW,W,WC}.geojson.
Upstream exports Wikipedia-linked KML to GeoJSON. It is community-maintained, not an official Royal Mail or ONS boundary product. Commit date is not a survey date.

The bundled assets/maps/london-districts.geojson combines those eight FeatureCollections. All original geometry coordinates and properties are retained. Combination/repackaging is the only stored change. This combined data remains CC BY-SA 3.0; retain attribution, source links, licence link and change notice when redistributing or adapting it. This licence notice applies to boundary data, not the independently authored application code.

## Structure and checks

171 features, 171 unique names, all Polygon geometries, longitude/latitude WGS84 coordinates in GeoJSON order. Counts: E 20, EC 23, N 23, NW 11, SE 28, SW 27, W 25, WC 14.
Verification checks names, finite geographic coordinates, closed nonempty rings, plausible London bounds, unique IDs and coverage of all initial demo outward codes. Focused tests preserve these invariants. This is structural verification, not a cadastral survey or proof that all shared edges are topologically perfect.

Includes E1, N1, NW10, SE1 and SW4. W1 is subdivided into W1B/W1C/W1D/W1F/W1G/W1H/W1J/W1K/W1S/W1T/W1U/W1W; no fictional W1 polygon or aggregate label is created. Likewise EC, WC and SW1 retain genuine lettered districts. Non-geographic/special postal codes may be absent.

## Completeness and accuracy limits

Coverage is the eight London postal areas, not Greater London's administrative extent. Outer-London areas such as BR, CR, DA, EN, HA, IG, KT, RM, SM, TW and UB are outside this bundle. The app flags filtered jobs whose district is not covered; no approximate substitute is drawn.
Postcodes identify delivery routes, not legally fixed areas. Polygons are approximate community representations; no accuracy tolerance, official completeness assurance or effective date is supplied upstream. Changes since compilation may be missing. Do not use for navigation, routing guarantees, legal boundaries or address verification.

Labels are computed from each real polygon using Turf point-on-feature; coordinates are on/inside supplied geography. Runtime styling adds IDs/area colours without changing geometry. Small neighbouring labels may be suppressed by collision detection until zoomed in.

## Basemap and attribution

MapLibre GL JS renders https://tiles.openfreemap.org/styles/dark using OpenFreeMap / OpenMapTiles / OpenStreetMap data. MapLibre's attribution control preserves provider credits; the district source adds © Wikipedia contributors and the CC BY-SA 3.0 link. Do not hide these credits.
Official integration guide: https://openfreemap.org/quick_start/
Internet access and WebGL are required for the basemap. Boundary data is bundled locally. A load failure is reported explicitly; the district selector and job details remain usable. No static/fabricated geometry fallback is introduced.

## Job matching and scope

Full UK postcode format is normalized (case and whitespace) and its outward district extracted: E1 6AN → E1, NW10 7AA → NW10. W1F stays W1F. This validates syntax, not address existence.
Map and table share date, search, area, type and status filters. Hover and selected details derive from current React state, including cancelled jobs when not filtered out. KPI, driver, area and quoted-charge panels use all jobs on the selected date. Cancelled charges remain excluded.
The public release uses original fictional brewery labels. Orders, addresses, loads, statuses, assignments and charges are fictional. No real customer-order relationship is asserted.

## Route planner integration (Ticket 1.3)

Planner parent groups (for example WC1 and EC1) expand to existing lettered district names; their geometry is never merged or drawn manually. Route coverage layers use exact district membership from non-cancelled route jobs on the selected date. Driver route overlays show full route contents independently of dashboard job filters, as labelled in Map Layers. Existing table/map hover scope follows shared job filters, including Show cancelled. Dashboard area and active KPI counts now exclude cancelled jobs, with separate historical totals. Verified stop points and road-routing adapters are prepared, but sample jobs and Warehouse have no verified coordinates, so no invented stop pins or connectors are rendered. See route-planner.md.

## Label rendering update — Ticket 1.6

The original label point-on-feature coordinates and district geometry are retained. Coverage glyphs and postcode names are combined into a single collision-tested symbol so state markers cannot displace district text. Postcode labels render above dynamically added polygon fills/outlines, with selected/active district placement priority. Postcode placement is isolated from basemap source collision placement; collisions between ordinary postcode names remain enabled. Only the one hovered/inspected name can overlap, at its unchanged geographic anchor. Small adjoining lettered districts may still need zooming to read all labels without crowding. This is a style/interaction change, with no geographic data adaptation or attribution change.

