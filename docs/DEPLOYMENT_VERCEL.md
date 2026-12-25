# Deploying PAHMA on Vercel

## Live Standalone Architecture (`apps/web`)
`apps/web` is configured to deploy directly to **Vercel** (`apps/web/vercel.json`) with **zero paid APIs** and **zero required backend server** for map exploration, navigation, GIS, terrain, and offline viewing:

- **Genuine OSM GeoJSON Bundles** (`/geodata/*.geojson`, ~3.2 MB raw, ~400 KB gzipped on Vercel Edge CDN):
  - Tukvar Valley Pilot (`1,643` tea cultivation plots, `959` roads/footpaths, `79` rivers/streams, `1` water body, `144` POIs)
  - Eastern Himalayas Regional POIs (`36` English + Nepali places)
  - OSM Community Administrative Boundaries (`Darjeeling District`, `Kalimpong District`, `Sikkim` — non-official)
- **Live Browser-Direct Open-Source Services (CORS `*`)**:
  - **Search**: Local EN/NE dataset + live `photon.komoot.io`
  - **Reverse Geocoding**: Live `nominatim.openstreetmap.org`
  - **Routing**: Live `valhalla1.openstreetmap.de` (driving/walking/cycling + alternatives + maneuvers) with `router.project-osrm.org` fallback
  - **Terrain & Elevation**: Live **AWS Open Data Terrarium DEM** (MapLibre 3D relief + hillshade + browser-decoded elevation/slope/aspect + marching-squares contours + D8 watershed drainage)
  - **GIS Import/Export**: Client-side GeoJSON, KML, and GPX import/export
  - **Offline**: Service Worker tile cache + IndexedDB regional packages

## Connecting Full Backend (`services/api` + PostGIS)
When you deploy `services/api` + PostgreSQL/PostGIS (via `docker-compose.yml` or free-tier container host), set this Vercel Environment Variable on the project and redeploy:

```env
VITE_API_BASE_URL=https://your-pahma-api.example.com/api/v1
```

This unlocks:
- Platform Owner (`shiwathr@gmail.com`) & contributor JWT accounts
- Contribution moderation & dataset verification
- Server-side OGC **GeoPackage (`.gpkg`)** binary export
- PostGIS spatial queries, saved locations/routes cloud sync & audit logs

## Deploying Admin Console (`apps/admin`)
Create a second Vercel project pointing to the same repository with `Root Directory = apps/admin` and `VITE_API_BASE_URL` set to your FastAPI URL.
