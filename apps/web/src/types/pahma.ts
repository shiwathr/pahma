export type ModuleTab = 'explore' | 'satellite' | 'navigate' | 'gis' | 'terrain' | 'studio' | 'profile';

export type BasemapId = 'liberty' | 'topo' | 'positron' | 'satellite';

export interface UserProfile {
  id: number;
  email: string;
  display_name: string;
  role: 'user' | 'contributor' | 'verifier' | 'admin' | 'owner';
  preferred_language: 'en' | 'ne';
  created_at?: string;
}

export interface PlaceItem {
  id: number | null;
  external_id?: string | null;
  name_en: string;
  name_ne?: string | null;
  display_name?: string;
  category: string;
  subcategory?: string | null;
  region: string;
  pilot_area?: string | null;
  elevation_m?: number | null;
  description?: string | null;
  lat: number;
  lng: number;
  geometry?: GeoJSON.Geometry;
  properties?: Record<string, any>;
  verification_status: string;
  source?: string;
  provenance?: {
    source: string;
    licence: string;
    attribution: string;
    collection_date?: string | null;
    version: string;
  };
}

export interface Waypoint {
  lat: number;
  lng: number;
  label: string;
}

export interface ElevationPoint {
  dist_km: number;
  elev_m: number;
  grade_pct: number;
  lat: number;
  lng: number;
}

export interface RouteOption {
  index: number;
  label: string;
  distance_m: number;
  distance_km: number;
  duration_s: number;
  duration_min: number;
  geojson: GeoJSON.Feature<GeoJSON.LineString>;
  maneuvers: { instruction: string; length_km: number; time_s: number; type: number }[];
  elevation_profile: {
    points: ElevationPoint[];
    min_elev_m?: number;
    max_elev_m?: number;
    ascent_m: number;
    descent_m: number;
    max_grade_pct: number;
    steep_segments?: number;
  };
  mountain_advisories: string[];
}

export interface RouteResponse {
  engine: string;
  profile: string;
  costing: string;
  routes: RouteOption[];
  attribution: string;
  fallback_reason?: string;
}

export interface DrawnFeature {
  id: string;
  name: string;
  category: string;
  notes: string;
  geometry: GeoJSON.Geometry;
  metrics?: {
    distance_m?: number;
    distance_km?: number;
    area_m2?: number;
    area_hectares?: number;
    area_acres?: number;
    perimeter_m?: number;
    vertex_count?: number;
  };
}

export interface TerrainPointResult {
  lat: number;
  lng: number;
  elevation_m: number;
  slope_deg: number;
  slope_pct: number;
  aspect_deg: number;
  aspect_cardinal: string;
  source: string;
}

export interface StudioLayerItem {
  id: number;
  slug: string;
  title: string;
  description?: string | null;
  category: string;
  style_color: string;
  geometry_types?: string | null;
  feature_count: number;
  is_published: boolean;
  verification_status: string;
  version: string;
  updated_at?: string;
  provenance: {
    source: string;
    licence: string;
    attribution: string;
    collection_date?: string | null;
    verification_status: string;
    version: string;
  };
}

export interface OfflinePackage {
  id: string;
  name_en: string;
  name_ne: string;
  region: string;
  bbox: [number, number, number, number];
  recommended_zoom: [number, number];
  place_count: number;
  supports_offline_viewing: boolean;
  supports_offline_routing: boolean;
  routing_note: string;
}

export interface TukvarPilotData {
  pilot: {
    slug: string;
    name_en: string;
    name_ne: string;
    center: [number, number];
    bbox: [number, number, number, number];
    zoom: number;
    description: string;
    attribution: string;
  };
  counts: Record<string, number>;
  layers: {
    tea_estates: GeoJSON.FeatureCollection;
    roads: GeoJSON.FeatureCollection;
    rivers: GeoJSON.FeatureCollection;
    lakes: GeoJSON.FeatureCollection;
    villages: GeoJSON.FeatureCollection;
  };
}

export interface MapOverlayVisibility {
  places: boolean;
  teaEstates: boolean;
  roads: boolean;
  rivers: boolean;
  boundaries: boolean;
  contours: boolean;
  watershed: boolean;
  hillshade: boolean;
  terrain3d: boolean;
}
