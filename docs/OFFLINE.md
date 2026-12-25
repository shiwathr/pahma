# Offline Architecture — Viewing vs. Routing

PAHMA cleanly separates **Offline Map Viewing** from **Offline Routing**:

## Supported Today in PWA Mode
- **Installable Android / Desktop PWA** (`manifest.webmanifest` + Service Worker `/sw.js`)
- **Offline Map Viewing**: Pre-cached raster tiles (`OpenTopoMap`) and cached app shell
- **Offline Vector Data**: Regional GeoJSON bundles saved in **IndexedDB** (`pahma-offline-db`) for Tukvar Valley, Darjeeling, Kalimpong, Sikkim, and Siliguri/Dooars
- **Offline Bookmarks & Sync Queue**: Saved locations, saved routes, and pending contributions queue locally and sync when connectivity returns

## Not Active in Browser-Only Mode
- **Offline Turn-by-Turn Routing**: Requires a local routing graph (Valhalla tiles built from Geofabrik Eastern India `.osm.pbf`). Run `docker compose --profile routing up` on a local edge server or package tiles via a native mobile wrapper in a future phase.
