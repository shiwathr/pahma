import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Database,
  Layers,
  Map as MapIcon,
  MapPin,
  Minus,
  Moon,
  Mountain,
  Navigation,
  Pentagon,
  Ruler,
  Satellite,
  Search,
  ShieldCheck,
  Sun,
  Undo2,
  User as UserIcon,
  X,
} from 'lucide-react';

import type {
  BasemapId,
  DrawnFeature,
  MapOverlayVisibility,
  ModuleTab,
  PlaceItem,
  RouteResponse,
  StudioLayerItem,
  TerrainPointResult,
  TukvarPilotData,
  UserProfile,
  Waypoint,
} from './types/pahma';
import { pahmaApi, getStoredToken, isStandaloneMode } from './lib/api';
import { auth, isOwnerUser, onAuthStateChanged, type FirebaseUser } from './lib/firebase';
import {
  createPermanentFeature,
  deletePermanentFeature,
  permanentFeaturesToGeojson,
  subscribePermanentFeatures,
  syncSignedInUserProfile,
  updatePermanentFeature,
  type MapFeatureInput,
  type PermanentFeatureType,
  type PermanentMapFeature,
} from './lib/mapFeaturesDb';
import type { SatelliteLayerDef } from './lib/satellite';
import { offlineDb } from './lib/offlineDb';
import { categoryColor, categoryLabel, formatArea, formatDistance, lineDistanceM, polygonAreaM2 } from './lib/geo';
import { PahmaLogo } from './components/PahmaLogo';
import { MapCanvas } from './components/MapCanvas';
import { PlaceDetailCard } from './components/PlaceDetailCard';
import { PermanentFeatureCard } from './components/PermanentFeatureCard';
import { MapMakerModal } from './components/MapMakerModal';
import { NavigatePanel } from './components/NavigatePanel';
import { GisPanel } from './components/GisPanel';
import { TerrainPanel } from './components/TerrainPanel';
import { StudioPanel } from './components/StudioPanel';
import { ProfileOfflinePanel } from './components/ProfileOfflinePanel';
import { SatellitePanel } from './components/SatellitePanel';
import { SplitCompareOverlay } from './components/SplitCompareOverlay';

const NAV_ITEMS: { id: ModuleTab; label: string; ne: string; icon: React.FC<any> }[] = [
  { id: 'explore', label: 'Explore', ne: 'खोज', icon: Compass },
  { id: 'satellite', label: 'Satellite', ne: 'उपग्रह', icon: Satellite },
  { id: 'navigate', label: 'Navigate', ne: 'मार्ग', icon: Navigation },
  { id: 'gis', label: 'GIS', ne: 'जीआईएस', icon: Ruler },
  { id: 'terrain', label: 'Terrain', ne: 'भूगोल', icon: Mountain },
  { id: 'studio', label: 'Studio', ne: 'स्टुडियो', icon: Database },
  { id: 'profile', label: 'Profile', ne: 'प्रोफाइल', icon: UserIcon },
];

const CATEGORIES = ['all', 'town', 'village', 'tea_estate', 'school', 'hospital', 'tourism', 'landmark', 'water'];

const REGION_JUMPS = [
  { label: 'Tukvar Pilot', lat: 27.068, lng: 88.258, zoom: 13.5 },
  { label: 'Darjeeling', lat: 27.041, lng: 88.2627, zoom: 12.8 },
  { label: 'Kalimpong', lat: 27.0689, lng: 88.4695, zoom: 12.5 },
  { label: 'Sikkim', lat: 27.3314, lng: 88.6138, zoom: 10.5 },
  { label: 'Siliguri', lat: 26.7271, lng: 88.3953, zoom: 12 },
  { label: 'Dooars', lat: 26.75, lng: 88.85, zoom: 10 },
];

