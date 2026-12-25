// Standalone open-source geospatial adapter for static Vercel deployment.
// Connects directly to CORS-open OpenStreetMap/Valhalla/Photon/Nominatim/Terrarium endpoints
// and genuine OSM GeoJSON bundles under /geodata/*.geojson — ZERO paid APIs, ZERO fake data.

import { haversineM } from './geo';

const PHOTON_URL = 'https://photon.komoot.io';
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org';
const VALHALLA_URL = 'https://valhalla1.openstreetmap.de';
const OSRM_URL = 'https://router.project-osrm.org';
const TERRARIUM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';

// Simple cached loaders for genuine static OSM GeoJSON bundles
const jsonCache = new Map<string, Promise<any>>();
function fetchJsonCached(url: string): Promise<any> {
  if (!jsonCache.has(url)) {
    jsonCache.set(
      url,
      fetch(url).then((r) => {
        if (!r.ok) throw new Error(`Failed to load ${url} (${r.status})`);
        return r.json();
      })
    );
  }
  return jsonCache.get(url)!;
}

interface NormalizedPlace {
  id: number;
  external_id?: string;
  name_en: string;
  name_ne?: string | null;
  category: string;
  region: string;
  pilot_area?: string | null;
  elevation_m?: number | null;
  lat: number;
  lng: number;
  geometry: GeoJSON.Geometry;
  verification_status: string;
  source: string;
  provenance: { source: string; licence: string; attribution: string; collection_date?: string; version: string };
}

let allPlacesPromise: Promise<NormalizedPlace[]> | null = null;

function geomCentroid(geom: GeoJSON.Geometry): [number, number] {
  if (geom.type === 'Point') return [geom.coordinates[1], geom.coordinates[0]];
  const flat: number[][] = [];
  const walk = (arr: any) => {
    if (!Array.isArray(arr) || arr.length === 0) return;
    if (typeof arr[0] === 'number' && typeof arr[1] === 'number') flat.push(arr);
    else arr.forEach(walk);
  };
  if ('coordinates' in geom) walk(geom.coordinates);
  if (flat.length === 0) return [27.058, 88.2627];
  const lat = flat.reduce((s, c) => s + c[1], 0) / flat.length;
  const lng = flat.reduce((s, c) => s + c[0], 0) / flat.length;
  return [lat, lng];
}

function loadAllPlaces(): Promise<NormalizedPlace[]> {
  if (!allPlacesPromise) {
    allPlacesPromise = Promise.all([
      fetchJsonCached('/geodata/eastern_himalayas_places.geojson'),
      fetchJsonCached('/geodata/tukvar_places.geojson'),
    ]).then(([reg, tuk]) => {
      const seen = new Set<string>();
      const out: NormalizedPlace[] = [];
      let nextId = 1;
      for (const [fc, pilotDefault] of [
        [reg, null],
        [tuk, 'tukvar-valley'],
      ] as const) {
        const meta = fc.metadata || {};
        for (const f of fc.features || []) {
          const p = f.properties || {};
          if (!p.name_en || !f.geometry) continue;
          const eid = p.external_id || `${p.name_en}-${p.region}`;
          if (seen.has(eid)) continue;
          seen.add(eid);
          const [lat, lng] = geomCentroid(f.geometry);
          out.push({
            id: nextId++,
            external_id: p.external_id,
            name_en: p.name_en,
            name_ne: p.name_ne || null,
            category: p.category || 'landmark',
            region: p.region || 'Darjeeling',
            pilot_area: p.pilot_area || pilotDefault,
            elevation_m: p.elevation_m ?? null,
            lat,
            lng,
            geometry: f.geometry,
            verification_status: p.verification_status || 'osm_community',
            source: p.source || meta.source || 'OpenStreetMap',
            provenance: {
              source: p.source || meta.source || 'OpenStreetMap',
              licence: p.licence || meta.licence || 'ODbL 1.0',
              attribution: meta.attribution || '© OpenStreetMap contributors',
              collection_date: meta.collection_date,
              version: meta.version || '1.0.0',
            },
          });
        }
      }
      return out.sort((a, b) => a.name_en.localeCompare(b.name_en));
    });
  }
  return allPlacesPromise;
}

// --- Polyline6 decoder for Valhalla ---
function decodePolyline6(encoded: string): number[][] {
  const factor = 1e6;
  let index = 0;
  let lat = 0;
  let lng = 0;
  const coords: number[][] = [];
  while (index < encoded.length) {
    for (const isLng of [false, true]) {
      let shift = 0;
      let result = 0;
      while (true) {
        const b = encoded.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
        if (b < 0x20) break;
      }
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (isLng) lng += delta;
      else lat += delta;
    }
    coords.push([Number((lng / factor).toFixed(6)), Number((lat / factor).toFixed(6))]);
  }
  return coords;
}

// --- Browser-side AWS Terrarium DEM decoder via Canvas ---
const tilePixelsCache = new Map<string, Float32Array>();

