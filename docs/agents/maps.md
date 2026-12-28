# Map system

Read this before touching maps, the layout editor, sun or shadow.

## Map types

Every map has a `type: 'outdoor' | 'indoor'`:

- **garden** — outdoor space. Has `lat`, `lon`, compass `bearing` (direction the map's "up" points), and real-world dimensions. Sun overlay and shadow simulation apply.
- **indoor** — floor plan with rooms, walls, doors, windows. No GPS, no sun features.

## SVG canvas

- The SVG `viewBox` comes from `map.viewbox` in the DB — never hardcode it.
- The SVG scales to fill its container using `preserveAspectRatio="xMidYMid meet"` (letterbox).
- In landscape-mobile (`@media (orientation: landscape) and (max-height: 500px)`), `.landscape-mobile-hide` hides the BottomNav and the MapTopBar so the map fills the viewport.
- Scale is `PX_PER_M = 46` (46 px = 1 m). This will become per-map; do not assume it is fixed.

## MapPage layout (floating chrome)

The MapPage is a full-bleed map with four floating components on top:

- `MapTopBar` (top-left) — garden name + ⌄ menu (switch / settings)
- `MapActionCluster` (top-right) — icon-only actions, shrinks to 4 icons on mobile + ⋯ for the rest
- `GardenBiodiversityCard mode="pill"` (top-right, below cluster) — outdoor only; click opens full card as modal
- `MapBottomSheet` — peek state shows care-needs count; expanded shows `CareNeedsList` or, in sun mode, `SunControls`

The right-side sidebar and the top pill-toolbar were removed on 2026-05-27. See `docs/plans/2026-05-27-mappage-redesign-design.md`.

## Coordinate system

SVG coordinates are the source of truth. `screenToSVG()` converts pointer events to SVG space. Do not apply manual rotation transforms when computing coordinates.

## Shadow casters

Shadow casters are derived per-map from canvas data via `deriveAllShadowCasters()` in `utils/gardenFromCanvas.ts`. The function combines fence casters, structure casters (both computed from zones), and per-map `shadowCasters` stored in canvas data. The editor supports adding/editing/deleting shadow casters per map. Sun overlays (`SunDebugOverlay`, `SunDirectionArrow`, `SunHeatmap`, `DebugSvfOverlay`) now take `gardenBounds` (and bearing/lat/lon where relevant) as required per-map props — there is no hardcoded garden constant left. The sun calculation uses the map's own scale (`mapScalePxPerM(canvasData)`): the starter wizard and the background calibration set another one. Pots and plant markers are still drawn at the fixed `PX_PER_M = 46` in `gardenStructures.ts`. For sun at one point use `engine.getSunHoursAtPosition`; it doesn't compute the whole map.

## New garden onboarding

When a user creates a new garden, the minimum required fields are:
- Name
- Dimensions (width × depth in metres)
- GPS location (lat/lon) — for sun position
- Compass bearing of the map's "up" direction

Indoor maps only need a name and dimensions.
