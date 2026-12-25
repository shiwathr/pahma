// =============================================================================
// PAHMA — Satellite Intelligence Data-Source Adapters
// All endpoints are public, documented, free-tier, keyless, and CORS-enabled (*).
// NEVER hardcode API secrets here. Override endpoints via VITE_SAT_* env vars.
// =============================================================================

export type SatelliteProviderId =
  | 'nasa-gibs'
  | 'eox-sentinel2'
  | 'pc-sentinel2'
  | 'pc-sentinel1'
  | 'pc-landsat'
  | 'terrarium-dem';

export type ImageryFreshness = 'near-real-time' | 'historical' | 'annual-mosaic' | 'elevation';

export interface SatelliteLayerDef {
  id: string;
  provider: SatelliteProviderId;
  name: string;
  shortName: string;
  category: 'optical' | 'radar' | 'ndvi' | 'false-color' | 'terrain';
  freshness: ImageryFreshness;
  resolution: string;
  description: string;
  attribution: string;
  licence: string;
  docsUrl: string;
  tileUrl: string;
  tileSize?: number;
  maxZoom: number;
  scheme?: 'xyz' | 'wmts-zyx';
  supportsDate?: boolean;
  supportsCloudFilter?: boolean;
  acquisitionDate?: string;
  cloudCoverPct?: number | null;
  sceneId?: string;
  footprint?: GeoJSON.Geometry | null;
  fallbackTileUrl?: string;
}

export interface StacSceneItem {
  id: string;
  collection: 'sentinel-2-l2a' | 'sentinel-1-rtc' | 'landsat-c2-l2';
  providerLabel: string;
  acquisitionDate: string; // ISO string
  dateShort: string; // YYYY-MM-DD
  cloudCoverPct: number | null;
  platform: string;
  freshness: ImageryFreshness;
  bbox: [number, number, number, number];
  geometry: GeoJSON.Geometry;
  previewUrl?: string;
  source: 'planetary-computer' | 'earth-search';
  attribution: string;
  licence: string;
}

