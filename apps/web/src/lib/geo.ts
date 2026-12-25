const R = 6371008.8;

export function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function lineDistanceM(coords: number[][]): number {
  let d = 0;
  for (let i = 1; i < coords.length; i++) {
    d += haversineM(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]);
  }
  return d;
}

export function polygonAreaM2(ring: number[][]): number {
  if (ring.length < 3) return 0;
  const pts = ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring : [...ring, ring[0]];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const lon1 = (pts[i][0] * Math.PI) / 180;
    const lat1 = (pts[i][1] * Math.PI) / 180;
    const lon2 = (pts[i + 1][0] * Math.PI) / 180;
    const lat2 = (pts[i + 1][1] * Math.PI) / 180;
    total += (lon2 - lon1) * (2 + Math.sin(lat1) + Math.sin(lat2));
  }
  return Math.abs((total * R * R) / 2);
}

export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(2)} km`;
}

export function formatDuration(s: number): string {
  const mins = Math.round(s / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return `${h} hr ${rem} min`;
}

export function formatArea(m2: number): string {
  if (m2 >= 1_000_000) return `${(m2 / 1_000_000).toFixed(3)} km²`;
  if (m2 >= 10_000) return `${(m2 / 10_000).toFixed(2)} ha (${(m2 / 4046.86).toFixed(2)} ac)`;
  return `${Math.round(m2)} m²`;
}

export function categoryColor(cat: string): string {
  switch (cat) {
    case 'tea_estate': return '#2C6A50';
    case 'school': return '#3B6E8C';
    case 'hospital': return '#B83B3B';
    case 'tourism': return '#B85D3B';
    case 'water': return '#2F7D9E';
    case 'village': return '#6E5A44';
    case 'town': return '#153A2E';
    case 'agriculture': return '#6B8E23';
    default: return '#4E6E75';
  }
}

export function categoryLabel(cat: string): string {
  const map: Record<string, string> = {
    all: 'All Places',
    town: 'Towns',
    village: 'Villages',
    tea_estate: 'Tea Estates',
    school: 'Schools',
    hospital: 'Hospitals',
    tourism: 'Tourism & Views',
    landmark: 'Landmarks & Peaks',
    water: 'Water Resources',
    agriculture: 'Agriculture',
  };
  return map[cat] || cat.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function verificationBadge(status: string): { label: string; cls: string } {
  switch (status) {
    case 'verified':
      return { label: 'Verified', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200' };
    case 'osm_community':
      return { label: 'OSM Community', cls: 'bg-ridge-100 text-ridge-600 dark:bg-ridge-600/30 dark:text-ridge-100' };
    case 'field_pending':
      return { label: 'Pending Review', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200' };
    case 'disputed':
      return { label: 'Disputed', cls: 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200' };
    default:
      return { label: 'Unverified', cls: 'bg-stonehill-200 text-stonehill-700 dark:bg-stonehill-800 dark:text-stonehill-300' };
  }
}
