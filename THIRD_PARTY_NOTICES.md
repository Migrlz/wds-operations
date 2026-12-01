# Third-party notices

## London postcode boundary data

**uk-postcode-polygons**, © Wikipedia contributors. Data licensed under [Creative Commons Attribution-ShareAlike 3.0 Unported](https://creativecommons.org/licenses/by-sa/3.0/) ([legal text](https://creativecommons.org/licenses/by-sa/3.0/legalcode)).

Source: [missinglink/uk-postcode-polygons](https://github.com/missinglink/uk-postcode-polygons), pinned revision [660f1d1d54a0524731a0ec688d63a3d913508ca3](https://github.com/missinglink/uk-postcode-polygons/tree/660f1d1d54a0524731a0ec688d63a3d913508ca3). The README at this revision explicitly declares the data licence. Eight source FeatureCollections (E, EC, N, NW, SE, SW, W, WC) were combined into the bundled 171-district file. Geometry remains unchanged. This combination and its data adaptations remain under the same applicable ShareAlike terms. Retain source/creator credit, licence links and changes notices. No endorsement is implied. See [data notice](assets/maps/NOTICE.md) and [coverage/accuracy limitations](docs/map-data.md).

These are approximate community representations, not authoritative postal/address/legal boundaries. Coverage omits outer-London postal areas. The map is not a road-routing engine.

## Basemap

OpenFreeMap dark style, with visible OpenFreeMap / OpenMapTiles / OpenStreetMap attribution. [OpenFreeMap](https://openfreemap.org/), [OpenMapTiles](https://openmaptiles.org/), [OpenStreetMap copyright and ODbL](https://www.openstreetmap.org/copyright). Runtime tiles/styles load remotely; no basemap tile archive is redistributed here. Keep their attribution visible. Screenshots retain the rendered map credits.

## Software

- MapLibre GL JS: BSD-3-Clause; see the installed package's LICENSE.txt and its third-party notices.
- React / React DOM: MIT.
- Vite: MIT; TypeScript: Apache-2.0.
- Lucide icons: ISC, including applicable upstream icon notices in its package licence.
- Turf: MIT.
- pgx and pgpassfile/pgservicefile/puddle: MIT; Go x/sync and x/text: BSD-3-Clause.
- Vitest, Testing Library and other development dependencies retain their individual package licences. Exact versions are locked in package-lock.json and backend/go.sum. This list is a reader guide, not a replacement for package licence files.

## Fonts

The interface requests Barlow and Barlow Condensed from Google Fonts, with local sans-serif fallbacks. These fonts are released under the SIL Open Font License 1.1; see [Barlow source and OFL](https://github.com/google/fonts/tree/main/ofl/barlow) and [Barlow Condensed](https://github.com/google/fonts/tree/main/ofl/barlowcondensed). No font files are bundled. Remote requests are another reason to use fictional data only in the prototype.

## Branding and screenshots

The public release uses an original, simple WDS text badge (assets/branding/wds-demo.svg), original fictional brewery/product labels and fictional destinations/orders/drivers. It contains no company logo, product photograph or reference mockup. The original company's private logo/reference files remain only in the separate original local project. WDS is a portfolio project title; this release does not claim affiliation, endorsement, client adoption or a commercial deployment.

Application screenshots were captured from this running prototype using synthetic records. Their map content retains the third-party attribution above. No blanket licence is asserted over third-party data, dependencies or imagery. See LICENSE.md for application-source terms.
