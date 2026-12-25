#!/usr/bin/env bash
# Generate regional PMTiles vector basemap for Eastern Himalayas using Planetiler (Docker).
# Requires ~4GB RAM and downloads Geofabrik India Eastern Zone OSM PBF.
set -euo pipefail

OUT_DIR="$(cd "$(dirname "$0")/.." && pwd)/services/tiles/output"
mkdir -p "$OUT_DIR"

echo "Building Eastern Himalayas PMTiles (bbox: Darjeeling, Kalimpong, Sikkim, Siliguri, Dooars)..."
docker run --rm -e JAVA_TOOL_OPTIONS="-Xmx4g" \
  -v "$OUT_DIR:/data" \
  ghcr.io/onthegomap/planetiler:latest \
  --download \
  --osm-url="https://download.geofabrik.de/asia/india/eastern-zone-latest.osm.pbf" \
  --bounds="87.8,26.4,89.6,28.2" \
  --output="/data/eastern_himalayas.pmtiles" \
  --force

echo "Done! Vector tiles written to $OUT_DIR/eastern_himalayas.pmtiles"