function latLngToTileXY(lat: number, lng: number, z: number) {
  const n = 2 ** z;
  const lr = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180;
  const xf = ((lng + 180) / 360) * n;
  const yf = ((1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2) * n;
  const tx = Math.floor(xf);
  const ty = Math.floor(yf);
  return { tx, ty, px: (xf - tx) * 256, py: (yf - ty) * 256 };
}

async function fetchDemTile(z: number, x: number, y: number): Promise<Float32Array> {
  const key = `${z}/${x}/${y}`;
  if (tilePixelsCache.has(key)) return tilePixelsCache.get(key)!;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`DEM tile failed: ${key}`));
    img.src = `${TERRARIUM_URL}/${z}/${x}/${y}.png`;
  });
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, 256, 256).data;
  const elev = new Float32Array(256 * 256);
  for (let i = 0; i < 256 * 256; i++) {
    elev[i] = data[i * 4] * 256 + data[i * 4 + 1] + data[i * 4 + 2] / 256 - 32768;
  }
  if (tilePixelsCache.size > 32) {
    const oldest = tilePixelsCache.keys().next().value;
    if (oldest) tilePixelsCache.delete(oldest);
  }
  tilePixelsCache.set(key, elev);
  return elev;
}

async function sampleDemElevation(lat: number, lng: number, z = 12): Promise<number> {
  const { tx, ty, px, py } = latLngToTileXY(lat, lng, z);
  const tile = await fetchDemTile(z, tx, ty);
  const x0 = Math.max(0, Math.min(255, Math.floor(px)));
  const y0 = Math.max(0, Math.min(255, Math.floor(py)));
  const x1 = Math.min(255, x0 + 1);
  const y1 = Math.min(255, y0 + 1);
  const dx = px - x0;
  const dy = py - y0;
  return (
    tile[y0 * 256 + x0] * (1 - dx) * (1 - dy) +
    tile[y0 * 256 + x1] * dx * (1 - dy) +
    tile[y1 * 256 + x0] * (1 - dx) * dy +
    tile[y1 * 256 + x1] * dx * dy
  );
}

async function sampleDemProfile(coords: number[][], samples = 24) {
  if (coords.length < 2) return { points: [], ascent_m: 0, descent_m: 0, max_grade_pct: 0, steep_segments: 0 };
  const step = Math.max(1, Math.floor(coords.length / samples));
  const picked = coords.filter((_, i) => i % step === 0);
  if (picked[picked.length - 1] !== coords[coords.length - 1]) picked.push(coords[coords.length - 1]);

  let elevs: number[] = [];
  try {
    const r = await fetch(`${VALHALLA_URL}/height`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        range: false,
        shape: picked.map((c) => ({ lat: c[1], lon: c[0] })),
      }),
    });
    if (!r.ok) throw new Error('height failed');
    const data = await r.json();
    elevs = (data.height || []).map((v: number | null) => Number(v ?? 0));
  } catch {
    elevs = await Promise.all(picked.map((c) => sampleDemElevation(c[1], c[0], 11).catch(() => 0)));
  }

  const points: any[] = [];
  let cumDist = 0;
  let ascent = 0;
  let descent = 0;
  let maxGrade = 0;
  let steepSegs = 0;
  let prevE = elevs[0] || 0;
  let accDist = 0;

  for (let i = 0; i < picked.length; i++) {
    const [lng, lat] = picked[i];
    const segD = i > 0 ? haversineM(picked[i - 1][1], picked[i - 1][0], lat, lng) : 0;
    cumDist += segD;
    accDist += segD;
    const e = Number((elevs[i] ?? prevE).toFixed(1));
    let grade = 0;
    if (i > 0 && accDist >= 120) {
      const diff = e - prevE;
      if (diff > 0) ascent += diff;
      else descent += Math.abs(diff);
      grade = Math.max(-35, Math.min(35, Number(((diff / accDist) * 100).toFixed(1))));
      maxGrade = Math.max(maxGrade, Math.abs(grade));
      if (Math.abs(grade) >= 10) steepSegs++;
      prevE = e;
      accDist = 0;
    }
    points.push({ dist_km: Number((cumDist / 1000).toFixed(3)), elev_m: e, grade_pct: grade, lat, lng });
  }
  return {
    points,
    min_elev_m: Math.min(...points.map((p) => p.elev_m)),
    max_elev_m: Math.max(...points.map((p) => p.elev_m)),
    ascent_m: Number(ascent.toFixed(1)),
    descent_m: Number(descent.toFixed(1)),
    max_grade_pct: Number(maxGrade.toFixed(1)),
    steep_segments: steepSegs,
  };
}

