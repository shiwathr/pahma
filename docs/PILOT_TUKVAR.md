# Tukvar Valley Pilot — Darjeeling (तुक्वर उपत्यका पाइलट)

## Overview
Tukvar Valley (approx. `27.038°N–27.098°N, 88.220°E–88.295°E`) is the initial local mapping pilot for **PAHMA**.

## Genuine OpenStreetMap Datasets Included
Fetched via `scripts/fetch_osm_data.py` and `scripts/fetch_regional_nominatim.py` (ODbL 1.0):

| Layer | File | Features |
|---|---|---|
| Tea Garden & Cultivation Plots (`landuse=farmland, crop=tea`) | `geodata/processed/tukvar_tea_estates.geojson` | 1,643 polygons |
| Mountain Roads, Tracks & Footpaths | `geodata/processed/tukvar_roads.geojson` | 959 lines |
| Rivers & Streams | `geodata/processed/tukvar_rivers.geojson` | 79 lines |
| Water Bodies | `geodata/processed/tukvar_lakes.geojson` | 1 polygon |
| Places, Schools, Hospitals, Tourism & Landmarks | `geodata/processed/tukvar_places.geojson` | 144 features |

## Local Field Data Import Workflow
1. Collect points/tracks/polygons via QGIS, Organic Maps, OsmAnd, or GPS phone apps as **GeoJSON**, **KML**, or **GPX**.
2. Open **PAHMA GIS** to inspect, measure area/distance, and export QGIS-compatible `.gpkg` files.
3. Open **PAHMA Studio → Publish**, attach mandatory provenance (`source`, `licence`, `attribution`), validate geometry, and publish.
4. Verifiers/Admins approve pending community submissions inside **PAHMA Admin** before promoting them to `verified`.
