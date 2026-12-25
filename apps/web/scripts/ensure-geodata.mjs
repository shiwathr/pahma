// Ensures genuine OpenStreetMap GeoJSON files exist in public/geodata/ during Vercel cloud builds.
// Respects existing local files and falls back gracefully if Overpass mirrors are rate-limited.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, '../public/geodata');
fs.mkdirSync(outDir, { recursive: true });

const REQUIRED = [
  'tukvar_places.geojson',
  'tukvar_roads.geojson',
  'tukvar_rivers.geojson',
  'tukvar_tea_estates.geojson',
  'tukvar_lakes.geojson',
];

const missing = REQUIRED.filter((f) => !fs.existsSync(path.join(outDir, f)));
if (missing.length === 0) {
  console.log('[ensure-geodata] All Tukvar Valley GeoJSON files present.');
  process.exit(0);
}

console.log('[ensure-geodata] Fetching missing Tukvar Valley OSM files from Overpass:', missing);

const BBOX = '27.038,88.220,27.098,88.295';
const QL = `
[out:json][timeout:45];
(
  node["place"](${BBOX});
  way["landuse"~"farmland|orchard"](${BBOX});
  nwr["amenity"~"school|college|hospital|clinic|pharmacy|place_of_worship|marketplace|post_office|bus_station"](${BBOX});
  nwr["tourism"~"viewpoint|attraction|museum|guest_house|homestay|camp_site|hotel"](${BBOX});
  nwr["historic"](${BBOX});
  node["natural"~"peak|spring|waterfall"](${BBOX});
  way["waterway"~"river|stream"](${BBOX});
  way["natural"="water"](${BBOX});
  way["highway"~"primary|secondary|tertiary|unclassified|residential|track|path|footway|steps"](${BBOX});
);
out geom;`;

const MIRRORS = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const emptyFc = (title) => ({
  type: 'FeatureCollection',
  metadata: {
    source: 'OpenStreetMap (Overpass API)',
    licence: 'ODbL 1.0',
    attribution: '© OpenStreetMap contributors',
    title,
  },
  features: [],
});

async function fetchOsm() {
  for (const url of MIRRORS) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 35000);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'PAHMA-PahadiManchitra/1.0 (Vercel Build)',
        },
        body: new URLSearchParams({ data: QL }),
        signal: ctrl.signal,
      });
      clearTimeout(t);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      console.warn(`[ensure-geodata] Mirror ${url} failed:`, err.message);
    }
  }
  return null;
}

const r5 = (n) => Math.round(n * 1e5) / 1e5;

function toGeom(el) {
  if (el.type === 'node' && el.lat != null && el.lon != null) {
    return { type: 'Point', coordinates: [r5(el.lon), r5(el.lat)] };
  }
  if (el.type === 'way' && Array.isArray(el.geometry) && el.geometry.length >= 2) {
    const pts = el.geometry.map((p) => [r5(p.lon), r5(p.lat)]);
    const tags = el.tags || {};
    const closed = pts.length >= 4 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];
    const isArea = closed && (tags.landuse || tags.natural || tags.amenity || tags.tourism) && !tags.highway && !tags.waterway;
    return isArea ? { type: 'Polygon', coordinates: [pts] } : { type: 'LineString', coordinates: pts };
  }
  if (el.center) return { type: 'Point', coordinates: [r5(el.center.lon), r5(el.center.lat)] };
  return null;
}

function classify(tags) {
  const n = (tags.name || '').toLowerCase();
  if (tags.crop === 'tea' || n.includes('tea garden') || n.includes('tea estate')) return 'tea_estate';
  if (['school', 'college', 'university', 'kindergarten'].includes(tags.amenity)) return 'school';
  if (['hospital', 'clinic', 'doctors', 'pharmacy'].includes(tags.amenity)) return 'hospital';
  if (['viewpoint', 'attraction', 'museum', 'hotel', 'guest_house', 'hostel', 'camp_site'].includes(tags.tourism)) return 'tourism';
  if (['village', 'hamlet', 'suburb', 'neighbourhood', 'locality'].includes(tags.place)) return 'village';
  if (['city', 'town'].includes(tags.place)) return 'town';
  if (['spring', 'water', 'lake', 'waterfall'].includes(tags.natural)) return 'water';
  return 'landmark';
}

const raw = await fetchOsm();
const places = emptyFc('Tukvar Valley Places');
const roads = emptyFc('Tukvar Valley Roads');
const rivers = emptyFc('Tukvar Valley Rivers');
const tea = emptyFc('Tukvar Valley Tea Gardens');
const lakes = emptyFc('Tukvar Valley Lakes');

if (raw?.elements) {
  console.log(`[ensure-geodata] Received ${raw.elements.length} OSM elements.`);
  const today = new Date().toISOString().slice(0, 10);
  [places, roads, rivers, tea, lakes].forEach((fc) => (fc.metadata.collection_date = today));

  for (const el of raw.elements) {
    const tags = el.tags || {};
    const geom = toGeom(el);
    if (!geom) continue;
    const name_en = tags['name:en'] || tags.name || '';
    const base = {
      name_en,
      name_ne: tags['name:ne'] || null,
      pilot_area: 'tukvar-valley',
      region: 'Darjeeling',
      verification_status: 'osm_community',
    };
    if (tags.highway && geom.type === 'LineString') {
      roads.features.push({ type: 'Feature', properties: { ...base, highway_class: tags.highway, surface: tags.surface || null }, geometry: geom });
    } else if (tags.waterway && geom.type === 'LineString') {
      rivers.features.push({ type: 'Feature', properties: { ...base, waterway_type: tags.waterway }, geometry: geom });
    } else if (tags.natural === 'water' && geom.type === 'Polygon') {
      lakes.features.push({ type: 'Feature', properties: base, geometry: geom });
    } else if ((tags.crop === 'tea' || name_en.toLowerCase().includes('tea garden')) && geom.type === 'Polygon') {
      tea.features.push({ type: 'Feature', properties: { ...base, category: 'tea_estate' }, geometry: geom });
    } else if (name_en) {
      places.features.push({ type: 'Feature', properties: { ...base, category: classify(tags) }, geometry: geom });
    }
  }
}

const map = {
  'tukvar_places.geojson': places,
  'tukvar_roads.geojson': roads,
  'tukvar_rivers.geojson': rivers,
  'tukvar_tea_estates.geojson': tea,
  'tukvar_lakes.geojson': lakes,
};

for (const name of missing) {
  fs.writeFileSync(path.join(outDir, name), JSON.stringify(map[name]));
  console.log(`[ensure-geodata] Wrote ${name}: ${map[name].features.length} features`);
}