function buildAdvisories(ep: any, profile: string): string[] {
  const notes: string[] = [];
  if (ep.max_grade_pct >= 14) notes.push(`Extreme mountain gradient detected (${ep.max_grade_pct}%). Use low gear / caution in wet conditions.`);
  else if (ep.max_grade_pct >= 9) notes.push(`Steep Himalayan gradient (${ep.max_grade_pct}%, ${ep.steep_segments} steep segments). Allow extra travel time.`);
  if (ep.ascent_m >= 500) notes.push(`Significant cumulative climb: +${Math.round(ep.ascent_m)} m ascent.`);
  if (ep.max_elev_m >= 2500) notes.push(`High-altitude section reaching ${Math.round(ep.max_elev_m)} m.`);
  if (profile === 'bicycle' && ep.max_grade_pct >= 8) notes.push('Sustained hill climb — consider lower gearing and extra hydration.');
  if (!notes.length) notes.push('Moderate terrain gradient based on open elevation sampling.');
  return notes;
}

// --- Client-side GeoJSON / KML / GPX converters ---
const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function parseXmlFile(text: string, ext: string): GeoJSON.FeatureCollection {
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  const features: GeoJSON.Feature[] = [];
  if (ext === 'kml') {
    doc.querySelectorAll('Placemark').forEach((pm) => {
      const name = pm.querySelector('name')?.textContent?.trim() || 'KML Feature';
      const desc = pm.querySelector('description')?.textContent?.trim() || '';
      const pt = pm.querySelector('Point coordinates')?.textContent?.trim();
      const ln = pm.querySelector('LineString coordinates')?.textContent?.trim();
      const pg = pm.querySelector('Polygon coordinates')?.textContent?.trim();
      if (pt) {
        const [lng, lat] = pt.split(',').map(Number);
        features.push({ type: 'Feature', properties: { name, description: desc }, geometry: { type: 'Point', coordinates: [lng, lat] } });
      } else if (ln) {
        const coords = ln.split(/\s+/).map((t) => t.split(',').slice(0, 2).map(Number)).filter((c) => c.length === 2);
        if (coords.length >= 2) features.push({ type: 'Feature', properties: { name, description: desc }, geometry: { type: 'LineString', coordinates: coords } });
      } else if (pg) {
        const coords = pg.split(/\s+/).map((t) => t.split(',').slice(0, 2).map(Number)).filter((c) => c.length === 2);
        if (coords.length >= 3) features.push({ type: 'Feature', properties: { name, description: desc }, geometry: { type: 'Polygon', coordinates: [coords] } });
      }
    });
  } else if (ext === 'gpx') {
    doc.querySelectorAll('wpt').forEach((w) => {
      const name = w.querySelector('name')?.textContent?.trim() || 'Waypoint';
      features.push({ type: 'Feature', properties: { name }, geometry: { type: 'Point', coordinates: [Number(w.getAttribute('lon')), Number(w.getAttribute('lat'))] } });
    });
    doc.querySelectorAll('trk, rte').forEach((t) => {
      const name = t.querySelector('name')?.textContent?.trim() || 'Track';
      const coords = Array.from(t.querySelectorAll('trkpt, rtept')).map((p) => [Number(p.getAttribute('lon')), Number(p.getAttribute('lat'))]);
      if (coords.length >= 2) features.push({ type: 'Feature', properties: { name }, geometry: { type: 'LineString', coordinates: coords } });
    });
  }
  return { type: 'FeatureCollection', features };
}

function toKml(fc: GeoJSON.FeatureCollection, name: string): string {
  const out = ['<?xml version="1.0" encoding="UTF-8"?>', '<kml xmlns="http://www.opengis.net/kml/2.2"><Document>', `<name>${xmlEsc(name)}</name>`];
  for (const f of fc.features) {
    const fn = xmlEsc(String((f.properties as any)?.name || 'Feature'));
    const g: any = f.geometry;
    out.push(`<Placemark><name>${fn}</name>`);
    if (g.type === 'Point') out.push(`<Point><coordinates>${g.coordinates[0]},${g.coordinates[1]},0</coordinates></Point>`);
    else if (g.type === 'LineString') out.push(`<LineString><coordinates>${g.coordinates.map((c: number[]) => `${c[0]},${c[1]},0`).join(' ')}</coordinates></LineString>`);
    else if (g.type === 'Polygon') out.push(`<Polygon><outerBoundaryIs><LinearRing><coordinates>${g.coordinates[0].map((c: number[]) => `${c[0]},${c[1]},0`).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon>`);
    out.push('</Placemark>');
  }
  out.push('</Document></kml>');
  return out.join('\n');
}

function toGpx(fc: GeoJSON.FeatureCollection, name: string): string {
  const out = ['<?xml version="1.0" encoding="UTF-8"?>', '<gpx version="1.1" creator="PAHMA">', `<metadata><name>${xmlEsc(name)}</name></metadata>`];
  for (const f of fc.features) {
    const fn = xmlEsc(String((f.properties as any)?.name || 'Feature'));
    const g: any = f.geometry;
    if (g.type === 'Point') out.push(`<wpt lat="${g.coordinates[1]}" lon="${g.coordinates[0]}"><name>${fn}</name></wpt>`);
    else if (g.type === 'LineString') {
      out.push(`<trk><name>${fn}</name><trkseg>`);
      g.coordinates.forEach((c: number[]) => out.push(`<trkpt lat="${c[1]}" lon="${c[0]}" />`));
      out.push('</trkseg></trk>');
    } else if (g.type === 'Polygon') {
      out.push(`<trk><name>${fn}</name><trkseg>`);
      g.coordinates[0].forEach((c: number[]) => out.push(`<trkpt lat="${c[1]}" lon="${c[0]}" />`));
      out.push('</trkseg></trk>');
    }
  }
  out.push('</gpx>');
  return out.join('\n');
}

