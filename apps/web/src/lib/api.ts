import { standaloneApi } from './standaloneApi';

const EXPLICIT_API = import.meta.env.VITE_API_BASE_URL || '';
const IS_DEV = Boolean(import.meta.env.DEV);
const USE_STANDALONE = !EXPLICIT_API && !IS_DEV;
const API_BASE = EXPLICIT_API || '/api/v1';

const TOKEN_KEY = 'pahma_access_token';

export function isStandaloneMode(): boolean {
  return USE_STANDALONE;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (USE_STANDALONE) {
    throw new Error('This account/admin action requires a live PAHMA FastAPI + PostGIS backend (configure VITE_API_BASE_URL).');
  }
  const token = getStoredToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const resp = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!resp.ok) {
    let errText = `Request failed (${resp.status})`;
    try {
      const data = await resp.json();
      errText = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail || data);
    } catch {
      errText = await resp.text().catch(() => errText);
    }
    throw new Error(errText);
  }
  return resp.json() as Promise<T>;
}

export const pahmaApi = {
  baseUrl: API_BASE,
  health: () =>
    USE_STANDALONE
      ? Promise.resolve({ status: 'ok', mode: 'standalone_vercel', attribution: '© OpenStreetMap contributors' })
      : apiRequest<any>('/health'),

  // Auth
  login: (email: string, password: string) =>
    apiRequest<{ access_token: string; user: any }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (email: string, password: string, display_name: string, preferred_language: 'en' | 'ne') =>
    apiRequest<{ access_token: string; user: any }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, display_name, preferred_language }),
    }),
  me: () => apiRequest<any>('/auth/me'),

  // Places & search
  getPlaces: (params: Record<string, string> = {}) => {
    if (USE_STANDALONE) return standaloneApi.getPlaces(params);
    const qs = new URLSearchParams(params).toString();
    return apiRequest<{ count: number; items: any[]; geojson: GeoJSON.FeatureCollection }>(`/places${qs ? `?${qs}` : ''}`);
  },
  search: (q: string, lang: 'en' | 'ne' = 'en') =>
    USE_STANDALONE
      ? standaloneApi.search(q, lang)
      : apiRequest<{ query: string; count: number; results: any[]; sources: string[] }>(
          `/search?q=${encodeURIComponent(q)}&lang=${lang}`
        ),
  reverse: (lat: number, lng: number, lang: 'en' | 'ne' = 'en') =>
    USE_STANDALONE
      ? standaloneApi.reverse(lat, lng, lang)
      : apiRequest<any>(`/reverse?lat=${lat}&lng=${lng}&lang=${lang}`),
  getTukvarPilot: () => (USE_STANDALONE ? standaloneApi.getTukvarPilot() : apiRequest<any>('/pilot/tukvar')),
  getBoundaries: () => (USE_STANDALONE ? standaloneApi.getBoundaries() : apiRequest<GeoJSON.FeatureCollection>('/boundaries')),

  // Routing
  computeRoute: (waypoints: { lat: number; lng: number; label: string }[], profile: string, alternatives = 1) =>
    USE_STANDALONE
      ? standaloneApi.computeRoute(waypoints, profile, alternatives)
      : apiRequest<any>('/route', {
          method: 'POST',
          body: JSON.stringify({ waypoints, profile, alternatives }),
        }),

  // GIS
  measure: (geometry: GeoJSON.Geometry) =>
    apiRequest<{ metrics: any }>('/gis/measure', {
      method: 'POST',
      body: JSON.stringify({ geometry }),
    }),
  importFile: (file: File, declaredSource: string, licence: string) => {
    if (USE_STANDALONE) return standaloneApi.importFile(file);
    const fd = new FormData();
    fd.append('file', file);
    fd.append('declared_source', declaredSource);
    fd.append('licence', licence);
    return apiRequest<any>('/gis/import', { method: 'POST', body: fd });
  },
  exportFeatures: async (geojson: GeoJSON.FeatureCollection, format: 'geojson' | 'kml' | 'gpx' | 'gpkg', layerName: string) => {
    if (USE_STANDALONE) return standaloneApi.exportFeatures(geojson, format, layerName);
    const token = getStoredToken();
    const resp = await fetch(`${API_BASE}/gis/export`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ geojson, format, layer_name: layerName }),
    });
    if (!resp.ok) throw new Error(`Export failed (${resp.status})`);
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${layerName}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Terrain
  getElevation: (lat: number, lng: number, z = 12) =>
    USE_STANDALONE
      ? standaloneApi.getElevation(lat, lng, z)
      : apiRequest<any>(`/terrain/elevation?lat=${lat}&lng=${lng}&z=${z}`),
  getContours: (bbox: [number, number, number, number], interval_m = 100) =>
    USE_STANDALONE
      ? standaloneApi.getContours(bbox, interval_m)
      : apiRequest<any>(
          `/terrain/contours?min_lng=${bbox[0]}&min_lat=${bbox[1]}&max_lng=${bbox[2]}&max_lat=${bbox[3]}&interval_m=${interval_m}`
        ),
  getWatershed: (bbox: [number, number, number, number]) =>
    USE_STANDALONE
      ? standaloneApi.getWatershed(bbox)
      : apiRequest<any>(
          `/terrain/watershed?min_lng=${bbox[0]}&min_lat=${bbox[1]}&max_lng=${bbox[2]}&max_lat=${bbox[3]}`
        ),

  // Studio & Datasets
  getLayers: () => (USE_STANDALONE ? standaloneApi.getLayers() : apiRequest<{ count: number; items: any[] }>('/layers')),
  getLayerGeojson: (id: number) =>
    USE_STANDALONE ? standaloneApi.getLayerGeojson(id) : apiRequest<GeoJSON.FeatureCollection>(`/layers/${id}/geojson`),
  createLayer: (payload: any) =>
    apiRequest<any>('/layers', { method: 'POST', body: JSON.stringify(payload) }),
  deleteLayer: (id: number) =>
    apiRequest<any>(`/layers/${id}`, { method: 'DELETE' }),
  getDatasets: () => (USE_STANDALONE ? standaloneApi.getDatasets() : apiRequest<{ count: number; items: any[] }>('/datasets')),
  getDatasetVersions: (id: number) =>
    USE_STANDALONE ? standaloneApi.getDatasetVersions(id) : apiRequest<any>(`/datasets/${id}/versions`),
  getContributions: (status?: string) =>
    apiRequest<{ count: number; items: any[] }>(`/contributions${status ? `?status_filter=${status}` : ''}`),
  submitContribution: (payload: any) =>
    apiRequest<any>('/contributions', { method: 'POST', body: JSON.stringify(payload) }),

  // Saved
  getSavedLocations: () => apiRequest<{ items: any[] }>('/saved/locations'),
  saveLocation: (payload: any) =>
    apiRequest<any>('/saved/locations', { method: 'POST', body: JSON.stringify(payload) }),
  deleteSavedLocation: (id: number) =>
    apiRequest<any>(`/saved/locations/${id}`, { method: 'DELETE' }),
  getSavedRoutes: () => apiRequest<{ items: any[] }>('/saved/routes'),
  saveRoute: (payload: any) =>
    apiRequest<any>('/saved/routes', { method: 'POST', body: JSON.stringify(payload) }),
  deleteSavedRoute: (id: number) =>
    apiRequest<any>(`/saved/routes/${id}`, { method: 'DELETE' }),

  // Offline
  getOfflinePackages: () =>
    USE_STANDALONE
      ? standaloneApi.getOfflinePackages()
      : apiRequest<{ packages: any[]; capabilities_notice: any }>('/offline/packages'),
  downloadOfflineBundle: (id: string) =>
    USE_STANDALONE ? standaloneApi.downloadOfflineBundle(id) : apiRequest<any>(`/offline/packages/${id}/bundle`),

  // Admin
  adminOverview: () => apiRequest<any>('/admin/overview'),
  adminReviewContribution: (id: number, decision: string, review_note: string) =>
    apiRequest<any>(`/admin/contributions/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, review_note }),
    }),
  adminVerifyDataset: (id: number, verification_status: string, notes: string) =>
    apiRequest<any>(`/admin/datasets/${id}/verify`, {
      method: 'POST',
      body: JSON.stringify({ verification_status, notes }),
    }),
  adminAuditLogs: () => apiRequest<{ items: any[] }>('/admin/audit-logs'),
};