export default function App() {
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [dark, setDark] = useState(false);
  const [activeTab, setActiveTab] = useState<ModuleTab>('explore');
  const [panelOpen, setPanelOpen] = useState(true);
  const [basemap, setBasemap] = useState<BasemapId>('liberty');
  const [layerPopover, setLayerPopover] = useState(false);

  const [overlays, setOverlays] = useState<MapOverlayVisibility>({
    places: true,
    teaEstates: true,
    roads: true,
    rivers: true,
    boundaries: true,
    contours: false,
    watershed: false,
    hillshade: true,
    terrain3d: false,
  });
  const [terrainExaggeration, setTerrainExaggeration] = useState(1.4);

  // Data states
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [places, setPlaces] = useState<PlaceItem[]>([]);
  const [placesGeojson, setPlacesGeojson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [pilotData, setPilotData] = useState<TukvarPilotData | null>(null);
  const [boundariesGeojson, setBoundariesGeojson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [studioLayers, setStudioLayers] = useState<StudioLayerItem[]>([]);
  const [activeStudioLayerIds, setActiveStudioLayerIds] = useState<number[]>([]);
  const [activeStudioGeojsons, setActiveStudioGeojsons] = useState<{ id: number; color: string; geojson: GeoJSON.FeatureCollection }[]>([]);

  // Search state
  const [searchLang, setSearchLang] = useState<'en' | 'ne'>('en');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlaceItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState<PlaceItem | null>(null);

  // Camera & live coords
  const [coords, setCoords] = useState({ lat: 27.058, lng: 88.2627, zoom: 11.5 });
  const [viewBbox, setViewBbox] = useState<[number, number, number, number]>([88.18, 27.01, 88.34, 27.11]);
  const [flyToTarget, setFlyToTarget] = useState<{ lat: number; lng: number; zoom?: number; pitch?: number; ts: number } | null>(null);

  // Navigation state
  const [waypoints, setWaypoints] = useState<Waypoint[]>([]);
  const [profile, setProfile] = useState<'auto' | 'pedestrian' | 'bicycle'>('auto');
  const [routeData, setRouteData] = useState<RouteResponse | null>(null);
  const [activeRouteIndex, setActiveRouteIndex] = useState(0);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  // GIS state
  const [drawMode, setDrawMode] = useState<'none' | 'point' | 'line' | 'polygon'>('none');
  const [draftCoords, setDraftCoords] = useState<number[][]>([]);
  const [drawnFeatures, setDrawnFeatures] = useState<DrawnFeature[]>([]);

  // Terrain state
  const [pickMode, setPickMode] = useState<'none' | 'waypoint' | 'terrain'>('none');
  const [terrainPoint, setTerrainPoint] = useState<TerrainPointResult | null>(null);
  const [contoursGeojson, setContoursGeojson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [contourStats, setContourStats] = useState<any>(null);
  const [watershedGeojson, setWatershedGeojson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [watershedStats, setWatershedStats] = useState<any>(null);
  const [loadingContours, setLoadingContours] = useState(false);
  const [loadingWatershed, setLoadingWatershed] = useState(false);
  const [terrainError, setTerrainError] = useState<string | null>(null);

  // Satellite Intelligence state
  const [activeSatLayer, setActiveSatLayer] = useState<SatelliteLayerDef | null>(null);
  const [satOpacity, setSatOpacity] = useState(0.85);
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [compareLayer, setCompareLayer] = useState<SatelliteLayerDef | null>(null);

  // Embed mode
  const [isEmbed] = useState(() => new URLSearchParams(window.location.search).get('embed') === '1');
  const [embedLabel] = useState(() => new URLSearchParams(window.location.search).get('label') || 'PAHMA Map');

  // Firebase Auth & Permanent Owner Map Maker state (`pahma-db`)
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const isOwner = isOwnerUser(fbUser);
  const [permanentFeatures, setPermanentFeatures] = useState<PermanentMapFeature[]>([]);
  const [permDrawMode, setPermDrawMode] = useState<'none' | 'pin' | 'line' | 'polygon'>('none');
  const [permDraftCoords, setPermDraftCoords] = useState<number[][]>([]);
  const [pendingGeom, setPendingGeom] = useState<{ type: PermanentFeatureType; geometry: GeoJSON.Geometry } | null>(null);
  const [editingFeature, setEditingFeature] = useState<PermanentMapFeature | null>(null);
  const [selectedPermanentFeature, setSelectedPermanentFeature] = useState<PermanentMapFeature | null>(null);
  const [savingPerm, setSavingPerm] = useState(false);
  const [permError, setPermError] = useState<string | null>(null);
  const [permToast, setPermToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setPermToast(msg);
    setTimeout(() => setPermToast((prev) => (prev === msg ? null : prev)), 3200);
  }, []);

  const permanentFeaturesGeojson = useMemo(
    () => permanentFeaturesToGeojson(permanentFeatures),
    [permanentFeatures]
  );

  // Sync Firebase Auth state
  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      if (u) {
        syncSignedInUserProfile(u).catch(() => {});
      }
    });
  }, []);

  // Real-time public subscription to permanent owner-published map features
  useEffect(() => {
    return subscribePermanentFeatures(
      (items) => setPermanentFeatures(items),
      () => {}
    );
  }, []);

  // Keep selected permanent feature fresh if edited live
  useEffect(() => {
    if (!selectedPermanentFeature) return;
    const latest = permanentFeatures.find((f) => f.id === selectedPermanentFeature.id);
    if (!latest) setSelectedPermanentFeature(null);
    else if (latest !== selectedPermanentFeature) setSelectedPermanentFeature(latest);
  }, [permanentFeatures, selectedPermanentFeature]);

  // Client-side search match across permanent features
  const matchingPermanentFeatures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return permanentFeatures
      .filter(
        (pf) =>
          pf.nameEn.toLowerCase().includes(q) ||
          pf.nameNe.toLowerCase().includes(q) ||
          pf.division.toLowerCase().includes(q) ||
          pf.category.toLowerCase().includes(q) ||
          pf.tags.some((t) => t.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [permanentFeatures, searchQuery]);

  const handleStartPermanentDraw = useCallback(
    (mode: 'pin' | 'line' | 'polygon') => {
      if (!isOwner) return;
      setDrawMode('none');
      setDraftCoords([]);
      setPickMode('none');
      setPermDraftCoords([]);
      setPermError(null);
      setEditingFeature(null);
      setPendingGeom(null);
      setSelectedPermanentFeature(null);
      setSelectedPlace(null);
      setPermDrawMode(mode);
    },
    [isOwner]
  );

  const handleCancelPermanentDraw = useCallback(() => {
    setPermDrawMode('none');
    setPermDraftCoords([]);
  }, []);

  const handleFinishPermanentSketch = useCallback(() => {
    if (permDrawMode === 'line' && permDraftCoords.length >= 2) {
      setPendingGeom({
        type: 'line',
        geometry: { type: 'LineString', coordinates: permDraftCoords },
      });
      setPermDrawMode('none');
      setPermDraftCoords([]);
    } else if (permDrawMode === 'polygon' && permDraftCoords.length >= 3) {
      const ring = [...permDraftCoords, permDraftCoords[0]];
      setPendingGeom({
        type: 'polygon',
        geometry: { type: 'Polygon', coordinates: [ring] },
      });
      setPermDrawMode('none');
      setPermDraftCoords([]);
    }
  }, [permDrawMode, permDraftCoords]);

  const handleSavePermanentFeature = useCallback(
    async (data: MapFeatureInput) => {
      setSavingPerm(true);
      setPermError(null);
      try {
        if (editingFeature) {
          await updatePermanentFeature(editingFeature.id, data);
          showToast(`Updated "${data.nameEn}" permanently`);
        } else {
          await createPermanentFeature(data);
          showToast(`Saved "${data.nameEn}" permanently on PAHMA`);
        }
        setPendingGeom(null);
        setEditingFeature(null);
      } catch (err: any) {
        let msg = err?.message || 'Failed to save permanent feature.';
        try {
          const parsed = JSON.parse(msg);
          if (parsed?.error) msg = parsed.error;
        } catch {}
        setPermError(msg);
      } finally {
        setSavingPerm(false);
      }
    },
    [editingFeature, showToast]
  );

  const handleDeletePermanentFeature = useCallback(
    async (feature: PermanentMapFeature) => {
      try {
        await deletePermanentFeature(feature.id);
        setSelectedPermanentFeature(null);
        showToast(`Deleted "${feature.nameEn}"`);
      } catch (err: any) {
        showToast(err?.message || 'Delete failed');
      }
    },
    [showToast]
  );

  const handleExportPng = () => {
    const map = mapRef.current;
    if (!map) return;
    try {
      const dataUrl = map.getCanvas().toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `pahma_satellite_${new Date().toISOString().slice(0, 10)}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      alert('PNG snapshot export blocked by cross-origin tile canvas policy for this provider. Try Metadata GeoJSON export instead.');
    }
  };

  // Theme class sync
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  // Online/offline + PWA install prompt
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onBip = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBip);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBip);
    };
  }, []);

  // Load auth user if token stored (when backed by API)
  useEffect(() => {
    if (!isStandaloneMode() && getStoredToken()) {
      pahmaApi.me().then(setUser).catch(() => setUser(null));
    }
  }, []);

  // Load Tukvar pilot, places, boundaries, and Studio layers
  const loadPlaces = useCallback((cat = selectedCategory) => {
    const params: Record<string, string> = { limit: '500' };
    if (cat !== 'all') params.category = cat;
    pahmaApi
      .getPlaces(params)
      .then((res) => {
        setPlaces(res.items || []);
        setPlacesGeojson(res.geojson);
      })
      .catch(() => {});
  }, [selectedCategory]);

  const loadStudioLayers = useCallback(() => {
    pahmaApi.getLayers().then((r) => setStudioLayers(r.items || [])).catch(() => {});
  }, []);

  useEffect(() => {
    loadPlaces(selectedCategory);
  }, [selectedCategory, loadPlaces]);

  useEffect(() => {
    pahmaApi.getTukvarPilot().then(setPilotData).catch(() => {});
    pahmaApi.getBoundaries().then(setBoundariesGeojson).catch(() => {});
    loadStudioLayers();
  }, [loadStudioLayers]);

  // Debounced hybrid multilingual search
  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      pahmaApi
        .search(searchQuery.trim(), searchLang)
        .then((res) => setSearchResults(res.results || []))
        .catch(() => setSearchResults([]));
    }, 260);
    return () => clearTimeout(timer);
  }, [searchQuery, searchLang]);

  const flyTo = useCallback((lat: number, lng: number, zoom = 13.5, pitch?: number) => {
    setFlyToTarget({ lat, lng, zoom, pitch, ts: Date.now() });
  }, []);

  const handleMapClick = useCallback(
    async (lat: number, lng: number) => {
      if (permDrawMode === 'pin' && isOwner) {
        setPendingGeom({ type: 'pin', geometry: { type: 'Point', coordinates: [lng, lat] } });
        setPermDrawMode('none');
        setPermDraftCoords([]);
        return;
      }
      if ((permDrawMode === 'line' || permDrawMode === 'polygon') && isOwner) {
        setPermDraftCoords((prev) => [...prev, [lng, lat]]);
        return;
      }
      if (drawMode === 'point') {
        const feat: DrawnFeature = {
          id: `pt-${Date.now()}`,
          name: `Field Point #${drawnFeatures.length + 1}`,
          category: 'survey',
          notes: '',
          geometry: { type: 'Point', coordinates: [lng, lat] },
          metrics: { vertex_count: 1 },
        };
        setDrawnFeatures((prev) => [feat, ...prev]);
        setDrawMode('none');
        return;
      }
      if (drawMode === 'line' || drawMode === 'polygon') {
        setDraftCoords((prev) => [...prev, [lng, lat]]);
        return;
      }
      if (pickMode === 'waypoint') {
        const label = `Point (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
        setWaypoints((prev) => [...prev, { lat, lng, label }]);
        setPickMode('none');
        // Resolve human name via open Nominatim asynchronously
        pahmaApi.reverse(lat, lng, searchLang).then((rev) => {
          if (rev.name_en) {
            setWaypoints((prev) =>
              prev.map((w) => (w.lat === lat && w.lng === lng ? { ...w, label: rev.name_en } : w))
            );
          }
        }).catch(() => {});
        return;
      }
      if (pickMode === 'terrain') {
        setTerrainError(null);
        try {
          const data = await pahmaApi.getElevation(lat, lng, 12);
          setTerrainPoint(data);
        } catch (err: any) {
          setTerrainError(err.message);
        }
        setPickMode('none');
        return;
      }
    },
    [permDrawMode, isOwner, drawMode, drawnFeatures.length, pickMode, searchLang]
  );

  const handleFinishDraft = (name: string, category: string) => {
    if (drawMode === 'point' && draftCoords.length >= 1) {
      setDrawnFeatures((prev) => [
        { id: `pt-${Date.now()}`, name, category, notes: '', geometry: { type: 'Point', coordinates: draftCoords[0] } },
        ...prev,
      ]);
    } else if (drawMode === 'line' && draftCoords.length >= 2) {
      const dist = lineDistanceM(draftCoords);
      setDrawnFeatures((prev) => [
        {
          id: `ln-${Date.now()}`,
          name,
          category,
          notes: '',
          geometry: { type: 'LineString', coordinates: draftCoords },
          metrics: { distance_m: dist, distance_km: dist / 1000, vertex_count: draftCoords.length },
        },
        ...prev,
      ]);
    } else if (drawMode === 'polygon' && draftCoords.length >= 3) {
      const ring = [...draftCoords, draftCoords[0]];
      const area = polygonAreaM2(ring);
      setDrawnFeatures((prev) => [
        {
          id: `pg-${Date.now()}`,
          name,
          category,
          notes: '',
          geometry: { type: 'Polygon', coordinates: [ring] },
          metrics: { area_m2: area, area_hectares: area / 10000, area_acres: area / 4046.86, vertex_count: ring.length },
        },
        ...prev,
      ]);
    }
    setDraftCoords([]);
    setDrawMode('none');
  };

  const handleComputeRoute = async (overrideWps?: Waypoint[], overrideProfile?: 'auto' | 'pedestrian' | 'bicycle') => {
    const wps = overrideWps || waypoints;
    const prof = overrideProfile || profile;
    if (wps.length < 2) return;
    setRouteLoading(true);
    setRouteError(null);
    try {
      const res: RouteResponse = await pahmaApi.computeRoute(wps, prof, 1);
      setRouteData(res);
      setActiveRouteIndex(0);
      const firstCoords = res.routes?.[0]?.geojson?.geometry?.coordinates;
      if (firstCoords && firstCoords.length > 1 && mapRef.current) {
        const bounds = new maplibregl.LngLatBounds();
        firstCoords.forEach((c) => bounds.extend([c[0], c[1]]));
        mapRef.current.fitBounds(bounds, { padding: { top: 80, bottom: 80, left: panelOpen ? 390 : 80, right: 60 }, duration: 900 });
      }
    } catch (err: any) {
      setRouteError(err.message);
    } finally {
      setRouteLoading(false);
    }
  };

  const handleSaveLocation = async (place: PlaceItem) => {
    await offlineDb.saveLocalLocation({
      name: place.name_en,
      name_ne: place.name_ne,
      category: place.category,
      lat: place.lat,
      lng: place.lng,
      elevation_m: place.elevation_m,
    });
    if (user && isOnline) {
      try {
        await pahmaApi.saveLocation({
          name: place.name_en,
          name_ne: place.name_ne,
          category: place.category,
          lat: place.lat,
          lng: place.lng,
          elevation_m: place.elevation_m,
          place_id: place.id,
        });
      } catch {
        await offlineDb.enqueueSync({ type: 'save_location', payload: place });
      }
    } else if (user) {
      await offlineDb.enqueueSync({ type: 'save_location', payload: place });
    }
  };

  const handleSaveRoute = async (name: string) => {
    const active = routeData?.routes?.[activeRouteIndex];
    if (!active) return;
    const payload = {
      name,
      profile,
      distance_m: active.distance_m,
      duration_s: active.duration_s,
      ascent_m: active.elevation_profile?.ascent_m,
      descent_m: active.elevation_profile?.descent_m,
      waypoints,
      route_geojson: active.geojson,
      engine: routeData?.engine || 'Valhalla',
    };
    await offlineDb.saveLocalRoute(payload);
    if (user && isOnline) {
      await pahmaApi.saveRoute(payload).catch(() => offlineDb.enqueueSync({ type: 'save_route', payload }));
    } else if (user) {
      await offlineDb.enqueueSync({ type: 'save_route', payload });
    }
  };

  const handleGenerateContours = async (intervalM: number) => {
    setLoadingContours(true);
    setTerrainError(null);
    try {
      // Clamp bbox nicely around center if zoomed out too far
      let bbox = viewBbox;
      if (bbox[2] - bbox[0] > 0.45 || bbox[3] - bbox[1] > 0.45) {
        bbox = [coords.lng - 0.08, coords.lat - 0.06, coords.lng + 0.08, coords.lat + 0.06];
      }
      const res = await pahmaApi.getContours(bbox, intervalM);
      setContoursGeojson(res);
      setContourStats(res.metadata);
      setOverlays((prev) => ({ ...prev, contours: true }));
    } catch (err: any) {
      setTerrainError(err.message);
    } finally {
      setLoadingContours(false);
    }
  };

  const handleAnalyzeWatershed = async () => {
    setLoadingWatershed(true);
    setTerrainError(null);
    try {
      let bbox = viewBbox;
      if (bbox[2] - bbox[0] > 0.45 || bbox[3] - bbox[1] > 0.45) {
        bbox = [coords.lng - 0.08, coords.lat - 0.06, coords.lng + 0.08, coords.lat + 0.06];
      }
      const res = await pahmaApi.getWatershed(bbox);
      setWatershedGeojson(res);
      setWatershedStats(res.metadata);
      setOverlays((prev) => ({ ...prev, watershed: true }));
    } catch (err: any) {
      setTerrainError(err.message);
    } finally {
      setLoadingWatershed(false);
    }
  };

  const handleToggleStudioLayer = async (layer: StudioLayerItem) => {
    if (activeStudioLayerIds.includes(layer.id)) {
      setActiveStudioLayerIds((p) => p.filter((id) => id !== layer.id));
      setActiveStudioGeojsons((p) => p.filter((l) => l.id !== layer.id));
    } else {
      try {
        const gj = await pahmaApi.getLayerGeojson(layer.id);
        setActiveStudioLayerIds((p) => [...p, layer.id]);
        setActiveStudioGeojsons((p) => [...p, { id: layer.id, color: layer.style_color, geojson: gj }]);
      } catch {}
    }
  };

  const toggleOverlay = (key: keyof MapOverlayVisibility) =>
    setOverlays((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-stonehill-100 dark:bg-forest-950 text-stonehill-900 dark:text-stonehill-100">
      {/* FULL-SCREEN MAPLIBRE CANVAS */}
      <div className="absolute inset-0 z-0">
        <MapCanvas
          basemap={basemap}
          overlays={overlays}
          terrainExaggeration={terrainExaggeration}
          satLayer={activeSatLayer}
          satOpacity={satOpacity}
          placesGeojson={placesGeojson}
          permanentFeaturesGeojson={permanentFeaturesGeojson}
          pilotData={pilotData}
          boundariesGeojson={boundariesGeojson}
          contoursGeojson={contoursGeojson}
          watershedGeojson={watershedGeojson}
          studioLayers={activeStudioGeojsons}
          routeData={routeData}
          activeRouteIndex={activeRouteIndex}
          waypoints={waypoints}
          drawnFeatures={drawnFeatures}
          drawMode={
            permDrawMode !== 'none'
              ? permDrawMode === 'pin'
                ? 'point'
                : permDrawMode
              : drawMode
          }
          draftCoords={permDrawMode !== 'none' ? permDraftCoords : draftCoords}
          pickMode={pickMode}
          flyToTarget={flyToTarget}
          onMapClick={handleMapClick}
          onSelectPlace={(p) => {
            setSelectedPermanentFeature(null);
            setSelectedPlace(p);
            flyTo(p.lat, p.lng, Math.max(coords.zoom, 13));
          }}
          onSelectPermanentFeature={(id) => {
            const found = permanentFeatures.find((f) => f.id === id);
            if (found) {
              setSelectedPlace(null);
              setSelectedPermanentFeature(found);
              flyTo(found.centroidLat, found.centroidLng, Math.max(coords.zoom, 14));
            }
          }}
          onCoordsMove={(lat, lng, zoom) => setCoords({ lat, lng, zoom })}
          onBoundsChange={setViewBbox}
          mapRefOut={mapRef}
        />
        {compareEnabled && compareLayer && (
          <SplitCompareOverlay
            primaryMapRef={mapRef}
            leftLabel={
              activeSatLayer
                ? `${activeSatLayer.shortName}${
                    activeSatLayer.acquisitionDate?.match(/^\d{4}-\d{2}-\d{2}/)
                      ? ` · ${activeSatLayer.acquisitionDate.slice(0, 10)}`
                      : ''
                  }`
                : 'Base Map'
            }
            compareLayer={compareLayer}
            opacity={satOpacity}
          />
        )}
      </div>

      {/* EMBED MODE MINIMAL BADGE */}
      {isEmbed && (
        <div className="fixed top-3 left-3 right-3 z-40 flex items-center justify-between pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/95 dark:bg-forest-950/95 shadow-lg border border-forest-700/20 text-xs font-bold text-forest-900 dark:text-stonehill-50">
            <PahmaLogo compact />
            <span>{embedLabel}</span>
          </div>
          <a
            href={`${window.location.origin}/?lat=${coords.lat.toFixed(5)}&lng=${coords.lng.toFixed(5)}&z=${Math.round(coords.zoom)}`}
            target="_blank"
            rel="noreferrer"
            className="pointer-events-auto px-3 py-1.5 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold shadow-lg"
          >
            Open in PAHMA →
          </a>
        </div>
      )}

      {/* DESKTOP LEFT NAVIGATION RAIL */}
      <aside className={`${isEmbed ? 'hidden' : 'hidden md:flex'} flex-col items-center justify-between py-3 w-[68px] bg-white/95 dark:bg-forest-950/95 backdrop-blur-md border-r border-forest-700/15 dark:border-forest-700/35 shadow-lg absolute top-0 bottom-0 left-0 z-30`}>
        <div className="flex flex-col items-center gap-4">
          <button
            onClick={() => {
              setActiveTab('explore');
              setPanelOpen(true);
            }}
            title="PAHMA — Pahadi Manchitra"
          >
            <PahmaLogo compact />
          </button>
          <nav className="flex flex-col gap-1.5">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id && panelOpen;
              return (
                <button
                  key={id}
                  onClick={() => {
                    if (activeTab === id) setPanelOpen((o) => !o);
                    else {
                      setActiveTab(id);
                      setPanelOpen(true);
                    }
                  }}
                  className={`flex flex-col items-center gap-0.5 py-2 px-2 rounded-xl transition w-14 ${
                    active
                      ? 'bg-forest-700 text-white shadow-sm'
                      : 'text-stonehill-600 dark:text-forest-300 hover:bg-forest-50 dark:hover:bg-forest-900'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] font-medium">{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <button
            onClick={() => setDark((d) => !d)}
            className="p-2.5 rounded-xl text-stonehill-600 dark:text-forest-300 hover:bg-forest-50 dark:hover:bg-forest-900 transition"
            title={dark ? 'Switch to Light theme' : 'Switch to Dark theme'}
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </aside>

      {/* COLLAPSIBLE SIDE PANEL (Desktop) */}
      {panelOpen && !isEmbed && (
        <section className="hidden md:flex flex-col w-[332px] bg-white/95 dark:bg-forest-900/95 backdrop-blur-md border-r border-forest-700/15 dark:border-forest-700/35 shadow-xl absolute top-0 bottom-0 left-[68px] z-20 topo-pattern">
          <div className="px-4 py-3 border-b border-stonehill-200 dark:border-forest-800 flex items-center justify-between">
            <PahmaLogo />
            <button
              onClick={() => setPanelOpen(false)}
              className="p-1.5 rounded-lg text-stonehill-500 hover:bg-stonehill-200/70 dark:hover:bg-forest-800"
              title="Collapse panel"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {activeTab === 'explore' && (
              <div className="space-y-4">
                {/* Pilot highlight card */}
                <div className="p-3 rounded-xl bg-forest-800 text-stonehill-50 topo-pattern shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wider text-forest-200 font-semibold">Initial Mapping Pilot</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-terracotta-600 text-white font-semibold">OSM Live</span>
                  </div>
                  <h3 className="text-sm font-bold mt-1">Tukvar Valley, Darjeeling</h3>
                  <p className="text-[11px] text-forest-200">तुक्वर उपत्यका · दार्जीलिङ</p>
                  {pilotData && (
                    <div className="grid grid-cols-3 gap-1.5 mt-2.5 text-center font-mono text-[10px]">
                      <div className="bg-forest-950/40 rounded-lg py-1.5">
                        <strong className="block text-xs">{pilotData.counts.tea_estates}</strong>Tea Plots
                      </div>
                      <div className="bg-forest-950/40 rounded-lg py-1.5">
                        <strong className="block text-xs">{pilotData.counts.roads}</strong>Roads/Paths
                      </div>
                      <div className="bg-forest-950/40 rounded-lg py-1.5">
                        <strong className="block text-xs">{pilotData.counts.rivers}</strong>Streams
                      </div>
                    </div>
                  )}
                  <button
                    onClick={() => flyTo(27.068, 88.258, 13.6)}
                    className="mt-2.5 w-full py-1.5 rounded-lg bg-stonehill-50 text-forest-900 hover:bg-forest-100 text-xs font-semibold transition"
                  >
                    Fly to Tukvar Valley Pilot
                  </button>
                </div>

                {/* Regional Quick Jumps */}
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 dark:text-forest-400">
                    Eastern Himalayan Coverage
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {REGION_JUMPS.map((r) => (
                      <button
                        key={r.label}
                        onClick={() => flyTo(r.lat, r.lng, r.zoom)}
                        className="px-2.5 py-1 rounded-lg bg-stonehill-100 dark:bg-forest-950 border border-stonehill-200 dark:border-forest-800 hover:border-forest-500 text-[11px] font-medium transition"
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Categories */}
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 dark:text-forest-400">
                    Filter Categories
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {CATEGORIES.map((c) => (
                      <button
                        key={c}
                        onClick={() => setSelectedCategory(c)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition ${
                          selectedCategory === c
                            ? 'bg-forest-700 text-white'
                            : 'bg-stonehill-100 dark:bg-forest-950 text-stonehill-700 dark:text-forest-200 hover:bg-stonehill-200'
                        }`}
                      >
                        {categoryLabel(c)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Permanent Owner Markers (live from pahma-db) */}
                {permanentFeatures.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" /> Permanent Map Markers ({permanentFeatures.length})
                    </span>
                    <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                      {permanentFeatures.slice(0, 20).map((pf) => (
                        <button
                          key={pf.id}
                          onClick={() => {
                            setSelectedPlace(null);
                            setSelectedPermanentFeature(pf);
                            flyTo(pf.centroidLat, pf.centroidLng, 15);
                          }}
                          className="w-full text-left p-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/40 border border-emerald-200/70 dark:border-emerald-800/50 transition flex items-center gap-2.5"
                        >
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: pf.color }} />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-forest-950 dark:text-stonehill-50 truncate">{pf.nameEn}</p>
                            <p className="text-[10px] text-stonehill-500 dark:text-forest-300 truncate">
                              {pf.featureType.toUpperCase()} · {pf.nameNe || pf.division || pf.category}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Places list */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 dark:text-forest-400">
                    Mapped Places ({places.length})
                  </span>
                  <div className="space-y-1 max-h-[300px] overflow-y-auto pr-1">
                    {places.slice(0, 60).map((p, idx) => (
                      <button
                        key={p.id || idx}
                        onClick={() => {
                          setSelectedPermanentFeature(null);
                          setSelectedPlace(p);
                          flyTo(p.lat, p.lng, 14);
                        }}
                        className="w-full text-left p-2 rounded-xl hover:bg-forest-50 dark:hover:bg-forest-800/70 transition flex items-center gap-2.5"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: categoryColor(p.category) }}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-forest-950 dark:text-stonehill-50 truncate">{p.name_en}</p>
                          <p className="text-[10px] text-stonehill-500 dark:text-forest-400 truncate">
                            {p.name_ne ? `${p.name_ne} · ` : ''}
                            {p.region}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'satellite' && (
              <SatellitePanel
                bbox={viewBbox}
                basemap={basemap}
                activeSatLayer={activeSatLayer}
                compareEnabled={compareEnabled}
                compareLayer={compareLayer}
                satOpacity={satOpacity}
                onChangeBasemap={setBasemap}
                onSelectPrimaryLayer={setActiveSatLayer}
                onSelectCompareLayer={setCompareLayer}
                onToggleCompare={setCompareEnabled}
                onChangeOpacity={setSatOpacity}
                onExportPng={handleExportPng}
              />
            )}

            {activeTab === 'navigate' && (
              <NavigatePanel
                waypoints={waypoints}
                profile={profile}
                pickMode={pickMode}
                routeData={routeData}
                activeRouteIndex={activeRouteIndex}
                loading={routeLoading}
                error={routeError}
                onChangeProfile={(p) => {
                  setProfile(p);
                  if (waypoints.length >= 2) handleComputeRoute(waypoints, p);
                }}
                onTogglePickWaypoint={() => setPickMode((m) => (m === 'waypoint' ? 'none' : 'waypoint'))}
                onRemoveWaypoint={(idx) => setWaypoints((prev) => prev.filter((_, i) => i !== idx))}
                onSwapWaypoints={() => setWaypoints((prev) => [...prev].reverse())}
                onClearWaypoints={() => {
                  setWaypoints([]);
                  setRouteData(null);
                }}
                onComputeRoute={() => handleComputeRoute()}
                onSelectRouteIndex={setActiveRouteIndex}
                onSaveRoute={handleSaveRoute}
                onQuickPreset={(_, wps) => {
                  setWaypoints(wps);
                  handleComputeRoute(wps, profile);
                }}
              />
            )}

            {activeTab === 'gis' && (
              <GisPanel
                drawMode={drawMode}
                draftCoords={draftCoords}
                drawnFeatures={drawnFeatures}
                showBoundaries={overlays.boundaries}
                onSetDrawMode={(m) => {
                  setDrawMode(m);
                  setDraftCoords([]);
                  setPickMode('none');
                }}
                onUndoDraft={() => setDraftCoords((p) => p.slice(0, -1))}
                onFinishDraft={handleFinishDraft}
                onCancelDraft={() => {
                  setDraftCoords([]);
                  setDrawMode('none');
                }}
                onDeleteFeature={(id) => setDrawnFeatures((p) => p.filter((f) => f.id !== id))}
                onImportFeatures={(feats) => setDrawnFeatures((p) => [...feats, ...p])}
                onToggleBoundaries={() => toggleOverlay('boundaries')}
              />
            )}

            {activeTab === 'terrain' && (
              <TerrainPanel
                overlays={overlays}
                terrainExaggeration={terrainExaggeration}
                pickMode={pickMode}
                terrainPoint={terrainPoint}
                contourStats={contourStats}
                watershedStats={watershedStats}
                loadingContours={loadingContours}
                loadingWatershed={loadingWatershed}
                terrainError={terrainError}
                onToggleOverlay={toggleOverlay}
                onChangeExaggeration={setTerrainExaggeration}
                onTogglePickTerrain={() => setPickMode((m) => (m === 'terrain' ? 'none' : 'terrain'))}
                onGenerateContours={handleGenerateContours}
                onAnalyzeWatershed={handleAnalyzeWatershed}
                onFocusTukvar3D={() => {
                  setOverlays((p) => ({ ...p, terrain3d: true, hillshade: true }));
                  flyTo(27.068, 88.258, 13.6, 56);
                }}
              />
            )}

            {activeTab === 'studio' && (
              <StudioPanel
                user={user}
                layers={studioLayers}
                activeStudioLayerIds={activeStudioLayerIds}
                onToggleStudioLayer={handleToggleStudioLayer}
                onRefreshLayers={loadStudioLayers}
                onGoToProfile={() => setActiveTab('profile')}
              />
            )}

            {activeTab === 'profile' && (
              <ProfileOfflinePanel
                user={user}
                fbUser={fbUser}
                permanentFeatures={permanentFeatures}
                isOnline={isOnline}
                installPrompt={installPrompt}
                onAuthChange={setUser}
                onJumpToCoord={(lat, lng, z) => flyTo(lat, lng, z)}
                onSelectPermanentFeature={(pf) => {
                  setSelectedPlace(null);
                  setSelectedPermanentFeature(pf);
                }}
                onStartPermanentDraw={(mode) => handleStartPermanentDraw(mode)}
              />
            )}
          </div>
        </section>
      )}

      {/* Expand button when panel collapsed on desktop */}
      {!panelOpen && (
        <button
          onClick={() => setPanelOpen(true)}
          className="hidden md:flex items-center justify-center w-8 h-12 rounded-r-xl bg-white/95 dark:bg-forest-900/95 border border-l-0 border-forest-700/15 shadow-lg absolute top-4 left-[68px] z-20 text-forest-800 dark:text-stonehill-100"
          title="Expand side panel"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      )}

      {/* FLOATING MULTILINGUAL SEARCH BAR */}
      <div
        className={`fixed top-3 z-40 right-16 md:right-auto transition-all ${
          panelOpen ? 'left-3 md:left-[416px]' : 'left-3 md:left-[92px]'
        } md:w-[340px]`}
      >
        <div className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-white/95 dark:bg-forest-900/95 backdrop-blur-md border border-forest-700/15 dark:border-forest-500/30 shadow-lg">
          <Search className="w-4 h-4 text-forest-700 dark:text-forest-300 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchOpen(true);
            }}
            placeholder={searchLang === 'ne' ? 'स्थान खोज्नुहोस् (दार्जिलिङ, तुक्वर)...' : 'Search Darjeeling, तुक्वर, Sikkim...'}
            className="flex-1 bg-transparent text-xs outline-none text-forest-950 dark:text-stonehill-50 placeholder:text-stonehill-400"
          />
          {searchQuery && (
            <button
              onClick={() => {
                setSearchQuery('');
                setSearchResults([]);
              }}
              className="p-0.5 text-stonehill-400 hover:text-stonehill-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={() => setSearchLang((l) => (l === 'en' ? 'ne' : 'en'))}
            className="px-2 py-0.5 rounded-lg bg-forest-100 dark:bg-forest-800 text-forest-900 dark:text-forest-100 text-[10px] font-bold shrink-0"
            title="Toggle English / नेपाली search priority"
          >
            {searchLang === 'en' ? 'EN' : 'ने'}
          </button>
        </div>

        {searchOpen && (matchingPermanentFeatures.length > 0 || searchResults.length > 0) && (
          <div className="mt-1.5 rounded-2xl bg-white/98 dark:bg-forest-900/98 backdrop-blur-md border border-forest-700/15 dark:border-forest-700/40 shadow-2xl overflow-hidden max-h-72 overflow-y-auto">
            {matchingPermanentFeatures.map((pf) => (
              <button
                key={`perm-${pf.id}`}
                onClick={() => {
                  setSelectedPlace(null);
                  setSelectedPermanentFeature(pf);
                  setSearchOpen(false);
                  flyTo(pf.centroidLat, pf.centroidLng, 15);
                }}
                className="w-full text-left px-3 py-2.5 bg-emerald-50/50 dark:bg-emerald-950/30 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40 border-b border-emerald-200/60 dark:border-emerald-800/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-forest-950 dark:text-stonehill-50 truncate flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: pf.color }} />
                    {pf.nameEn} {pf.nameNe && <span className="text-terracotta-600 font-normal">({pf.nameNe})</span>}
                  </span>
                  <span className="text-[9px] uppercase font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                    Permanent
                  </span>
                </div>
                <p className="text-[10px] text-stonehill-500 dark:text-forest-400 truncate">
                  {pf.featureType.toUpperCase()} · {pf.division || pf.category}
                </p>
              </button>
            ))}
            {searchResults.map((res, idx) => (
              <button
                key={`${res.lat}-${res.lng}-${idx}`}
                onClick={() => {
                  setSelectedPermanentFeature(null);
                  setSelectedPlace(res);
                  setSearchOpen(false);
                  flyTo(res.lat, res.lng, 14);
                }}
                className="w-full text-left px-3 py-2.5 hover:bg-forest-50 dark:hover:bg-forest-800 border-b border-stonehill-100 dark:border-forest-800/70 last:border-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-forest-950 dark:text-stonehill-50 truncate">
                    {res.name_en} {res.name_ne && <span className="text-terracotta-600 font-normal">({res.name_ne})</span>}
                  </span>
                  <span className="text-[9px] uppercase font-mono text-stonehill-400 shrink-0">
                    {res.source === 'pahma_db' ? 'PAHMA' : 'OSM'}
                  </span>
                </div>
                <p className="text-[10px] text-stonehill-500 dark:text-forest-400 truncate">{res.display_name || res.region}</p>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* FLOATING OWNER MAP MAKER TOOLBAR (visible ONLY to verified owner shiwathr@gmail.com) */}
      {isOwner && !isEmbed && (
        <div
          className={`fixed top-[62px] z-30 transition-all ${
            panelOpen ? 'left-3 md:left-[416px]' : 'left-3 md:left-[92px]'
          } ${searchOpen && (matchingPermanentFeatures.length > 0 || searchResults.length > 0) ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
        >
          {permDrawMode === 'none' ? (
            <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-white/95 dark:bg-forest-950/95 backdrop-blur-md border border-emerald-600/30 shadow-lg text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-emerald-700 text-white text-[10px] font-bold">
                <ShieldCheck className="w-3 h-3" /> Owner
              </span>
              <button
                onClick={() => handleStartPermanentDraw('pin')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl hover:bg-forest-100 dark:hover:bg-forest-800 text-forest-900 dark:text-stonehill-100 transition"
                title="Click map to drop a permanent Pin / Marker"
              >
                <MapPin className="w-3.5 h-3.5 text-terracotta-600" /> + Pin
              </button>
              <button
                onClick={() => handleStartPermanentDraw('line')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl hover:bg-forest-100 dark:hover:bg-forest-800 text-forest-900 dark:text-stonehill-100 transition"
                title="Click points on map to draw a permanent Line / Path"
              >
                <Minus className="w-3.5 h-3.5 text-forest-700 dark:text-forest-300" /> + Line
              </button>
              <button
                onClick={() => handleStartPermanentDraw('polygon')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl hover:bg-forest-100 dark:hover:bg-forest-800 text-forest-900 dark:text-stonehill-100 transition"
                title="Click vertices on map to draw a permanent Polygon / Area"
              >
                <Pentagon className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" /> + Polygon
              </button>
            </div>
          ) : (
            <div className="inline-flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-amber-50/98 dark:bg-forest-950/98 backdrop-blur-md border border-amber-500/60 shadow-xl text-[11px]">
              <span className="font-bold text-amber-900 dark:text-amber-200">
                {permDrawMode === 'pin'
                  ? 'Tap map to drop permanent Pin'
                  : permDrawMode === 'line'
                  ? `Line: ${permDraftCoords.length} pt${permDraftCoords.length === 1 ? '' : 's'}${
                      permDraftCoords.length >= 2 ? ` · ${formatDistance(lineDistanceM(permDraftCoords))}` : ''
                    }`
                  : `Polygon: ${permDraftCoords.length} pt${permDraftCoords.length === 1 ? '' : 's'}${
                      permDraftCoords.length >= 3
                        ? ` · ${formatArea(polygonAreaM2([...permDraftCoords, permDraftCoords[0]]))}`
                        : ''
                    }`}
              </span>
              {permDrawMode !== 'pin' && permDraftCoords.length > 0 && (
                <button
                  onClick={() => setPermDraftCoords((p) => p.slice(0, -1))}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-forest-800 border border-stonehill-300 dark:border-forest-700 font-semibold"
                >
                  <Undo2 className="w-3 h-3" /> Undo
                </button>
              )}
              {permDrawMode !== 'pin' && (
                <button
                  disabled={
                    (permDrawMode === 'line' && permDraftCoords.length < 2) ||
                    (permDrawMode === 'polygon' && permDraftCoords.length < 3)
                  }
                  onClick={handleFinishPermanentSketch}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-forest-700 hover:bg-forest-800 disabled:opacity-40 text-white font-semibold"
                >
                  <Check className="w-3 h-3" /> Finish & Save
                </button>
              )}
              <button
                onClick={handleCancelPermanentDraw}
                className="px-2 py-1 rounded-lg text-stonehill-600 dark:text-forest-300 hover:bg-stonehill-200/70 dark:hover:bg-forest-800 font-semibold"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}

      {/* TOP-RIGHT LAYER & BASEMAP CONTROL */}
      <div className="fixed top-3 right-3 z-30 flex flex-col items-end gap-2">
        <button
          onClick={() => setLayerPopover((o) => !o)}
          className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-white/95 dark:bg-forest-900/95 backdrop-blur-md border border-forest-700/15 dark:border-forest-500/30 shadow-lg text-xs font-semibold text-forest-900 dark:text-stonehill-50"
          title="Map layers & basemaps"
        >
          <Layers className="w-4 h-4 text-forest-700 dark:text-forest-300" />
          <span className="hidden sm:inline">Layers</span>
        </button>

        {layerPopover && (
          <div className="w-64 rounded-2xl bg-white/98 dark:bg-forest-900/98 backdrop-blur-md border border-forest-700/15 dark:border-forest-600/30 shadow-2xl p-3 space-y-3 text-xs">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 block mb-1.5">
                Open-Source Basemap
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'liberty', label: 'OSM Liberty' },
                  { id: 'topo', label: 'OpenTopoMap' },
                  { id: 'positron', label: 'Clean Light' },
                  { id: 'satellite', label: 'Sentinel-2 (CC-BY)' },
                ].map((b) => (
                  <button
                    key={b.id}
                    onClick={() => setBasemap(b.id as BasemapId)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-medium border transition ${
                      basemap === b.id
                        ? 'bg-forest-700 text-white border-forest-700'
                        : 'bg-stonehill-50 dark:bg-forest-950 border-stonehill-200 dark:border-forest-800'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-stonehill-200 dark:border-forest-800 space-y-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 block">
                Data Overlays
              </span>
              {[
                { key: 'places', label: 'Places & POIs' },
                { key: 'teaEstates', label: 'Tukvar Tea Garden Plots' },
                { key: 'roads', label: 'Tukvar Roads & Footpaths' },
                { key: 'rivers', label: 'Rivers & Streams' },
                { key: 'boundaries', label: 'Admin Boundaries (OSM)' },
                { key: 'hillshade', label: 'Terrarium Hillshade' },
                { key: 'terrain3d', label: '3D Terrain Relief' },
              ].map((item) => (
                <label key={item.key} className="flex items-center justify-between cursor-pointer py-0.5">
                  <span className="text-[11px] text-forest-950 dark:text-stonehill-100">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={overlays[item.key as keyof MapOverlayVisibility]}
                    onChange={() => toggleOverlay(item.key as keyof MapOverlayVisibility)}
                    className="accent-forest-700"
                  />
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* SELECTED PERMANENT FEATURE INSPECTOR */}
      {selectedPermanentFeature && (
        <div className="fixed z-30 bottom-[76px] md:bottom-10 left-3 right-3 sm:left-auto sm:right-14">
          <PermanentFeatureCard
            feature={selectedPermanentFeature}
            isOwner={isOwner}
            onClose={() => setSelectedPermanentFeature(null)}
            onNavigateTo={(pf) => {
              setWaypoints((prev) => {
                const next =
                  prev.length === 0
                    ? [
                        { lat: 27.041, lng: 88.2627, label: 'Darjeeling' },
                        { lat: pf.centroidLat, lng: pf.centroidLng, label: pf.nameEn },
                      ]
                    : [...prev, { lat: pf.centroidLat, lng: pf.centroidLng, label: pf.nameEn }];
                setTimeout(() => handleComputeRoute(next, profile), 60);
                return next;
              });
              setActiveTab('navigate');
              setPanelOpen(true);
              setSelectedPermanentFeature(null);
            }}
            onEdit={(pf) => {
              setPermError(null);
              setPendingGeom(null);
              setEditingFeature(pf);
            }}
            onDelete={handleDeletePermanentFeature}
          />
        </div>
      )}

      {/* SELECTED PLACE INSPECTOR (floating on desktop, bottom sheet on mobile) */}
      {selectedPlace && !selectedPermanentFeature && (
        <div
          className="fixed z-30 bottom-[76px] md:bottom-10 left-3 right-3 sm:left-auto sm:right-14"
        >
          <PlaceDetailCard
            place={selectedPlace}
            onClose={() => setSelectedPlace(null)}
            onNavigateTo={(p) => {
              setWaypoints((prev) => {
                const next = prev.length === 0 ? [{ lat: 27.041, lng: 88.2627, label: 'Darjeeling' }, { lat: p.lat, lng: p.lng, label: p.name_en }] : [...prev, { lat: p.lat, lng: p.lng, label: p.name_en }];
                setTimeout(() => handleComputeRoute(next, profile), 60);
                return next;
              });
              setActiveTab('navigate');
              setPanelOpen(true);
              setSelectedPlace(null);
            }}
            onSave={handleSaveLocation}
          />
        </div>
      )}

      {/* LIVE COORDINATE READOUT BAR (Desktop) */}
      <div
        className={`hidden md:flex items-center gap-3 px-3 py-1 rounded-full bg-white/90 dark:bg-forest-950/90 backdrop-blur-md border border-forest-700/15 dark:border-forest-700/40 shadow text-[10px] font-mono text-forest-900 dark:text-forest-200 fixed bottom-10 z-20 transition-all ${
          panelOpen ? 'left-[416px]' : 'left-[92px]'
        }`}
      >
        <span>{coords.lat.toFixed(5)}°N, {coords.lng.toFixed(5)}°E</span>
        <span className="text-stonehill-300 dark:text-forest-700">|</span>
        <span>Zoom {coords.zoom.toFixed(1)}</span>
        <span className="text-stonehill-300 dark:text-forest-700">|</span>
        <span className="flex items-center gap-1"><MapIcon className="w-3 h-3 text-forest-700" /> PAHMA</span>
      </div>

      {/* MOBILE BOTTOM SHEET FOR ACTIVE TOOL */}
      {!isEmbed && activeTab !== 'explore' && panelOpen && (
        <div className="md:hidden fixed left-2 right-2 bottom-[66px] max-h-[52vh] overflow-y-auto rounded-2xl bg-white/97 dark:bg-forest-900/97 backdrop-blur-md border border-forest-700/20 shadow-2xl p-4 z-30 topo-pattern">
          <div className="flex justify-end -mt-1 mb-1">
            <button onClick={() => setPanelOpen(false)} className="p-1 text-stonehill-500"><X className="w-4 h-4" /></button>
          </div>
          {activeTab === 'satellite' && (
            <SatellitePanel
              bbox={viewBbox}
              basemap={basemap}
              activeSatLayer={activeSatLayer}
              compareEnabled={compareEnabled}
              compareLayer={compareLayer}
              satOpacity={satOpacity}
              onChangeBasemap={setBasemap}
              onSelectPrimaryLayer={setActiveSatLayer}
              onSelectCompareLayer={setCompareLayer}
              onToggleCompare={setCompareEnabled}
              onChangeOpacity={setSatOpacity}
              onExportPng={handleExportPng}
            />
          )}
          {activeTab === 'navigate' && (
            <NavigatePanel
              waypoints={waypoints}
              profile={profile}
              pickMode={pickMode}
              routeData={routeData}
              activeRouteIndex={activeRouteIndex}
              loading={routeLoading}
              error={routeError}
              onChangeProfile={setProfile}
              onTogglePickWaypoint={() => {
                setPickMode('waypoint');
                setPanelOpen(false);
              }}
              onRemoveWaypoint={(idx) => setWaypoints((p) => p.filter((_, i) => i !== idx))}
              onSwapWaypoints={() => setWaypoints((p) => [...p].reverse())}
              onClearWaypoints={() => {
                setWaypoints([]);
                setRouteData(null);
              }}
              onComputeRoute={() => handleComputeRoute()}
              onSelectRouteIndex={setActiveRouteIndex}
              onSaveRoute={handleSaveRoute}
              onQuickPreset={(_, wps) => {
                setWaypoints(wps);
                handleComputeRoute(wps, profile);
              }}
            />
          )}
          {activeTab === 'gis' && (
            <GisPanel
              drawMode={drawMode}
              draftCoords={draftCoords}
              drawnFeatures={drawnFeatures}
              showBoundaries={overlays.boundaries}
              onSetDrawMode={(m) => {
                setDrawMode(m);
                setDraftCoords([]);
                setPanelOpen(false);
              }}
              onUndoDraft={() => setDraftCoords((p) => p.slice(0, -1))}
              onFinishDraft={handleFinishDraft}
              onCancelDraft={() => {
                setDraftCoords([]);
                setDrawMode('none');
              }}
              onDeleteFeature={(id) => setDrawnFeatures((p) => p.filter((f) => f.id !== id))}
              onImportFeatures={(feats) => setDrawnFeatures((p) => [...feats, ...p])}
              onToggleBoundaries={() => toggleOverlay('boundaries')}
            />
          )}
          {activeTab === 'terrain' && (
            <TerrainPanel
              overlays={overlays}
              terrainExaggeration={terrainExaggeration}
              pickMode={pickMode}
              terrainPoint={terrainPoint}
              contourStats={contourStats}
              watershedStats={watershedStats}
              loadingContours={loadingContours}
              loadingWatershed={loadingWatershed}
              terrainError={terrainError}
              onToggleOverlay={toggleOverlay}
              onChangeExaggeration={setTerrainExaggeration}
              onTogglePickTerrain={() => {
                setPickMode('terrain');
                setPanelOpen(false);
              }}
              onGenerateContours={handleGenerateContours}
              onAnalyzeWatershed={handleAnalyzeWatershed}
              onFocusTukvar3D={() => {
                setOverlays((p) => ({ ...p, terrain3d: true, hillshade: true }));
                flyTo(27.068, 88.258, 13.6, 56);
                setPanelOpen(false);
              }}
            />
          )}
          {activeTab === 'studio' && (
            <StudioPanel
              user={user}
              layers={studioLayers}
              activeStudioLayerIds={activeStudioLayerIds}
              onToggleStudioLayer={handleToggleStudioLayer}
              onRefreshLayers={loadStudioLayers}
              onGoToProfile={() => setActiveTab('profile')}
            />
          )}
          {activeTab === 'profile' && (
            <ProfileOfflinePanel
              user={user}
              fbUser={fbUser}
              permanentFeatures={permanentFeatures}
              isOnline={isOnline}
              installPrompt={installPrompt}
              onAuthChange={setUser}
              onJumpToCoord={(lat, lng, z) => {
                flyTo(lat, lng, z);
                setPanelOpen(false);
              }}
              onSelectPermanentFeature={(pf) => {
                setSelectedPlace(null);
                setSelectedPermanentFeature(pf);
                setPanelOpen(false);
              }}
              onStartPermanentDraw={(mode) => {
                handleStartPermanentDraw(mode);
                setPanelOpen(false);
              }}
            />
          )}
        </div>
      )}

      {/* MOBILE BOTTOM NAVIGATION */}
      {!isEmbed && (
        <nav className="md:hidden fixed bottom-0 left-0 right-0 h-[60px] bg-white/97 dark:bg-forest-950/97 backdrop-blur-md border-t border-forest-700/15 dark:border-forest-800 flex items-center justify-around px-1 z-40">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => {
                  if (active && id !== 'explore') setPanelOpen((o) => !o);
                  else {
                    setActiveTab(id);
                    setPanelOpen(id !== 'explore');
                  }
                }}
                className={`flex flex-col items-center gap-0.5 py-1 px-1.5 rounded-xl text-[9px] font-medium transition ${
                  active ? 'text-forest-700 dark:text-forest-300' : 'text-stonehill-500 dark:text-stonehill-400'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            );
          })}
        </nav>
      )}

      {/* PERMANENT MAP MAKER EDITOR MODAL (Owner only) */}
      {(pendingGeom || editingFeature) && (
        <MapMakerModal
          featureType={editingFeature ? editingFeature.featureType : pendingGeom!.type}
          geometry={editingFeature ? editingFeature.geometry : pendingGeom!.geometry}
          editingFeature={editingFeature}
          saving={savingPerm}
          error={permError}
          onSave={handleSavePermanentFeature}
          onCancel={() => {
            setPendingGeom(null);
            setEditingFeature(null);
            setPermError(null);
          }}
        />
      )}

      {/* BRIEF TOAST NOTIFICATION */}
      {permToast && (
        <div className="fixed bottom-[72px] md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-forest-900 text-stonehill-50 border border-emerald-500/40 shadow-2xl text-xs font-semibold flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          {permToast}
        </div>
      )}
    </div>
  );
}