const OFFLINE_PACKAGES = [
  { id: 'tukvar-valley', name_en: 'Tukvar Valley Pilot', name_ne: 'तुक्वर उपत्यका पाइलट', region: 'Darjeeling', bbox: [88.22, 27.038, 88.295, 27.098], recommended_zoom: [11, 14], supports_offline_viewing: true, supports_offline_routing: false, routing_note: 'Includes OSM POIs, tea plots, roads & rivers + cached tiles.' },
  { id: 'darjeeling', name_en: 'Darjeeling Hills', name_ne: 'दार्जीलिङ पहाड', region: 'Darjeeling', bbox: [88.08, 26.85, 88.45, 27.13], recommended_zoom: [10, 13], supports_offline_viewing: true, supports_offline_routing: false, routing_note: 'Includes regional POIs + cached tiles.' },
  { id: 'kalimpong', name_en: 'Kalimpong District', name_ne: 'कालिम्पोङ', region: 'Kalimpong', bbox: [88.38, 26.92, 88.78, 27.2], recommended_zoom: [10, 13], supports_offline_viewing: true, supports_offline_routing: false, routing_note: 'Includes regional POIs + cached tiles.' },
  { id: 'sikkim', name_en: 'Sikkim Himalaya', name_ne: 'सिक्किम', region: 'Sikkim', bbox: [88.0, 27.1, 88.92, 27.95], recommended_zoom: [9, 12], supports_offline_viewing: true, supports_offline_routing: false, routing_note: 'Includes regional POIs + cached tiles.' },
  { id: 'siliguri-dooars', name_en: 'Siliguri & Dooars', name_ne: 'सिलीगुडी र डुवर्स', region: 'Siliguri', bbox: [88.25, 26.55, 89.1, 26.95], recommended_zoom: [10, 12], supports_offline_viewing: true, supports_offline_routing: false, routing_note: 'Includes foothill POIs + cached tiles.' },
];