// Configurable public base URLs (no secrets required)
const GIBS_BASE = (import.meta.env.VITE_SAT_GIBS_URL || 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best').replace(/\/$/, '');
const EOX_BASE = (import.meta.env.VITE_SAT_EOX_URL || 'https://tiles.maps.eox.at/wmts/1.0.0').replace(/\/$/, '');
const PC_STAC_URL = (import.meta.env.VITE_SAT_PC_STAC_URL || 'https://planetarycomputer.microsoft.com/api/stac/v1').replace(/\/$/, '');
const PC_DATA_URL = (import.meta.env.VITE_SAT_PC_DATA_URL || 'https://planetarycomputer.microsoft.com/api/data/v1').replace(/\/$/, '');
const EARTH_SEARCH_URL = (import.meta.env.VITE_SAT_EARTH_SEARCH_URL || 'https://earth-search.aws.element84.com/v1').replace(/\/$/, '');
const TERRARIUM_BASE = (import.meta.env.VITE_TERRARIUM_URL || 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png');

export const EOX_AVAILABLE_YEARS = [2018, 2019, 2020, 2021, 2022, 2023, 2024];

export function buildGibsUrl(layerName: string, dateStr: string, ext: 'jpg' | 'png' = 'jpg'): string {
  // NASA GIBS uses {z}/{y}/{x}. Use 'default' (latest available) when dateStr === 'latest'
  const timeSegment = !dateStr || dateStr === 'latest' ? 'default' : `default/${dateStr}`;
  return `${GIBS_BASE}/${layerName}/${timeSegment}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.${ext}`;
}

export function buildEoxUrl(year: number): string {
  const safeYear = EOX_AVAILABLE_YEARS.includes(year) ? year : 2024;
  return `${EOX_BASE}/s2cloudless-${safeYear}_3857/default/g/{z}/{y}/{x}.jpg`;
}

export function buildStaticSatelliteLayers(gibsDate = 'latest', eoxYear = 2024): SatelliteLayerDef[] {
  const isLatest = !gibsDate || gibsDate === 'latest';
  return [
    {
      id: 'nasa-viirs-truecolor',
      provider: 'nasa-gibs',
      name: 'NASA GIBS — VIIRS True Color',
      shortName: 'VIIRS NRT',
      category: 'optical',
      freshness: isLatest ? 'near-real-time' : 'historical',
      resolution: '375 m / pixel',
      description: 'Daily Suomi NPP VIIRS true-color observation across the entire Eastern Himalaya & Tibetan Plateau.',
      attribution: 'NASA EOSDIS Global Imagery Browse Services (GIBS)',
      licence: 'Public Domain (NASA Open Data)',
      docsUrl: 'https://nasa-gibs.github.io/gibs-api-docs/',
      tileUrl: buildGibsUrl('VIIRS_SNPP_CorrectedReflectance_TrueColor', gibsDate, 'jpg'),
      tileSize: 256,
      maxZoom: 9,
      scheme: 'wmts-zyx',
      supportsDate: true,
      acquisitionDate: isLatest ? 'Latest available pass (NRT)' : gibsDate,
      fallbackTileUrl: buildEoxUrl(2024),
    },
    {
      id: 'nasa-modis-truecolor',
      provider: 'nasa-gibs',
      name: 'NASA GIBS — MODIS Terra True Color',
      shortName: 'MODIS NRT',
      category: 'optical',
      freshness: isLatest ? 'near-real-time' : 'historical',
      resolution: '250 m / pixel',
      description: 'Daily Terra MODIS optical imagery with historical archive back to 2000.',
      attribution: 'NASA EOSDIS GIBS (MODIS Terra)',
      licence: 'Public Domain (NASA Open Data)',
      docsUrl: 'https://nasa-gibs.github.io/gibs-api-docs/',
      tileUrl: buildGibsUrl('MODIS_Terra_CorrectedReflectance_TrueColor', gibsDate, 'jpg'),
      tileSize: 256,
      maxZoom: 9,
      scheme: 'wmts-zyx',
      supportsDate: true,
      acquisitionDate: isLatest ? 'Latest available pass (NRT)' : gibsDate,
      fallbackTileUrl: buildEoxUrl(2024),
    },
    {
      id: 'nasa-modis-721',
      provider: 'nasa-gibs',
      name: 'NASA GIBS — False Color (Bands 7-2-1)',
      shortName: 'MODIS 7-2-1',
      category: 'false-color',
      freshness: isLatest ? 'near-real-time' : 'historical',
      resolution: '250 m / pixel',
      description: 'SWIR/NIR false-color composite highlighting snowpack (cyan), vegetation (green), floods, and burn scars (red/brown).',
      attribution: 'NASA EOSDIS GIBS (MODIS Terra 7-2-1)',
      licence: 'Public Domain (NASA Open Data)',
      docsUrl: 'https://nasa-gibs.github.io/gibs-api-docs/',
      tileUrl: buildGibsUrl('MODIS_Terra_CorrectedReflectance_Bands721', gibsDate, 'jpg'),
      tileSize: 256,
      maxZoom: 9,
      scheme: 'wmts-zyx',
      supportsDate: true,
      acquisitionDate: isLatest ? 'Latest available pass (NRT)' : gibsDate,
    },
    {
      id: 'nasa-modis-ndvi',
      provider: 'nasa-gibs',
      name: 'NASA GIBS — MODIS 8-Day NDVI',
      shortName: 'MODIS NDVI',
      category: 'ndvi',
      freshness: isLatest ? 'near-real-time' : 'historical',
      resolution: '250 m / pixel',
      description: 'Normalized Difference Vegetation Index (8-day composite) tracking tea garden health, forests & monsoon greening.',
      attribution: 'NASA EOSDIS GIBS (MODIS Terra NDVI 8-Day)',
      licence: 'Public Domain (NASA Open Data)',
      docsUrl: 'https://nasa-gibs.github.io/gibs-api-docs/',
      tileUrl: buildGibsUrl('MODIS_Terra_NDVI_8Day', gibsDate, 'png'),
      tileSize: 256,
      maxZoom: 9,
      scheme: 'wmts-zyx',
      supportsDate: true,
      acquisitionDate: isLatest ? 'Latest 8-day composite' : gibsDate,
    },
    {
      id: `eox-s2-${eoxYear}`,
      provider: 'eox-sentinel2',
      name: `Copernicus Sentinel-2 Cloudless (${eoxYear})`,
      shortName: `S2 ${eoxYear}`,
      category: 'optical',
      freshness: 'annual-mosaic',
      resolution: '10 m / pixel',
      description: `Cloud-free annual Sentinel-2 optical mosaic for ${eoxYear} covering Darjeeling, Kalimpong, Sikkim & Dooars.`,
      attribution: `Sentinel-2 cloudless (s2maps.eu) by EOX IT Services GmbH (${eoxYear}, CC-BY 4.0)`,
      licence: 'CC-BY 4.0',
      docsUrl: 'https://s2maps.eu/',
      tileUrl: buildEoxUrl(eoxYear),
      tileSize: 256,
      maxZoom: 14,
      scheme: 'wmts-zyx',
      acquisitionDate: `${eoxYear} annual cloudless composite`,
      cloudCoverPct: 0,
    },
    {
      id: 'terrarium-elevation',
      provider: 'terrarium-dem',
      name: 'AWS Terrarium DEM (Elevation)',
      shortName: 'DEM Relief',
      category: 'terrain',
      freshness: 'elevation',
      resolution: '~30 m / pixel',
      description: 'Open elevation tiles (SRTM / GMTED / Copernicus-derived) powering hillshade & 3D Himalayan topography.',
      attribution: 'AWS Open Data Terrarium Tiles (Mapzen / SRTM)',
      licence: 'Public Domain / Open Data',
      docsUrl: 'https://registry.opendata.aws/terrain-tiles/',
      tileUrl: TERRARIUM_BASE,
      tileSize: 256,
      maxZoom: 14,
      scheme: 'xyz',
      acquisitionDate: 'Static DEM composite',
    },
  ];
}

// Convert a real STAC scene into a live MapLibre raster tile layer via Planetary Computer TiTiler
export function buildLayerFromStacScene(
  scene: StacSceneItem,
  mode: 'visual' | 'ndvi' | 'false-color' | 'vv' | 'vh' = 'visual'
): SatelliteLayerDef {
  const baseTiles = `${PC_DATA_URL}/collections/${scene.collection}/items/${encodeURIComponent(scene.id)}/tiles/WebMercatorQuad/{z}/{x}/{y}@1x`;

  if (scene.collection === 'sentinel-1-rtc') {
    const pol = mode === 'vh' ? 'vh' : 'vv';
    const rescale = pol === 'vh' ? '0,0.12' : '0,0.4';
    return {
      id: `stac-${scene.id}-${pol}`,
      provider: 'pc-sentinel1',
      name: `Sentinel-1 Radar (${pol.toUpperCase()}) · ${scene.dateShort}`,
      shortName: `S1 ${pol.toUpperCase()}`,
      category: 'radar',
      freshness: isRecentDate(scene.dateShort, 14) ? 'near-real-time' : 'historical',
      resolution: '10 m C-band SAR',
      description: `All-weather ${pol.toUpperCase()}-polarized Synthetic Aperture Radar — penetrates Darjeeling & Sikkim monsoon clouds day and night.`,
      attribution: scene.attribution,
      licence: scene.licence,
      docsUrl: 'https://planetarycomputer.microsoft.com/dataset/sentinel-1-rtc',
      tileUrl: `${baseTiles}?assets=${pol}&rescale=${rescale}&colormap_name=gray`,
      tileSize: 256,
      maxZoom: 15,
      scheme: 'xyz',
      acquisitionDate: scene.acquisitionDate,
      cloudCoverPct: null,
      sceneId: scene.id,
      footprint: scene.geometry,
      fallbackTileUrl: buildEoxUrl(2024),
    };
  }

  if (scene.collection === 'landsat-c2-l2') {
    if (mode === 'ndvi') {
      return {
        id: `stac-${scene.id}-ndvi`,
        provider: 'pc-landsat',
        name: `Landsat NDVI · ${scene.dateShort}`,
        shortName: 'Landsat NDVI',
        category: 'ndvi',
        freshness: 'historical',
        resolution: '30 m / pixel',
        description: 'Live Normalized Difference Vegetation Index (nir08 - red)/(nir08 + red) computed from Landsat Collection 2 L2.',
        attribution: scene.attribution,
        licence: scene.licence,
        docsUrl: 'https://planetarycomputer.microsoft.com/dataset/landsat-c2-l2',
        tileUrl: `${baseTiles}?expression=(nir08-red)%2F(nir08%2Bred)&asset_as_band=true&rescale=-0.2,0.8&colormap_name=rdylgn`,
        tileSize: 256,
        maxZoom: 14,
        scheme: 'xyz',
        acquisitionDate: scene.acquisitionDate,
        cloudCoverPct: scene.cloudCoverPct,
        sceneId: scene.id,
        footprint: scene.geometry,
        fallbackTileUrl: buildGibsUrl('MODIS_Terra_NDVI_8Day', 'latest', 'png'),
      };
    }
    return {
      id: `stac-${scene.id}-rgb`,
      provider: 'pc-landsat',
      name: `Landsat RGB · ${scene.dateShort}`,
      shortName: 'Landsat RGB',
      category: 'optical',
      freshness: 'historical',
      resolution: '30 m / pixel',
      description: `USGS/NASA Landsat (${scene.platform}) Collection 2 Level-2 historical surface reflectance.`,
      attribution: scene.attribution,
      licence: scene.licence,
      docsUrl: 'https://planetarycomputer.microsoft.com/dataset/landsat-c2-l2',
      tileUrl: `${baseTiles}?assets=red&assets=green&assets=blue&color_formula=gamma%20RGB%202.7,%20saturation%201.5,%20sigmoidal%20RGB%2015%200.55`,
      tileSize: 256,
      maxZoom: 14,
      scheme: 'xyz',
      acquisitionDate: scene.acquisitionDate,
      cloudCoverPct: scene.cloudCoverPct,
      sceneId: scene.id,
      footprint: scene.geometry,
      fallbackTileUrl: buildEoxUrl(2024),
    };
  }

  // Default: sentinel-2-l2a
  if (mode === 'ndvi') {
    return {
      id: `stac-${scene.id}-ndvi`,
      provider: 'pc-sentinel2',
      name: `Sentinel-2 NDVI · ${scene.dateShort}`,
      shortName: 'S2 NDVI',
      category: 'ndvi',
      freshness: isRecentDate(scene.dateShort, 14) ? 'near-real-time' : 'historical',
      resolution: '10 m / pixel',
      description: 'Live 10m NDVI = (B08 - B04) / (B08 + B04) computed on-the-fly from Copernicus Sentinel-2 L2A bands.',
      attribution: scene.attribution,
      licence: scene.licence,
      docsUrl: 'https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a',
      tileUrl: `${baseTiles}?expression=(B08-B04)%2F(B08%2BB04)&asset_as_band=true&rescale=-0.2,0.8&colormap_name=rdylgn`,
      tileSize: 256,
      maxZoom: 15,
      scheme: 'xyz',
      acquisitionDate: scene.acquisitionDate,
      cloudCoverPct: scene.cloudCoverPct,
      sceneId: scene.id,
      footprint: scene.geometry,
      fallbackTileUrl: buildGibsUrl('MODIS_Terra_NDVI_8Day', 'latest', 'png'),
    };
  }

  if (mode === 'false-color') {
    return {
      id: `stac-${scene.id}-nir`,
      provider: 'pc-sentinel2',
      name: `Sentinel-2 False Color NIR · ${scene.dateShort}`,
      shortName: 'S2 NIR',
      category: 'false-color',
      freshness: isRecentDate(scene.dateShort, 14) ? 'near-real-time' : 'historical',
      resolution: '10 m / pixel',
      description: 'Color-infrared composite (B08, B04, B03) emphasizing dense tea gardens & forest canopy in bright red.',
      attribution: scene.attribution,
      licence: scene.licence,
      docsUrl: 'https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a',
      tileUrl: `${baseTiles}?assets=B08&assets=B04&assets=B03&rescale=0,3500`,
      tileSize: 256,
      maxZoom: 15,
      scheme: 'xyz',
      acquisitionDate: scene.acquisitionDate,
      cloudCoverPct: scene.cloudCoverPct,
      sceneId: scene.id,
      footprint: scene.geometry,
      fallbackTileUrl: buildEoxUrl(2024),
    };
  }

  return {
    id: `stac-${scene.id}-visual`,
    provider: 'pc-sentinel2',
    name: `Sentinel-2 L2A · ${scene.dateShort}`,
    shortName: 'S2 L2A',
    category: 'optical',
    freshness: isRecentDate(scene.dateShort, 14) ? 'near-real-time' : 'historical',
    resolution: '10 m / pixel',
    description: `Copernicus Sentinel-2 (${scene.platform}) calibrated true-color scene.`,
    attribution: scene.attribution,
    licence: scene.licence,
    docsUrl: 'https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a',
    tileUrl: `${baseTiles}?assets=visual`,
    tileSize: 256,
    maxZoom: 15,
    scheme: 'xyz',
    acquisitionDate: scene.acquisitionDate,
    cloudCoverPct: scene.cloudCoverPct,
    sceneId: scene.id,
    footprint: scene.geometry,
    fallbackTileUrl: buildEoxUrl(2024),
  };
}

function isRecentDate(dateShort: string, days: number): boolean {
  const dt = new Date(dateShort).getTime();
  if (Number.isNaN(dt)) return false;
  return Date.now() - dt <= days * 86400 * 1000;
}

export async function searchSatelliteScenes(params: {
  collection: 'sentinel-2-l2a' | 'sentinel-1-rtc' | 'landsat-c2-l2';
  bbox: [number, number, number, number];
  startDate?: string;
  endDate?: string;
  maxCloudPct?: number;
  limit?: number;
}): Promise<{ scenes: StacSceneItem[]; sourceUsed: string; warning?: string }> {
  const { collection, bbox, startDate, endDate, maxCloudPct = 100, limit = 10 } = params;
  // Clamp bbox politely so STAC searches stay focused on the region
  const safeBbox: [number, number, number, number] = [
    Math.max(87.0, bbox[0]),
    Math.max(25.5, bbox[1]),
    Math.min(90.5, bbox[2]),
    Math.min(28.5, bbox[3]),
  ];
  const body: Record<string, any> = {
    collections: [collection],
    bbox: safeBbox,
    limit,
  };
  if (startDate || endDate) {
    body.datetime = `${startDate || '2018-01-01'}T00:00:00Z/${endDate || new Date().toISOString().slice(0, 10)}T23:59:59Z`;
  }
  if (collection !== 'sentinel-1-rtc' && maxCloudPct < 100) {
    body.query = { 'eo:cloud_cover': { lte: maxCloudPct } };
  }

  try {
    const r = await fetch(`${PC_STAC_URL}/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(`Planetary Computer HTTP ${r.status}`);
    const data = await r.json();
    const scenes: StacSceneItem[] = (data.features || []).map((f: any) => {
      const p = f.properties || {};
      const dt = String(p.datetime || '');
      const dShort = dt.slice(0, 10);
      const cloud = typeof p['eo:cloud_cover'] === 'number' ? Number(p['eo:cloud_cover'].toFixed(1)) : null;
      return {
        id: f.id,
        collection,
        providerLabel:
          collection === 'sentinel-1-rtc'
            ? 'Copernicus Sentinel-1 RTC (Radar)'
            : collection === 'landsat-c2-l2'
            ? 'USGS/NASA Landsat C2 L2'
            : 'Copernicus Sentinel-2 L2A',
        acquisitionDate: dt,
        dateShort: dShort,
        cloudCoverPct: cloud,
        platform: p.platform || collection,
        freshness: collection === 'landsat-c2-l2' ? 'historical' : isRecentDate(dShort, 14) ? 'near-real-time' : 'historical',
        bbox: f.bbox || safeBbox,
        geometry: f.geometry,
        previewUrl: f.assets?.rendered_preview?.href,
        source: 'planetary-computer',
        attribution:
          collection === 'landsat-c2-l2'
            ? 'USGS / NASA Landsat Collection 2 via Microsoft Planetary Computer'
            : 'Contains modified Copernicus Sentinel data via Microsoft Planetary Computer',
        licence: collection === 'landsat-c2-l2' ? 'Public Domain (USGS)' : 'Copernicus Open Access / CC-BY',
      };
    });
    scenes.sort((a, b) => b.acquisitionDate.localeCompare(a.acquisitionDate));
    return { scenes, sourceUsed: 'Microsoft Planetary Computer STAC' };
  } catch (pcErr: any) {
    // Graceful fallback to AWS Earth Search STAC for Sentinel-2 metadata
    if (collection === 'sentinel-2-l2a') {
      try {
        const r = await fetch(`${EARTH_SEARCH_URL}/search`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            collections: ['sentinel-2-l2a'],
            bbox: safeBbox,
            limit,
            ...(body.datetime ? { datetime: body.datetime } : {}),
            ...(body.query ? { query: body.query } : {}),
            sortby: [{ field: 'properties.datetime', direction: 'desc' }],
          }),
        });
        if (!r.ok) throw new Error(`Earth Search HTTP ${r.status}`);
        const d = await r.json();
        const scenes: StacSceneItem[] = (d.features || []).map((f: any) => {
          const p = f.properties || {};
          const dt = String(p.datetime || '');
          const dShort = dt.slice(0, 10);
          return {
            id: f.id,
            collection: 'sentinel-2-l2a',
            providerLabel: 'Copernicus Sentinel-2 L2A (Earth Search)',
            acquisitionDate: dt,
            dateShort: dShort,
            cloudCoverPct: typeof p['eo:cloud_cover'] === 'number' ? Number(p['eo:cloud_cover'].toFixed(1)) : null,
            platform: p.platform || 'sentinel-2',
            freshness: isRecentDate(dShort, 14) ? 'near-real-time' : 'historical',
            bbox: f.bbox || safeBbox,
            geometry: f.geometry,
            previewUrl: f.assets?.thumbnail?.href,
            source: 'earth-search',
            attribution: 'Copernicus Sentinel-2 L2A via Element84 Earth Search (AWS Open Data)',
            licence: 'Copernicus Open Access',
          };
        });
        return {
          scenes,
          sourceUsed: 'Element84 Earth Search STAC (fallback)',
          warning: 'Primary Planetary Computer STAC was unavailable; showing Earth Search metadata.',
        };
      } catch {}
    }
    throw new Error(`Satellite catalog temporarily unavailable (${pcErr.message}). Use NASA GIBS or EOX Cloudless mosaic layers as fallback.`);
  }
}

export function exportSatelliteGeojson(layer: SatelliteLayerDef, bbox: [number, number, number, number]) {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  const geom: GeoJSON.Geometry = layer.footprint || {
    type: 'Polygon',
    coordinates: [
      [
        [minLng, minLat],
        [maxLng, minLat],
        [maxLng, maxLat],
        [minLng, maxLat],
        [minLng, minLat],
      ],
    ],
  };
  const fc: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          layer_id: layer.id,
          name: layer.name,
          provider: layer.provider,
          category: layer.category,
          freshness: layer.freshness,
          resolution: layer.resolution,
          acquisition_date: layer.acquisitionDate || 'N/A',
          cloud_cover_pct: layer.cloudCoverPct ?? null,
          scene_id: layer.sceneId || null,
          licence: layer.licence,
          attribution: layer.attribution,
          exported_at: new Date().toISOString(),
          platform: 'PAHMA — Pahadi Manchitra',
        },
        geometry: geom,
      },
    ],
  };
  const blob = new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pahma_satellite_${layer.id.replace(/[^a-z0-9_-]/gi, '_')}.geojson`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
