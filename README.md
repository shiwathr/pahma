# PAHMA — Pahadi Manchitra (पहाडी मानचित्र)

**Tagline:** *A map of our mountains, built by us.*

PAHMA is an independent, open-source-powered mapping, navigation, GIS, and geospatial intelligence platform originating in the Eastern Himalayas — starting with **Tukvar Valley, Darjeeling** as the local mapping pilot and covering **Darjeeling, Kalimpong, Sikkim, Siliguri, and Dooars**.

---

## Architecture & Open-Source Stack

| Layer | Technology | Paid Keys Required? |
|---|---|---|
| Frontend (`apps/web`) | React 18, TypeScript, Vite, Tailwind CSS, MapLibre GL JS, PWA | None |
| Admin (`apps/admin`) | React 18, TypeScript, Vite, Tailwind CSS | None |
| Backend (`services/api`) | Python 3.12, FastAPI, SQLAlchemy 2, NumPy, Pillow | None |
| Database (`database/`) | PostgreSQL 16 + PostGIS 3.4 (zero-Docker SQLite fallback for dev) | None |
| Basemaps | OpenFreeMap Liberty/Positron (OSM), OpenTopoMap (SRTM), EOX Sentinel-2 Cloudless (CC-BY 4.0) | None |
| Geocoding | Hybrid local DB (English + नेपाली aliases) + Photon + Nominatim | None |
| Routing | Valhalla (`auto`, `bicycle`, `pedestrian`) + elevation profile + OSRM fallback | None |
| Terrain / DEM | AWS Open Data Terrarium DEM (3D terrain, hillshade, slope, aspect, marching-squares contours, D8 watershed) | None |
| GIS Export | GeoJSON, KML, GPX, and genuine QGIS-compatible OGC GeoPackage (`.gpkg`) | None |
| Offline | Installable Android/Desktop PWA, Service Worker tile cache, IndexedDB bundles & sync queue | None |
| Vector Tiles | Planetiler / PMTiles regional build script (`scripts/export_pmtiles.sh`) | None |
| Permanent Map Maker | Firebase Auth (Google Sign-In) + Firestore Enterprise DB `pahma-db` (owner-only write, public read, zero PII) | Free tier |

---

## Owner Google Login & Permanent Map Maker

- Verified platform owner (`shiwathr@gmail.com`) can sign in via **Profile → Continue with Google** on the web app.
- Signing in unlocks the floating **`+ Pin` / `+ Line` / `+ Polygon`** toolbar above the map.
- Every permanent feature saves EN/NE names, category, custom color, division/locality, DEM-sampled elevation, description, access notes, tags, optional `https://` photo URL, and source note to Firestore (`pahma-db` → `map_features`).
- All visitors see permanent markers, lines, and polygons live and can search/inspect/export them as GeoJSON, while `firestore.rules` restricts all writes strictly to the verified owner account.

---

## Quick Start (Local Development)

### 1. Start the Backend API
```bash
cd pahma/services/api
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
On first boot, FastAPI initializes the schema and idempotently seeds genuine OpenStreetMap datasets from `geodata/processed/` and `geodata/boundaries/` (Tukvar Valley pilot: **1,643 tea cultivation plots**, **959 roads/footpaths**, **79 rivers/streams**, **144 POIs**, plus **36 regional EN/NE places** and **3 OSM community boundaries**).

### 2. Start the Web App
```bash
cd pahma/apps/web
npm install
npm run dev
```
Open `http://localhost:5173`.

### 3. Start the Admin Console
```bash
cd pahma/apps/admin
npm install
npm run dev
```
Open `http://localhost:5174` and sign in using the configured `PAHMA_BOOTSTRAP_ADMIN_EMAIL` / `PAHMA_BOOTSTRAP_ADMIN_PASSWORD` (defaults in `.env.example` — change immediately before production).

---

## Full Production Stack (Docker Compose + PostGIS)

```bash
cp .env.example .env
# Edit .env with strong secrets
docker compose up -d
```

Optional self-hosted profiles:
- `docker compose --profile routing up -d` — Self-hosted **Valhalla** engine for Eastern India OSM PBF
- `docker compose --profile geocoding up -d` — Self-hosted **Nominatim** geocoder

---

## Running Tests

```bash
cd pahma
pytest tests/test_api.py -v
```

---

## Documentation
- [Tukvar Valley Pilot](docs/PILOT_TUKVAR.md)
- [Offline Architecture](docs/OFFLINE.md)
- [Licensing & Attribution](docs/LICENSING.md)

## Licensing & Attribution
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL 1.0)
- Topographic basemap © [OpenTopoMap](https://opentopomap.org) (CC-BY-SA)
- Satellite mosaic: Sentinel-2 cloudless by EOX IT Services GmbH (CC-BY 4.0)
- Elevation DEM: AWS Open Data Terrarium Tiles
- Administrative boundaries shown are community-mapped OpenStreetMap polygons and **not** official government delimitations.