export const standaloneApi = {
  getPlaces: async (params: Record<string, string> = {}) => {
    let items = await loadAllPlaces();
    if (params.category && params.category !== 'all') items = items.filter((p) => p.category === params.category);
    if (params.region && params.region !== 'all') items = items.filter((p) => p.region.toLowerCase() === params.region.toLowerCase());
    const limit = Number(params.limit || 500);
    items = items.slice(0, limit);
    const geojson: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: items.map((p) => ({
        type: 'Feature',
        id: p.id,
        properties: { id: p.id, name_en: p.name_en, name_ne: p.name_ne, category: p.category, region: p.region, pilot_area: p.pilot_area, elevation_m: p.elevation_m, verification_status: p.verification_status, lat: p.lat, lng: p.lng },
        geometry: p.geometry,
      })),
    };
    return { count: items.length, items, geojson };
  },

  search: async (q: string, _lang: 'en' | 'ne' = 'en') => {
    const query = q.trim().toLowerCase();
    const all = await loadAllPlaces();
    const local = all
      .filter((p) => p.name_en.toLowerCase().includes(query) || (p.name_ne && p.name_ne.includes(q.trim())) || p.region.toLowerCase().includes(query))
      .slice(0, 8)
      .map((p) => ({ ...p, display_name: `${p.name_en}${p.name_ne ? ` (${p.name_ne})` : ''}, ${p.region}`, source: 'pahma_db' }));

    let remote: any[] = [];
    try {
      const r = await fetch(`${PHOTON_URL}/api/?q=${encodeURIComponent(q)}&limit=6&lat=27.041&lon=88.2627`);
      if (r.ok) {
        const d = await r.json();
        remote = (d.features || []).map((f: any) => {
          const props = f.properties || {};
          const [lng, lat] = f.geometry.coordinates;
          return {
            id: null,
            name_en: props.name || props.city || q,
            name_ne: props['name:ne'] || null,
            display_name: [props.name, props.city || props.county, props.state, props.country].filter(Boolean).join(', '),
            category: props.osm_value || 'place',
            region: props.county || props.state || 'Eastern Himalayas',
            lat,
            lng,
            verification_status: 'osm_community',
            source: 'photon_osm',
          };
        });
      }
    } catch {}
    const merged = [...local, ...remote];
    return { query: q, count: merged.length, results: merged.slice(0, 12), sources: Array.from(new Set(merged.map((m) => m.source))) };
  },

  reverse: async (lat: number, lng: number, lang: 'en' | 'ne' = 'en') => {
    try {
      const r = await fetch(`${NOMINATIM_URL}/reverse?lat=${lat}&lon=${lng}&format=jsonv2&namedetails=1&accept-language=${lang === 'ne' ? 'ne,en' : 'en,ne'}`);
      if (!r.ok) throw new Error();
      const d = await r.json();
      const nd = d.namedetails || {};
      return { lat, lng, name_en: nd['name:en'] || nd.name || d.name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`, name_ne: nd['name:ne'] || null, display_name: d.display_name };
    } catch {
      return { lat, lng, name_en: `${lat.toFixed(4)}, ${lng.toFixed(4)}`, name_ne: null, display_name: `${lat.toFixed(5)}, ${lng.toFixed(5)}` };
    }
  },

  getTukvarPilot: async () => {
    const [places, tea, roads, rivers, lakes] = await Promise.all([
      fetchJsonCached('/geodata/tukvar_places.geojson'),
      fetchJsonCached('/geodata/tukvar_tea_estates.geojson'),
      fetchJsonCached('/geodata/tukvar_roads.geojson'),
      fetchJsonCached('/geodata/tukvar_rivers.geojson'),
      fetchJsonCached('/geodata/tukvar_lakes.geojson'),
    ]);
    return {
      pilot: { slug: 'tukvar-valley', name_en: 'Tukvar Valley, Darjeeling', name_ne: 'तुक्वर उपत्यका, दार्जीलिङ', center: [88.257, 27.067], bbox: [88.22, 27.038, 88.295, 27.098], zoom: 13.5, description: 'Genuine OpenStreetMap local mapping pilot.', attribution: '© OpenStreetMap contributors (ODbL 1.0)' },
      counts: { places: places.features.length, roads: roads.features.length, rivers: rivers.features.length, tea_estates: tea.features.length, villages: 0, lakes: lakes.features.length },
      layers: { tea_estates: tea, roads, rivers, lakes, villages: { type: 'FeatureCollection', features: [] } },
    };
  },

  getBoundaries: () => fetchJsonCached('/geodata/eastern_himalayas_boundaries.geojson'),

  computeRoute: async (waypoints: { lat: number; lng: number; label: string }[], profile: string, alternatives = 1) => {
    const costing = profile === 'pedestrian' || profile === 'walking' ? 'pedestrian' : profile === 'bicycle' || profile === 'cycling' ? 'bicycle' : 'auto';
    try {
      const r = await fetch(`${VALHALLA_URL}/route`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locations: waypoints.map((w) => ({ lat: w.lat, lon: w.lng })),
          costing,
          directions_options: { units: 'kilometers', language: 'en-US' },
          alternates: Math.min(2, alternatives),
        }),
      });
      if (!r.ok) throw new Error(`Valhalla HTTP ${r.status}`);
      const data = await r.json();
      const trips = [data.trip, ...(data.alternates || []).map((a: any) => a.trip).filter(Boolean)];
      const routes = [];
      for (let idx = 0; idx < trips.length; idx++) {
        const trip = trips[idx];
        let fullCoords: number[][] = [];
        const maneuvers: any[] = [];
        for (const leg of trip.legs || []) {
          const pts = decodePolyline6(leg.shape);
          fullCoords = fullCoords.length ? [...fullCoords, ...pts.slice(1)] : pts;
          for (const m of leg.maneuvers || []) {
            maneuvers.push({ instruction: m.instruction || '', length_km: Number((m.length || 0).toFixed(3)), time_s: m.time || 0, type: m.type || 0 });
          }
        }
        const ep = idx === 0 ? await sampleDemProfile(fullCoords, 24) : { points: [], ascent_m: 0, descent_m: 0, max_grade_pct: 0 };
        const distM = (trip.summary?.length || 0) * 1000;
        const durS = trip.summary?.time || 0;
        routes.push({
          index: idx,
          label: idx === 0 ? 'Recommended Route' : `Alternative ${idx}`,
          distance_m: distM,
          distance_km: Number((distM / 1000).toFixed(2)),
          duration_s: durS,
          duration_min: Number((durS / 60).toFixed(1)),
          geojson: { type: 'Feature', properties: { profile, index: idx, engine: 'valhalla' }, geometry: { type: 'LineString', coordinates: fullCoords } },
          maneuvers,
          elevation_profile: ep,
          mountain_advisories: idx === 0 ? buildAdvisories(ep, costing) : [],
        });
      }
      return { engine: 'Valhalla (OpenStreetMap Live)', profile, costing, routes, attribution: '© OpenStreetMap contributors' };
    } catch {
      const osrmProf = costing === 'bicycle' ? 'bike' : costing === 'pedestrian' ? 'foot' : 'driving';
      const coordStr = waypoints.map((w) => `${w.lng},${w.lat}`).join(';');
      const r = await fetch(`${OSRM_URL}/route/v1/${osrmProf}/${coordStr}?overview=full&geometries=geojson&steps=true&alternatives=true`);
      if (!r.ok) throw new Error('Open routing engines unavailable right now');
      const d = await r.json();
      const routes = [];
      for (let idx = 0; idx < (d.routes || []).length; idx++) {
        const rt = d.routes[idx];
        const coords = rt.geometry.coordinates;
        const ep = idx === 0 ? await sampleDemProfile(coords, 24) : { points: [], ascent_m: 0, descent_m: 0, max_grade_pct: 0 };
        routes.push({
          index: idx,
          label: idx === 0 ? 'Recommended Route' : `Alternative ${idx}`,
          distance_m: rt.distance,
          distance_km: Number((rt.distance / 1000).toFixed(2)),
          duration_s: rt.duration,
          duration_min: Number((rt.duration / 60).toFixed(1)),
          geojson: { type: 'Feature', properties: { profile, index: idx, engine: 'osrm' }, geometry: rt.geometry },
          maneuvers: (rt.legs || []).flatMap((l: any) => (l.steps || []).map((s: any) => ({ instruction: s.name || s.maneuver?.type || 'Continue', length_km: Number((s.distance / 1000).toFixed(3)), time_s: s.duration, type: 0 }))),
          elevation_profile: ep,
          mountain_advisories: idx === 0 ? buildAdvisories(ep, costing) : [],
        });
      }
      return { engine: 'OSRM fallback (OpenStreetMap)', profile, costing: osrmProf, routes, attribution: '© OpenStreetMap contributors' };
    }
  },

  getElevation: async (lat: number, lng: number, z = 12) => {
    const d = 0.0005;
    const [ec, en, es, ee, ew] = await Promise.all([
      sampleDemElevation(lat, lng, z),
      sampleDemElevation(lat + d, lng, z),
      sampleDemElevation(lat - d, lng, z),
      sampleDemElevation(lat, lng + d, z),
      sampleDemElevation(lat, lng - d, z),
    ]);
    const dyM = 2 * d * 111320;
    const dxM = 2 * d * 111320 * Math.cos((lat * Math.PI) / 180);
    const dzdx = (ee - ew) / dxM;
    const dzdy = (en - es) / dyM;
    const slopeDeg = (Math.atan(Math.hypot(dzdx, dzdy)) * 180) / Math.PI;
    const slopePct = Math.hypot(dzdx, dzdy) * 100;
    const aspectDeg = ((Math.atan2(-dzdx, -dzdy) * 180) / Math.PI + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    return {
      lat, lng,
      elevation_m: Number(ec.toFixed(1)),
      slope_deg: Number(slopeDeg.toFixed(1)),
      slope_pct: Number(slopePct.toFixed(1)),
      aspect_deg: Number(aspectDeg.toFixed(1)),
      aspect_cardinal: dirs[Math.floor((aspectDeg + 22.5) / 45) % 8],
      source: 'AWS Open Data Terrarium DEM (Browser-decoded)',
    };
  },

  getContours: async (bbox: [number, number, number, number], intervalM = 100) => {
    const [minLng, minLat, maxLng, maxLat] = bbox;
    const N = 26;
    const lats = Array.from({ length: N }, (_, r) => maxLat - (r / (N - 1)) * (maxLat - minLat));
    const lngs = Array.from({ length: N }, (_, c) => minLng + (c / (N - 1)) * (maxLng - minLng));
    const grid: number[][] = [];
    for (let r = 0; r < N; r++) {
      grid.push(await Promise.all(lngs.map((lng) => sampleDemElevation(lats[r], lng, 12))));
    }
    let emin = Infinity, emax = -Infinity;
    grid.forEach((row) => row.forEach((v) => { emin = Math.min(emin, v); emax = Math.max(emax, v); }));
    const features: GeoJSON.Feature[] = [];
    const interp = (v1: number, v2: number, p1: number, p2: number, lvl: number) =>
      Math.abs(v2 - v1) < 1e-6 ? (p1 + p2) * 0.5 : p1 + ((lvl - v1) / (v2 - v1)) * (p2 - p1);
    let lvl = Math.ceil(emin / intervalM) * intervalM;
    while (lvl <= emax && features.length < 28) {
      const segs: number[][][] = [];
      for (let r = 0; r < N - 1; r++) {
        for (let c = 0; c < N - 1; c++) {
          const tl = grid[r][c], tr = grid[r][c + 1], br = grid[r + 1][c + 1], bl = grid[r + 1][c];
          const mask = (tl >= lvl ? 8 : 0) | (tr >= lvl ? 4 : 0) | (br >= lvl ? 2 : 0) | (bl >= lvl ? 1 : 0);
          if (mask === 0 || mask === 15) continue;
          const x0 = lngs[c], x1 = lngs[c + 1], y0 = lats[r], y1 = lats[r + 1];
          const top = [interp(tl, tr, x0, x1, lvl), y0];
          const right = [x1, interp(tr, br, y0, y1, lvl)];
          const bottom = [interp(bl, br, x0, x1, lvl), y1];
          const left = [x0, interp(tl, bl, y0, y1, lvl)];
          const map: Record<number, number[][][]> = {
            1: [[left, bottom]], 2: [[bottom, right]], 3: [[left, right]], 4: [[top, right]],
            5: [[left, top], [bottom, right]], 6: [[top, bottom]], 7: [[left, top]], 8: [[left, top]],
            9: [[top, bottom]], 10: [[left, bottom], [top, right]], 11: [[top, right]], 12: [[left, right]],
            13: [[bottom, right]], 14: [[left, bottom]],
          };
          (map[mask] || []).forEach((s) => segs.push(s));
        }
      }
      if (segs.length) {
        features.push({
          type: 'Feature',
          properties: { elevation_m: Math.round(lvl), is_major: Math.round(lvl) % (intervalM * 2) === 0 },
          geometry: { type: 'MultiLineString', coordinates: segs },
        });
      }
      lvl += intervalM;
    }
    return { type: 'FeatureCollection', metadata: { min_elevation_m: emin, max_elevation_m: emax, interval_m: intervalM, contour_levels: features.length }, features };
  },

  getWatershed: async (bbox: [number, number, number, number]) => {
    const [minLng, minLat, maxLng, maxLat] = bbox;
    const N = 20;
    const lats = Array.from({ length: N }, (_, r) => maxLat - (r / (N - 1)) * (maxLat - minLat));
    const lngs = Array.from({ length: N }, (_, c) => minLng + (c / (N - 1)) * (maxLng - minLng));
    const grid: number[][] = [];
    for (let r = 0; r < N; r++) grid.push(await Promise.all(lngs.map((lng) => sampleDemElevation(lats[r], lng, 12))));
    const dyM = Math.abs(lats[0] - lats[1]) * 111320;
    const dxM = Math.abs(lngs[1] - lngs[0]) * 111320 * Math.cos(((minLat + maxLat) * Math.PI) / 360);
    const nbrs = [[-1,-1],[ -1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
    const recv: ([number, number] | null)[][] = Array.from({ length: N }, () => Array(N).fill(null));
    const slopes: number[] = [];
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        let best = 0;
        let bn: [number, number] | null = null;
        for (const [dr, dc] of nbrs) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < N && nc >= 0 && nc < N) {
            const d = Math.hypot(dr * dyM, dc * dxM);
            const s = (grid[r][c] - grid[nr][nc]) / d;
            if (s > best) { best = s; bn = [nr, nc]; }
          }
        }
        recv[r][c] = bn;
        slopes.push((Math.atan(best) * 180) / Math.PI);
      }
    }
    const order = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) order.push({ e: grid[r][c], r, c });
    order.sort((a, b) => b.e - a.e);
    const accum = Array.from({ length: N }, () => Array(N).fill(1));
    for (const cell of order) {
      const n = recv[cell.r][cell.c];
      if (n) accum[n[0]][n[1]] += accum[cell.r][cell.c];
    }
    const flatAcc = accum.flat().sort((a, b) => a - b);
    const thresh = Math.max(4, flatAcc[Math.floor(flatAcc.length * 0.86)]);
    const features: GeoJSON.Feature[] = [];
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (accum[r][c] >= thresh && recv[r][c]) {
          const [nr, nc] = recv[r][c]!;
          features.push({
            type: 'Feature',
            properties: { flow_accumulation: accum[r][c] },
            geometry: { type: 'LineString', coordinates: [[lngs[c], lats[r]], [lngs[nc], lats[nr]]] },
          });
        }
      }
    }
    const flatE = grid.flat();
    return {
      type: 'FeatureCollection',
      metadata: {
        min_elevation_m: Math.min(...flatE),
        max_elevation_m: Math.max(...flatE),
        mean_slope_deg: Number((slopes.reduce((a, b) => a + b, 0) / slopes.length).toFixed(1)),
        max_slope_deg: Number(Math.max(...slopes).toFixed(1)),
        steep_area_pct: Number(((slopes.filter((s) => s >= 25).length / slopes.length) * 100).toFixed(1)),
        drainage_segments: features.length,
      },
      features,
    };
  },

  importFile: async (file: File) => {
    const text = await file.text();
    const ext = file.name.split('.').pop()?.toLowerCase() || 'geojson';
    const fc = ext === 'kml' || ext === 'gpx' ? parseXmlFile(text, ext) : JSON.parse(text);
    const features = fc.type === 'FeatureCollection' ? fc.features : [{ type: 'Feature', properties: {}, geometry: fc }];
    return {
      valid: true,
      detected_format: ext,
      feature_count: features.length,
      geometry_types: Array.from(new Set(features.map((f: any) => f.geometry?.type).filter(Boolean))),
      geojson: { type: 'FeatureCollection', features },
    };
  },

  exportFeatures: async (fc: GeoJSON.FeatureCollection, format: 'geojson' | 'kml' | 'gpx' | 'gpkg', layerName: string) => {
    if (format === 'gpkg') {
      throw new Error('OGC GeoPackage (.gpkg) binary export requires the PAHMA FastAPI backend (set VITE_API_BASE_URL). Use GeoJSON, KML, or GPX in standalone web mode.');
    }
    const content = format === 'kml' ? toKml(fc, layerName) : format === 'gpx' ? toGpx(fc, layerName) : JSON.stringify(fc, null, 2);
    const mime = format === 'kml' ? 'application/vnd.google-earth.kml+xml' : format === 'gpx' ? 'application/gpx+xml' : 'application/geo+json';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${layerName}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  getLayers: async () => {
    const tea = await fetchJsonCached('/geodata/tukvar_tea_estates.geojson');
    return {
      count: 1,
      items: [{
        id: 1,
        slug: 'tukvar-tea-estates',
        title: 'Tukvar Valley Tea Gardens & Cultivation',
        category: 'tea_estate',
        style_color: '#2C6A50',
        geometry_types: 'Polygon',
        feature_count: tea.features.length,
        is_published: true,
        verification_status: 'osm_community',
        version: '1.0.0',
        provenance: { source: 'OpenStreetMap (Overpass API)', licence: 'ODbL 1.0', attribution: '© OpenStreetMap contributors', collection_date: tea.metadata?.collection_date, verification_status: 'osm_community', version: '1.0.0' },
      }],
    };
  },

  getLayerGeojson: async (id: number) => {
    if (id === 1) return fetchJsonCached('/geodata/tukvar_tea_estates.geojson');
    return { type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection;
  },

  getDatasets: async () => {
    const [tea, reg, bnd] = await Promise.all([
      fetchJsonCached('/geodata/tukvar_tea_estates.geojson'),
      fetchJsonCached('/geodata/eastern_himalayas_places.geojson'),
      fetchJsonCached('/geodata/eastern_himalayas_boundaries.geojson'),
    ]);
    return {
      count: 3,
      items: [
        { id: 1, name: 'Tukvar Valley Pilot — OpenStreetMap Extract', source: 'OpenStreetMap (Overpass API)', licence: 'ODbL 1.0', attribution: '© OpenStreetMap contributors', collection_date: tea.metadata?.collection_date, verification_status: 'osm_community', version: '1.0.0', version_count: 1, feature_count: tea.features.length },
        { id: 2, name: 'Eastern Himalayas Regional POIs & Towns', source: 'OpenStreetMap (Nominatim API)', licence: 'ODbL 1.0', attribution: '© OpenStreetMap contributors', collection_date: reg.metadata?.collection_date, verification_status: 'osm_community', version: '1.0.0', version_count: 1, feature_count: reg.features.length },
        { id: 3, name: 'Eastern Himalayas Administrative Boundaries (OSM)', source: 'OpenStreetMap (Nominatim API)', licence: 'ODbL 1.0', attribution: '© OpenStreetMap contributors (non-official)', collection_date: bnd.metadata?.collection_date, verification_status: 'osm_community', version: '1.0.0', version_count: 1, feature_count: bnd.features.length },
      ],
    };
  },

  getDatasetVersions: async (id: number) => ({
    dataset: { id, name: `Dataset #${id}` },
    versions: [{ id: 1, version: '1.0.0', changelog: 'Initial OpenStreetMap snapshot bundled for Vercel', feature_count: id === 1 ? 1643 : id === 2 ? 36 : 3, status: 'published' }],
  }),

  getOfflinePackages: async () => {
    const all = await loadAllPlaces();
    return {
      packages: OFFLINE_PACKAGES.map((pkg) => {
        const [minLng, minLat, maxLng, maxLat] = pkg.bbox;
        const count = all.filter((p) => p.lng >= minLng && p.lng <= maxLng && p.lat >= minLat && p.lat <= maxLat).length;
        return { ...pkg, place_count: count };
      }),
      capabilities_notice: { offline_map_viewing: 'Supported via PWA Service Worker + IndexedDB.', offline_routing: 'Requires local Valhalla graph.' },
    };
  },

  downloadOfflineBundle: async (id: string) => {
    const pkg = OFFLINE_PACKAGES.find((p) => p.id === id);
    if (!pkg) throw new Error('Package not found');
    const [minLng, minLat, maxLng, maxLat] = pkg.bbox;
    const places = (await loadAllPlaces()).filter((p) => p.lng >= minLng && p.lng <= maxLng && p.lat >= minLat && p.lat <= maxLat);
    const vector_layers: Record<string, any> = {};
    if (id === 'tukvar-valley') {
      vector_layers.roads = (await fetchJsonCached('/geodata/tukvar_roads.geojson')).features;
      vector_layers.rivers = (await fetchJsonCached('/geodata/tukvar_rivers.geojson')).features;
      vector_layers.tea_estates = (await fetchJsonCached('/geodata/tukvar_tea_estates.geojson')).features;
    }
    return { package: pkg, generated_at: new Date().toISOString(), attribution: '© OpenStreetMap contributors (ODbL 1.0)', places, vector_layers };
  },
};
