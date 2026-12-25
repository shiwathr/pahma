# PAHMA — Satellite Intelligence Module

**PAHMA Satellite Intelligence** integrates multi-source, public, keyless satellite Earth observation directly into PAHMA's MapLibre GL JS platform covering **Darjeeling, Kalimpong, Sikkim, Siliguri, Dooars, and the wider Eastern Himalayas**.

## Integrated Data-Source Adapters (`apps/web/src/lib/satellite.ts`)

| Source | Type / Freshness | Resolution | Licence | Keyless / CORS |
|---|---|---|---|---|
| **NASA GIBS WMTS** (`VIIRS_SNPP_CorrectedReflectance_TrueColor`, `MODIS_Terra_CorrectedReflectance_TrueColor`, `MODIS_Terra_CorrectedReflectance_Bands721`, `MODIS_Terra_NDVI_8Day`) | **Near-Real-Time** (daily / 8-day) & **Historical** date selector | 250 m – 375 m | Public Domain (NASA Open Data) | Yes (`*`) |
| **Copernicus Sentinel-2 Cloudless (EOX)** | **Annual Cloudless Mosaic** (`2018`–`2024`) | 10 m | CC-BY 4.0 | Yes (`*`) |
| **Copernicus Sentinel-2 L2A** (Planetary Computer STAC + TiTiler, Earth Search STAC fallback) | **Near-Real-Time** (last 14d) & **Historical** scenes (`Visual`, `False Color NIR`, live **`NDVI`** `(B08-B04)/(B08+B04)`) | 10 m | Copernicus Open Access | Yes (`*`) |
| **Copernicus Sentinel-1 RTC** (Planetary Computer STAC + TiTiler) | **All-Weather C-Band SAR Radar** (`VV`, `VH`) — penetrates monsoon clouds | 10 m | Copernicus Open Access | Yes (`*`) |
| **USGS / NASA Landsat Collection 2 L2** (Planetary Computer STAC + TiTiler) | **Historical Archive** (`RGB` + live **`NDVI`** `(nir08-red)/(nir08+red)`) | 30 m | Public Domain (USGS) | Yes (`*`) |
| **AWS Open Data Terrarium DEM** | **Elevation & Terrain** (3D relief, hillshade, slope, aspect, contours, watershed) | ~30 m | Public Domain / Open Data | Yes (`*`) |

## Key Features
- **Independent Opacity Slider (`10–100%`)** overlaying satellite imagery cleanly beneath vector roads, tea garden plots, rivers, boundaries, and POIs.
- **Split-Screen Swipe Comparison**: Two synchronized MapLibre GL JS canvases clipped with a draggable vertical divider for comparing **2018 vs 2024**, **Optical vs Sentinel-1 Radar**, **True Color vs NDVI**, or any two STAC scene dates.
- **Real Cloud Coverage % & Acquisition Dates**: Parsed directly from STAC `eo:cloud_cover` and `datetime` properties (Sentinel-1 radar scenes clearly marked `SAR · Cloud-free`).
- **Scene Footprint Overlay**: Exact swath boundary drawn on the map for any selected STAC scene.
- **Graceful Fallback**: Planetary Computer STAC falls back automatically to **AWS Element84 Earth Search STAC** for Sentinel-2 metadata; unavailable tile sources direct users to NASA GIBS / EOX Cloudless mosaics.
- **Downloadable Outputs**: Export active scene/view metadata & footprint as **GeoJSON** or export a **PNG** map snapshot.

## Environment Configuration (`.env.example`)
All endpoints are public and require **no API secrets**:
```env
VITE_SAT_GIBS_URL=https://gibs.earthdata.nasa.gov/wmts/epsg3857/best
VITE_SAT_EOX_URL=https://tiles.maps.eox.at/wmts/1.0.0
VITE_SAT_PC_STAC_URL=https://planetarycomputer.microsoft.com/api/stac/v1
VITE_SAT_PC_DATA_URL=https://planetarycomputer.microsoft.com/api/data/v1
VITE_SAT_EARTH_SEARCH_URL=https://earth-search.aws.element84.com/v1
```

## Testing
```bash
pytest tests/test_satellite_adapters.py -v
```
