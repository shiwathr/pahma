import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import {
  ArrowUpDown,
  Bike,
  Car,
  Check,
  Footprints,
  Home,
  Layers,
  Loader2,
  LogOut,
  MapPin,
  Minus,
  Moon,
  Navigation,
  Pentagon,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  Undo2,
  User as UserIcon,
  X,
} from 'lucide-react';

import type { PlaceItem, RouteResponse, TukvarPilotData, Waypoint } from './types/pahma';
import { pahmaApi } from './lib/api';
import {
  OWNER_EMAIL,
  auth,
  isOwnerUser,
  onAuthStateChanged,
  signInWithGooglePopup,
  signOutFirebase,
  type FirebaseUser,
} from './lib/firebase';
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
import { formatArea, formatDistance, formatDuration, lineDistanceM, polygonAreaM2 } from './lib/geo';
import { PahmaLogo } from './components/PahmaLogo';
import { MapCanvas, type SimpleBasemap, type SimpleLayerVisibility } from './components/MapCanvas';
import { PlaceDetailCard } from './components/PlaceDetailCard';
import { HomestayDetailCard, type HomestayItem } from './components/HomestayDetailCard';
import { SamastyDetailCard, type SamastyItem } from './components/SamastyDetailCard';
import { PermanentFeatureCard } from './components/PermanentFeatureCard';
import { MapMakerModal } from './components/MapMakerModal';

const QUICK_PLACES = [
  { label: 'Tukvar', lat: 27.068, lng: 88.258, zoom: 13.6 },
  { label: 'Darjeeling', lat: 27.041, lng: 88.2627, zoom: 13 },
  { label: 'Kalimpong', lat: 27.0689, lng: 88.4695, zoom: 12.6 },
  { label: 'Sikkim', lat: 27.3314, lng: 88.6138, zoom: 10.6 },
  { label: 'Siliguri', lat: 26.7271, lng: 88.3953, zoom: 12.2 },
  { label: 'Dooars', lat: 26.75, lng: 88.85, zoom: 10.2 },
];

export default function App() {
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [dark, setDark] = useState(false);

  // Simple 2D basemap & layers
  const [basemap, setBasemap] = useState<SimpleBasemap>('street');
  const [layersOpen, setLayersOpen] = useState(false);
  const [layers, setLayers] = useState<SimpleLayerVisibility>({
    places: true,
    homestays: true,
    samasty: true,
    teaEstates: true,
    roads: true,
    rivers: true,
    permanent: true,
  });

  // Core map data
  const [placesGeojson, setPlacesGeojson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [homestaysGeojson, setHomestaysGeojson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [homestays, setHomestays] = useState<HomestayItem[]>([]);
  const [selectedHomestay, setSelectedHomestay] = useState<HomestayItem | null>(null);
  const [samastyGeojson, setSamastyGeojson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [samastyItems, setSamastyItems] = useState<SamastyItem[]>([]);
  const [selectedSamasty, setSelectedSamasty] = useState<SamastyItem | null>(null);
  const [pilotData, setPilotData] = useState<TukvarPilotData | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlaceItem[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState<PlaceItem | null>(null);

  // Live coordinates & camera
  const [coords, setCoords] = useState({ lat: 27.058, lng: 88.2627, zoom: 12 });
  const [flyToTarget, setFlyToTarget] = useState<{ lat: number; lng: number; zoom?: number; ts: number } | null>(null);

  // Simple Directions state
  const [dirOpen, setDirOpen] = useState(false);
  const [waypoints, setWaypoints] = useState<Waypoint[]>([]);
  const [profile, setProfile] = useState<'auto' | 'pedestrian' | 'bicycle'>('auto');
  const [pickingWaypoint, setPickingWaypoint] = useState(false);
  const [routeData, setRouteData] = useState<RouteResponse | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Account popover & Owner Google Sign-In
  const [accountOpen, setAccountOpen] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [googleFallbackUrl, setGoogleFallbackUrl] = useState<string | null>(null);
  const isOwner = isOwnerUser(fbUser);

  // Permanent Markers (Pin / Line / Polygon)
  const [permanentFeatures, setPermanentFeatures] = useState<PermanentMapFeature[]>([]);
  const [drawMode, setDrawMode] = useState<'none' | 'pin' | 'line' | 'polygon'>('none');
  const [draftCoords, setDraftCoords] = useState<number[][]>([]);
  const [pendingGeom, setPendingGeom] = useState<{ type: PermanentFeatureType; geometry: GeoJSON.Geometry } | null>(null);
  const [editingFeature, setEditingFeature] = useState<PermanentMapFeature | null>(null);
  const [selectedPermanentFeature, setSelectedPermanentFeature] = useState<PermanentMapFeature | null>(null);
  const [savingPerm, setSavingPerm] = useState(false);
  const [permError, setPermError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3000);
  }, []);

  const permanentFeaturesGeojson = useMemo(
    () => permanentFeaturesToGeojson(permanentFeatures),
    [permanentFeatures]
  );

  // Theme sync
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  // Firebase Auth listener
  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      if (u) syncSignedInUserProfile(u).catch(() => {});
    });
  }, []);

  // Real-time permanent markers subscription
  useEffect(() => {
    return subscribePermanentFeatures(
      (items) => setPermanentFeatures(items),
      () => {}
    );
  }, []);

  // Load places, regional homestays & Tukvar pilot data once
  useEffect(() => {
    pahmaApi
      .getPlaces({ limit: '500' })
      .then((res) => setPlacesGeojson(res.geojson))
      .catch(() => {});
    pahmaApi.getTukvarPilot().then(setPilotData).catch(() => {});
    fetch('/geodata/homestays.geojson?v=2')
      .then((r) => (r.ok ? r.json() : null))
      .then((fc: GeoJSON.FeatureCollection | null) => {
        if (!fc?.features) return;
        setHomestaysGeojson(fc);
        const parsed: HomestayItem[] = fc.features
          .filter((f) => f.geometry?.type === 'Point')
          .map((f) => {
            const p = f.properties || {};
            const c = (f.geometry as GeoJSON.Point).coordinates;
            return {
              id: String(p.id || ''),
              name_en: String(p.name_en || 'Homestay'),
              name_ne: p.name_ne ? String(p.name_ne) : null,
              alt_name: p.alt_name ? String(p.alt_name) : null,
              kind: (p.kind === 'homestay' || p.kind === 'chalet' ? p.kind : 'guest_house') as HomestayItem['kind'],
              region: String(p.region || 'Darjeeling'),
              address: p.address ? String(p.address) : null,
              phone: p.phone ? String(p.phone) : null,
              whatsapp: p.whatsapp ? String(p.whatsapp) : null,
              email: p.email ? String(p.email) : null,
              website: p.website ? String(p.website) : null,
              social_url: p.social_url ? String(p.social_url) : null,
              rooms: p.rooms ? String(p.rooms) : null,
              beds: p.beds ? String(p.beds) : null,
              check_in: p.check_in ? String(p.check_in) : null,
              check_out: p.check_out ? String(p.check_out) : null,
              wifi: p.wifi ? String(p.wifi) : null,
              wifi_fee: p.wifi_fee ? String(p.wifi_fee) : null,
              opening_hours: p.opening_hours ? String(p.opening_hours) : null,
              wheelchair: p.wheelchair ? String(p.wheelchair) : null,
              cuisine: p.cuisine ? String(p.cuisine) : null,
              description: p.description ? String(p.description) : null,
              note: p.note ? String(p.note) : null,
              operator: p.operator ? String(p.operator) : null,
              elevation_m: typeof p.elevation_m === 'number' ? p.elevation_m : null,
              verification_status: String(p.verification_status || 'osm_community'),
              osm_url: p.osm_url ? String(p.osm_url) : null,
              lng: Number(c[0]),
              lat: Number(c[1]),
            };
          });
        setHomestays(parsed);
      })
      .catch(() => {});
    fetch('/geodata/tukvar_samasty.geojson')
      .then((r) => (r.ok ? r.json() : null))
      .then((fc: GeoJSON.FeatureCollection | null) => {
        if (!fc?.features) return;
        setSamastyGeojson(fc);
        const parsed: SamastyItem[] = fc.features.map((f) => {
          const p = f.properties || {};
          return {
            id: String(p.id || ''),
            name_en: String(p.name_en || 'Unnamed'),
            name_ne: p.name_ne ? String(p.name_ne) : null,
            folder: String(p.folder || 'Tukvar Samasty'),
            group: (p.group || 'marker') as SamastyItem['group'],
            color: String(p.color || '#155E43'),
            area_m2: Number(p.area_m2 || 0),
            distance_m: Number(p.distance_m || 0),
            centroid_lat: Number(p.centroid_lat || 27.08),
            centroid_lng: Number(p.centroid_lng || 88.26),
            mapped_date: p.mapped_date ? String(p.mapped_date) : null,
            geom_type: f.geometry?.type || 'Point',
          };
        });
        setSamastyItems(parsed);
      })
      .catch(() => {});
  }, []);

  // Keep selected permanent marker in sync after live edit/delete
  useEffect(() => {
    if (!selectedPermanentFeature) return;
    const latest = permanentFeatures.find((f) => f.id === selectedPermanentFeature.id);
    if (!latest) setSelectedPermanentFeature(null);
    else if (latest !== selectedPermanentFeature) setSelectedPermanentFeature(latest);
  }, [permanentFeatures, selectedPermanentFeature]);

  // Debounced multilingual search
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      pahmaApi
        .search(q, 'en')
        .then((res) => setSearchResults(res.results || []))
        .catch(() => setSearchResults([]));
    }, 240);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const matchingPermanent = useMemo(() => {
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
      .slice(0, 5);
  }, [permanentFeatures, searchQuery]);

  const matchingSamasty = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return samastyItems
      .filter(
        (s) =>
          !s.name_en.toLowerCase().startsWith('marker ') &&
          (s.name_en.toLowerCase().includes(q) ||
            (s.name_ne || '').toLowerCase().includes(q) ||
            s.folder.toLowerCase().includes(q))
      )
      .slice(0, 5);
  }, [samastyItems, searchQuery]);

  const matchingHomestays = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return homestays
      .filter(
        (h) =>
          h.name_en.toLowerCase().includes(q) ||
          (h.name_ne || '').toLowerCase().includes(q) ||
          (h.alt_name || '').toLowerCase().includes(q) ||
          (h.operator || '').toLowerCase().includes(q) ||
          h.region.toLowerCase().includes(q) ||
          (h.address || '').toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [homestays, searchQuery]);

  const flyTo = useCallback((lat: number, lng: number, zoom = 14) => {
    setFlyToTarget({ lat, lng, zoom, ts: Date.now() });
  }, []);

  // Compute simple route
  const computeRoute = useCallback(
    async (overrideWps?: Waypoint[], overrideProfile?: 'auto' | 'pedestrian' | 'bicycle') => {
      const wps = overrideWps || waypoints;
      const prof = overrideProfile || profile;
      if (wps.length < 2) return;
      setRouteLoading(true);
      setRouteError(null);
      try {
        const res = await pahmaApi.computeRoute(wps, prof, 0);
        setRouteData(res);
        const line = res.routes?.[0]?.geojson?.geometry?.coordinates;
        if (line && line.length > 1 && mapRef.current) {
          const bounds = new maplibregl.LngLatBounds();
          line.forEach((c: number[]) => bounds.extend([c[0], c[1]]));
          mapRef.current.fitBounds(bounds, { padding: { top: 100, bottom: 90, left: 60, right: 60 }, duration: 750 });
        }
      } catch (err: any) {
        setRouteError(err?.message || 'Route unavailable');
      } finally {
        setRouteLoading(false);
      }
    },
    [waypoints, profile]
  );

  // Navigate to a place/marker
  const navigateToCoords = useCallback(
    (lat: number, lng: number, label: string) => {
      const next: Waypoint[] =
        waypoints.length === 0
          ? [{ lat: 27.041, lng: 88.2627, label: 'Darjeeling' }, { lat, lng, label }]
          : [waypoints[0], { lat, lng, label }];
      setWaypoints(next);
      setDirOpen(true);
      setSelectedPlace(null);
      setSelectedHomestay(null);
      setSelectedPermanentFeature(null);
      setTimeout(() => computeRoute(next, profile), 40);
    },
    [waypoints, computeRoute, profile]
  );

  // Map click handler
  const handleMapClick = useCallback(
    (lat: number, lng: number) => {
      setLayersOpen(false);
      setAccountOpen(false);

      if (drawMode === 'pin' && isOwner) {
        setPendingGeom({ type: 'pin', geometry: { type: 'Point', coordinates: [lng, lat] } });
        setDrawMode('none');
        setDraftCoords([]);
        return;
      }
      if ((drawMode === 'line' || drawMode === 'polygon') && isOwner) {
        setDraftCoords((prev) => [...prev, [lng, lat]]);
        return;
      }
      if (pickingWaypoint) {
        const label = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
        const next = waypoints.length >= 2 ? [{ lat, lng, label }] : [...waypoints, { lat, lng, label }];
        setWaypoints(next);
        setPickingWaypoint(false);
        if (next.length === 2) computeRoute(next, profile);
        pahmaApi
          .reverse(lat, lng, 'en')
          .then((rev) => {
            if (rev.name_en) {
              setWaypoints((prev) =>
                prev.map((w) => (w.lat === lat && w.lng === lng ? { ...w, label: rev.name_en } : w))
              );
            }
          })
          .catch(() => {});
        return;
      }
      setSearchOpen(false);
    },
    [drawMode, isOwner, pickingWaypoint, waypoints, computeRoute, profile]
  );

  // Owner marker actions
  const startDraw = useCallback(
    (mode: 'pin' | 'line' | 'polygon') => {
      if (!isOwner) return;
      setPickingWaypoint(false);
      setAccountOpen(false);
      setLayersOpen(false);
      setSelectedPlace(null);
      setSelectedPermanentFeature(null);
      setEditingFeature(null);
      setPendingGeom(null);
      setPermError(null);
      setDraftCoords([]);
      setDrawMode(mode);
    },
    [isOwner]
  );

  const finishSketch = useCallback(() => {
    if (drawMode === 'line' && draftCoords.length >= 2) {
      setPendingGeom({ type: 'line', geometry: { type: 'LineString', coordinates: draftCoords } });
      setDrawMode('none');
      setDraftCoords([]);
    } else if (drawMode === 'polygon' && draftCoords.length >= 3) {
      setPendingGeom({
        type: 'polygon',
        geometry: { type: 'Polygon', coordinates: [[...draftCoords, draftCoords[0]]] },
      });
      setDrawMode('none');
      setDraftCoords([]);
    }
  }, [drawMode, draftCoords]);

  const handleSavePermanent = useCallback(
    async (data: MapFeatureInput) => {
      setSavingPerm(true);
      setPermError(null);
      try {
        if (editingFeature) {
          await updatePermanentFeature(editingFeature.id, data);
          showToast(`Updated "${data.nameEn}"`);
        } else {
          await createPermanentFeature(data);
          showToast(`Saved "${data.nameEn}" permanently`);
        }
        setPendingGeom(null);
        setEditingFeature(null);
      } catch (err: any) {
        let msg = err?.message || 'Save failed';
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

  const handleDeletePermanent = useCallback(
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

  const activeRoute = routeData?.routes?.[0];
  const hasDropdown =
    searchOpen &&
    (matchingPermanent.length > 0 ||
      matchingSamasty.length > 0 ||
      matchingHomestays.length > 0 ||
      searchResults.length > 0);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-stonehill-100 dark:bg-forest-950 text-stonehill-900 dark:text-stonehill-100">
      {/* FULL-SCREEN FLAT 2D MAP */}
      <div className="absolute inset-0 z-0">
        <MapCanvas
          basemap={basemap}
          layers={layers}
          placesGeojson={placesGeojson}
          homestaysGeojson={homestaysGeojson}
          samastyGeojson={samastyGeojson}
          permanentFeaturesGeojson={permanentFeaturesGeojson}
          pilotData={pilotData}
          routeData={routeData}
          waypoints={waypoints}
          drawMode={drawMode}
          draftCoords={draftCoords}
          pickMode={pickingWaypoint}
          flyToTarget={flyToTarget}
          onMapClick={handleMapClick}
          onSelectPlace={(p) => {
            setSelectedPermanentFeature(null);
            setSelectedHomestay(null);
            setSelectedSamasty(null);
            setSelectedPlace(p);
            flyTo(p.lat, p.lng, Math.max(coords.zoom, 14));
          }}
          onSelectHomestay={(id) => {
            const hs = homestays.find((h) => h.id === id);
            if (hs) {
              setSelectedPlace(null);
              setSelectedPermanentFeature(null);
              setSelectedSamasty(null);
              setSelectedHomestay(hs);
              flyTo(hs.lat, hs.lng, Math.max(coords.zoom, 14.5));
            }
          }}
          onSelectSamasty={(id) => {
            const sm = samastyItems.find((s) => s.id === id);
            if (sm) {
              setSelectedPlace(null);
              setSelectedHomestay(null);
              setSelectedPermanentFeature(null);
              setSelectedSamasty(sm);
              flyTo(sm.centroid_lat, sm.centroid_lng, Math.max(coords.zoom, 13.2));
            }
          }}
          onSelectPermanentFeature={(id) => {
            const found = permanentFeatures.find((f) => f.id === id);
            if (found) {
              setSelectedPlace(null);
              setSelectedHomestay(null);
              setSelectedSamasty(null);
              setSelectedPermanentFeature(found);
              flyTo(found.centroidLat, found.centroidLng, Math.max(coords.zoom, 14.5));
            }
          }}
          onCoordsMove={(lat, lng, zoom) => setCoords({ lat, lng, zoom })}
          mapRefOut={mapRef}
        />
      </div>

      {/* TOP-LEFT: SEARCH BAR + DIRECTIONS + QUICK PLACES */}
      <div className="fixed top-3 left-3 right-[124px] sm:right-auto sm:w-[390px] z-30 flex flex-col gap-2">
        <div className="flex items-center gap-2 px-2.5 py-2 rounded-2xl bg-white/95 dark:bg-forest-900/95 backdrop-blur-md border border-forest-700/15 dark:border-forest-600/30 shadow-lg">
          <button
            onClick={() => flyTo(27.058, 88.2627, 12)}
            title="PAHMA — Pahadi Manchitra"
            className="shrink-0"
          >
            <PahmaLogo compact />
          </button>
          <Search className="w-4 h-4 text-stonehill-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchOpen(true);
            }}
            placeholder="Search places (Darjeeling, तुक्वर)..."
            className="flex-1 min-w-0 bg-transparent text-sm sm:text-xs outline-none text-forest-950 dark:text-stonehill-50 placeholder:text-stonehill-400"
          />
          {searchQuery && (
            <button
              onClick={() => {
                setSearchQuery('');
                setSearchResults([]);
              }}
              className="p-1 text-stonehill-400 hover:text-stonehill-700 dark:hover:text-stonehill-200"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={() => {
              setDirOpen((o) => !o);
              setSearchOpen(false);
            }}
            className={`p-2 rounded-xl transition shrink-0 ${
              dirOpen
                ? 'bg-forest-700 text-white'
                : 'bg-forest-50 dark:bg-forest-800 text-forest-800 dark:text-forest-200 hover:bg-forest-100'
            }`}
            title="Directions"
            aria-label="Directions"
          >
            <Navigation className="w-4 h-4" />
          </button>
        </div>

        {/* Search Results Dropdown */}
        {hasDropdown && (
          <div className="rounded-2xl bg-white/98 dark:bg-forest-900/98 backdrop-blur-md border border-forest-700/15 dark:border-forest-700/40 shadow-2xl overflow-hidden max-h-72 overflow-y-auto">
            {matchingPermanent.map((pf) => (
              <button
                key={`perm-${pf.id}`}
                onClick={() => {
                  setSelectedPlace(null);
                  setSelectedHomestay(null);
                  setSelectedPermanentFeature(pf);
                  setSearchOpen(false);
                  flyTo(pf.centroidLat, pf.centroidLng, 15);
                }}
                className="w-full text-left px-3.5 py-2.5 bg-emerald-50/50 dark:bg-emerald-950/30 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40 border-b border-emerald-200/60 dark:border-emerald-800/50 flex items-center gap-2.5"
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: pf.color }} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-forest-950 dark:text-stonehill-50 truncate">
                    {pf.nameEn} {pf.nameNe && <span className="text-terracotta-600 font-normal">({pf.nameNe})</span>}
                  </p>
                  <p className="text-[10px] text-emerald-700 dark:text-emerald-300 truncate">
                    Saved {pf.featureType} · {pf.division || pf.category}
                  </p>
                </div>
              </button>
            ))}
            {matchingSamasty.map((s) => (
              <button
                key={`sam-${s.id}`}
                onClick={() => {
                  setSelectedPlace(null);
                  setSelectedPermanentFeature(null);
                  setSelectedHomestay(null);
                  setSelectedSamasty(s);
                  setSearchOpen(false);
                  flyTo(s.centroid_lat, s.centroid_lng, 13.5);
                }}
                className="w-full text-left px-3.5 py-2.5 bg-forest-50/40 dark:bg-forest-950/40 hover:bg-forest-100/70 dark:hover:bg-forest-800 border-b border-stonehill-100 dark:border-forest-800/70 flex items-center gap-2.5"
              >
                <span className="w-3 h-3 rounded-sm shrink-0 border border-white shadow-sm" style={{ backgroundColor: s.color }} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-forest-950 dark:text-stonehill-50 truncate">
                    {s.name_en} {s.name_ne && <span className="text-terracotta-600 font-normal">({s.name_ne})</span>}
                  </p>
                  <p className="text-[10px] text-stonehill-500 dark:text-forest-400 truncate">
                    Tukvar Samasty · {s.folder}
                    {s.area_m2 > 0 ? ` · ${formatArea(s.area_m2)}` : s.distance_m > 0 ? ` · ${formatDistance(s.distance_m)}` : ''}
                  </p>
                </div>
              </button>
            ))}
            {matchingHomestays.map((h) => (
              <button
                key={`hs-${h.id}`}
                onClick={() => {
                  setSelectedPlace(null);
                  setSelectedPermanentFeature(null);
                  setSelectedHomestay(h);
                  setSearchOpen(false);
                  flyTo(h.lat, h.lng, 15);
                }}
                className="w-full text-left px-3.5 py-2.5 hover:bg-amber-50/70 dark:hover:bg-forest-800 border-b border-stonehill-100 dark:border-forest-800/70 flex items-center gap-2.5"
              >
                <span
                  className="w-6 h-6 rounded-full flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: h.kind === 'homestay' ? '#B85D3B' : '#1E5B45' }}
                >
                  <Home className="w-3 h-3" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-forest-950 dark:text-stonehill-50 truncate">
                    {h.name_en} {h.name_ne && <span className="text-terracotta-600 font-normal">({h.name_ne})</span>}
                  </p>
                  <p className="text-[10px] text-stonehill-500 dark:text-forest-400 truncate">
                    {h.kind === 'homestay' ? 'Homestay' : 'Guest House'} · {h.region}
                    {h.elevation_m != null ? ` · ${h.elevation_m.toLocaleString()} m` : ''}
                    {h.phone ? ' · Contact ✓' : ''}
                    {h.address ? ` · ${h.address}` : ''}
                  </p>
                </div>
              </button>
            ))}
            {searchResults.map((res, idx) => (
              <button
                key={`${res.lat}-${res.lng}-${idx}`}
                onClick={() => {
                  setSelectedPermanentFeature(null);
                  setSelectedHomestay(null);
                  setSelectedPlace(res);
                  setSearchOpen(false);
                  flyTo(res.lat, res.lng, 14);
                }}
                className="w-full text-left px-3.5 py-2.5 hover:bg-forest-50 dark:hover:bg-forest-800 border-b border-stonehill-100 dark:border-forest-800/70 last:border-0"
              >
                <p className="text-xs font-semibold text-forest-950 dark:text-stonehill-50 truncate">
                  {res.name_en} {res.name_ne && <span className="text-terracotta-600 font-normal">({res.name_ne})</span>}
                </p>
                <p className="text-[10px] text-stonehill-500 dark:text-forest-400 truncate">
                  {res.display_name || res.region}
                </p>
              </button>
            ))}
          </div>
        )}

        {/* Simple Directions Card */}
        {dirOpen && !hasDropdown && (
          <div className="rounded-2xl bg-white/97 dark:bg-forest-900/97 backdrop-blur-md border border-forest-700/15 dark:border-forest-600/30 shadow-2xl p-3.5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex gap-1">
                {(
                  [
                    { id: 'auto', label: 'Drive', icon: Car },
                    { id: 'pedestrian', label: 'Walk', icon: Footprints },
                    { id: 'bicycle', label: 'Bike', icon: Bike },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => {
                      setProfile(id);
                      if (waypoints.length >= 2) computeRoute(waypoints, id);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition ${
                      profile === id
                        ? 'bg-forest-700 text-white'
                        : 'bg-stonehill-100 dark:bg-forest-800 text-stonehill-700 dark:text-forest-200 hover:bg-stonehill-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" /> {label}
                  </button>
                ))}
              </div>
              <button
                onClick={() => setDirOpen(false)}
                className="p-1 rounded-lg text-stonehill-500 hover:bg-stonehill-200/70 dark:hover:bg-forest-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Waypoints */}
            <div className="space-y-1.5">
              {waypoints.length === 0 ? (
                <p className="text-[11px] text-stonehill-500 dark:text-forest-300">
                  Tap <strong>Pick on map</strong> to set Start (A) and Destination (B), or try the preset below.
                </p>
              ) : (
                waypoints.map((wp, i) => (
                  <div
                    key={`${i}-${wp.lat}-${wp.lng}`}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-stonehill-100 dark:bg-forest-950/70 border border-stonehill-200 dark:border-forest-800"
                  >
                    <span
                      className="w-5 h-5 rounded-full text-[10px] font-bold text-white flex items-center justify-center shrink-0"
                      style={{ backgroundColor: i === 0 ? '#155E43' : '#B85D3B' }}
                    >
                      {String.fromCharCode(65 + i)}
                    </span>
                    <span className="flex-1 truncate font-medium text-forest-950 dark:text-stonehill-100">
                      {wp.label}
                    </span>
                    <button
                      onClick={() => {
                        const next = waypoints.filter((_, idx) => idx !== i);
                        setWaypoints(next);
                        if (next.length < 2) setRouteData(null);
                      }}
                      className="p-0.5 text-stonehill-400 hover:text-rose-500"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Actions */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => {
                  setDrawMode('none');
                  setPickingWaypoint((p) => !p);
                }}
                className={`flex-1 py-2 rounded-xl text-[11px] font-semibold border transition ${
                  pickingWaypoint
                    ? 'bg-amber-100 border-amber-500 text-amber-900'
                    : 'bg-white dark:bg-forest-950 border-stonehill-300 dark:border-forest-700 hover:border-forest-600'
                }`}
              >
                {pickingWaypoint
                  ? `Tap map for point ${waypoints.length === 0 ? 'A' : 'B'}...`
                  : waypoints.length === 0
                  ? 'Pick start (A)'
                  : waypoints.length === 1
                  ? 'Pick destination (B)'
                  : 'Re-pick on map'}
              </button>
              {waypoints.length === 2 && (
                <button
                  onClick={() => {
                    const rev = [...waypoints].reverse();
                    setWaypoints(rev);
                    computeRoute(rev, profile);
                  }}
                  className="p-2 rounded-xl bg-stonehill-100 hover:bg-stonehill-200 dark:bg-forest-800"
                  title="Swap start and destination"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                </button>
              )}
              {(waypoints.length > 0 || routeData) && (
                <button
                  onClick={() => {
                    setWaypoints([]);
                    setRouteData(null);
                    setRouteError(null);
                    setPickingWaypoint(false);
                  }}
                  className="p-2 rounded-xl bg-stonehill-100 hover:bg-rose-100 text-stonehill-600 hover:text-rose-600 dark:bg-forest-800"
                  title="Clear route"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {waypoints.length === 0 && (
              <button
                onClick={() => {
                  const preset: Waypoint[] = [
                    { lat: 27.041, lng: 88.2627, label: 'Darjeeling' },
                    { lat: 27.086, lng: 88.2584, label: 'Tukvar Valley' },
                  ];
                  setWaypoints(preset);
                  computeRoute(preset, profile);
                }}
                className="w-full py-1.5 rounded-xl bg-forest-50 dark:bg-forest-800 text-forest-800 dark:text-forest-200 hover:bg-forest-100 text-[11px] font-semibold"
              >
                Try: Darjeeling → Tukvar Valley
              </button>
            )}

            {routeLoading && (
              <div className="flex items-center gap-2 text-[11px] text-forest-700 dark:text-forest-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Finding route...
              </div>
            )}
            {routeError && (
              <p className="text-[11px] text-rose-600 dark:text-rose-300">{routeError}</p>
            )}
            {activeRoute && !routeLoading && (
              <div className="p-3 rounded-xl bg-forest-800 text-white flex items-center justify-between">
                <div>
                  <p className="text-lg font-bold leading-none">{formatDuration(activeRoute.duration_s)}</p>
                  <p className="text-[11px] text-forest-200 mt-1">{formatDistance(activeRoute.distance_m)}</p>
                </div>
                <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-forest-950/50 text-forest-200">
                  {routeData?.engine || 'Valhalla'}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Subtle Quick-Jump Region Pills */}
        {!hasDropdown && !dirOpen && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              onClick={() => setLayers((prev) => ({ ...prev, homestays: !prev.homestays }))}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full backdrop-blur-md border shadow-sm text-[11px] font-semibold transition whitespace-nowrap shrink-0 ${
                layers.homestays
                  ? 'bg-[#B85D3B] border-[#9C4A2C] text-white'
                  : 'bg-white/92 dark:bg-forest-900/92 border-forest-700/15 text-forest-900 dark:text-stonehill-100'
              }`}
              title="Toggle homestay pins on map"
            >
              <Home className="w-3 h-3" />
              Stays{homestays.length > 0 ? ` (${homestays.length})` : ''}
            </button>
            <button
              onClick={() => {
                setLayers((prev) => {
                  const next = !prev.samasty;
                  if (next) flyTo(27.088, 88.268, 12.6);
                  return { ...prev, samasty: next };
                });
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full backdrop-blur-md border shadow-sm text-[11px] font-semibold transition whitespace-nowrap shrink-0 ${
                layers.samasty
                  ? 'bg-forest-700 border-forest-800 text-white'
                  : 'bg-white/92 dark:bg-forest-900/92 border-forest-700/15 text-forest-900 dark:text-stonehill-100'
              }`}
              title="Toggle Tukvar Samasty boundaries & roads"
            >
              Samasty{samastyItems.length > 0 ? ` (${samastyItems.length})` : ''}
            </button>
            {QUICK_PLACES.map((p) => (
              <button
                key={p.label}
                onClick={() => flyTo(p.lat, p.lng, p.zoom)}
                className="px-2.5 py-1 rounded-full bg-white/92 dark:bg-forest-900/92 backdrop-blur-md border border-forest-700/15 dark:border-forest-700/40 shadow-sm text-[11px] font-semibold text-forest-900 dark:text-stonehill-100 hover:bg-forest-700 hover:text-white transition whitespace-nowrap shrink-0"
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TOP-RIGHT: LAYERS, THEME & ACCOUNT */}
      <div className="fixed top-3 right-3 z-30 flex items-start gap-1.5">
        <div className="relative">
          <button
            onClick={() => {
              setLayersOpen((o) => !o);
              setAccountOpen(false);
            }}
            className="p-2.5 rounded-2xl bg-white/95 dark:bg-forest-900/95 backdrop-blur-md border border-forest-700/15 dark:border-forest-600/30 shadow-lg text-forest-900 dark:text-stonehill-50 hover:bg-forest-50 dark:hover:bg-forest-800"
            title="Map style & layers"
            aria-label="Map style and layers"
          >
            <Layers className="w-4 h-4" />
          </button>

          {layersOpen && (
            <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-white/98 dark:bg-forest-900/98 backdrop-blur-md border border-forest-700/15 dark:border-forest-600/30 shadow-2xl p-3 space-y-3 text-xs">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 block mb-1.5">
                  Map View
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'street', label: 'Street' },
                      { id: 'topo', label: 'Topo' },
                      { id: 'satellite', label: 'Satellite' },
                    ] as const
                  ).map((b) => (
                    <button
                      key={b.id}
                      onClick={() => setBasemap(b.id)}
                      className={`py-1.5 rounded-lg text-[11px] font-semibold border transition ${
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
                  Show on Map
                </span>
                {(
                  [
                    { key: 'homestays', label: `Homestays (${homestays.length})` },
                    { key: 'samasty', label: `Tukvar Samasty (${samastyItems.length})` },
                    { key: 'places', label: 'Places' },
                    { key: 'permanent', label: 'Permanent Markers' },
                    { key: 'roads', label: 'Roads & Paths' },
                    { key: 'rivers', label: 'Rivers & Streams' },
                    { key: 'teaEstates', label: 'Tea Plots' },
                  ] as const
                ).map((item) => (
                  <label key={item.key} className="flex items-center justify-between cursor-pointer py-0.5">
                    <span className="text-[11px]">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={layers[item.key]}
                      onChange={() => setLayers((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                      className="accent-forest-700"
                    />
                  </label>
                ))}
                <div className="pt-1.5 border-t border-stonehill-100 dark:border-forest-800/70 flex items-center gap-3 text-[10px] text-stonehill-500 dark:text-forest-300">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#B85D3B]" /> Homestay
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#1E5B45]" /> Guest House
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        <button
          onClick={() => setDark((d) => !d)}
          className="p-2.5 rounded-2xl bg-white/95 dark:bg-forest-900/95 backdrop-blur-md border border-forest-700/15 dark:border-forest-600/30 shadow-lg text-forest-900 dark:text-stonehill-50 hover:bg-forest-50 dark:hover:bg-forest-800"
          title={dark ? 'Light mode' : 'Dark mode'}
          aria-label="Toggle theme"
        >
          {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="relative">
          <button
            onClick={() => {
              setAccountOpen((o) => !o);
              setLayersOpen(false);
            }}
            className={`p-2.5 rounded-2xl backdrop-blur-md border shadow-lg transition ${
              isOwner
                ? 'bg-emerald-700 border-emerald-600 text-white'
                : 'bg-white/95 dark:bg-forest-900/95 border-forest-700/15 dark:border-forest-600/30 text-forest-900 dark:text-stonehill-50 hover:bg-forest-50 dark:hover:bg-forest-800'
            }`}
            title={fbUser ? fbUser.email || 'Account' : 'Owner Sign In'}
            aria-label="Account"
          >
            {isOwner ? <ShieldCheck className="w-4 h-4" /> : <UserIcon className="w-4 h-4" />}
          </button>

          {accountOpen && (
            <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-white/98 dark:bg-forest-900/98 backdrop-blur-md border border-forest-700/15 dark:border-forest-600/30 shadow-2xl p-3.5 space-y-3 text-xs">
              {fbUser ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-forest-950 dark:text-stonehill-50 truncate">
                        {fbUser.displayName || 'PAHMA Account'}
                      </p>
                      <p className="text-[10px] text-stonehill-500 dark:text-forest-300 truncate">{fbUser.email}</p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] uppercase font-bold shrink-0 ${
                        isOwner ? 'bg-emerald-700 text-white' : 'bg-stonehill-200 text-stonehill-700'
                      }`}
                    >
                      {isOwner ? 'Owner' : 'Viewer'}
                    </span>
                  </div>

                  {isOwner && (
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        onClick={() => startDraw('pin')}
                        className="py-1.5 rounded-lg bg-forest-700 hover:bg-forest-800 text-white text-[11px] font-semibold"
                      >
                        + Pin
                      </button>
                      <button
                        onClick={() => startDraw('line')}
                        className="py-1.5 rounded-lg bg-forest-700 hover:bg-forest-800 text-white text-[11px] font-semibold"
                      >
                        + Line
                      </button>
                      <button
                        onClick={() => startDraw('polygon')}
                        className="py-1.5 rounded-lg bg-forest-700 hover:bg-forest-800 text-white text-[11px] font-semibold"
                      >
                        + Polygon
                      </button>
                    </div>
                  )}

                  {permanentFeatures.length > 0 && (
                    <div className="pt-2 border-t border-stonehill-200 dark:border-forest-800 space-y-1 max-h-40 overflow-y-auto">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 block">
                        Saved Markers ({permanentFeatures.length})
                      </span>
                      {permanentFeatures.map((pf) => (
                        <button
                          key={pf.id}
                          onClick={() => {
                            setSelectedPlace(null);
                            setSelectedPermanentFeature(pf);
                            setAccountOpen(false);
                            flyTo(pf.centroidLat, pf.centroidLng, 15);
                          }}
                          className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-forest-50 dark:hover:bg-forest-800 flex items-center gap-2"
                        >
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: pf.color }} />
                          <span className="truncate font-medium">{pf.nameEn}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    onClick={() => signOutFirebase()}
                    className="w-full py-1.5 rounded-xl bg-stonehill-100 hover:bg-stonehill-200 dark:bg-forest-800 text-[11px] font-semibold flex items-center justify-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Sign Out
                  </button>
                </>
              ) : (
                <>
                  <div>
                    <p className="font-bold text-forest-950 dark:text-stonehill-50">Owner Sign In</p>
                    <p className="text-[11px] text-stonehill-500 dark:text-forest-300 mt-0.5 leading-snug">
                      Sign in with Google{OWNER_EMAIL ? ` (${OWNER_EMAIL})` : ''} to add permanent Pins, Lines, and Polygons.
                    </p>
                  </div>
                  <button
                    disabled={googleBusy}
                    onClick={async () => {
                      setGoogleBusy(true);
                      setAuthErr(null);
                      setGoogleFallbackUrl(null);
                      const res = await signInWithGooglePopup();
                      if (res.error) setAuthErr(res.error);
                      if (res.needsExternalBrowser && res.standaloneUrl) setGoogleFallbackUrl(res.standaloneUrl);
                      setGoogleBusy(false);
                    }}
                    className="w-full py-2.5 rounded-xl bg-white hover:bg-stonehill-50 dark:bg-forest-950 dark:hover:bg-forest-800 text-forest-950 dark:text-stonehill-50 border border-stonehill-300 dark:border-forest-600 font-semibold text-xs flex items-center justify-center gap-2 shadow-sm"
                  >
                    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                    </svg>
                    {googleBusy ? 'Signing in...' : 'Continue with Google'}
                  </button>
                  {authErr && <p className="text-[11px] text-rose-600 dark:text-rose-300">{authErr}</p>}
                  {googleFallbackUrl && (
                    <a
                      href={googleFallbackUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-center py-1.5 rounded-lg bg-forest-700 text-white text-[11px] font-semibold"
                    >
                      Open in Browser to Sign In
                    </a>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM-CENTER: OWNER MAP MAKER BAR (visible ONLY when owner is signed in) */}
      {isOwner && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30">
          {drawMode === 'none' ? (
            <div className="inline-flex items-center gap-1 p-1.5 rounded-2xl bg-white/97 dark:bg-forest-950/97 backdrop-blur-md border border-emerald-600/30 shadow-xl text-xs font-semibold">
              <button
                onClick={() => startDraw('pin')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl hover:bg-forest-100 dark:hover:bg-forest-800 text-forest-950 dark:text-stonehill-50 transition"
              >
                <MapPin className="w-3.5 h-3.5 text-terracotta-600" /> Pin
              </button>
              <button
                onClick={() => startDraw('line')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl hover:bg-forest-100 dark:hover:bg-forest-800 text-forest-950 dark:text-stonehill-50 transition"
              >
                <Minus className="w-3.5 h-3.5 text-forest-700 dark:text-forest-300" /> Line
              </button>
              <button
                onClick={() => startDraw('polygon')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl hover:bg-forest-100 dark:hover:bg-forest-800 text-forest-950 dark:text-stonehill-50 transition"
              >
                <Pentagon className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" /> Polygon
              </button>
            </div>
          ) : (
            <div className="inline-flex flex-wrap items-center justify-center gap-1.5 px-3 py-2 rounded-2xl bg-amber-50/98 dark:bg-forest-950/98 backdrop-blur-md border border-amber-500/60 shadow-2xl text-xs">
              <span className="font-bold text-amber-900 dark:text-amber-200 whitespace-nowrap">
                {drawMode === 'pin'
                  ? 'Tap map to place Pin'
                  : drawMode === 'line'
                  ? `${draftCoords.length} pt${draftCoords.length === 1 ? '' : 's'}${
                      draftCoords.length >= 2 ? ` · ${formatDistance(lineDistanceM(draftCoords))}` : ''
                    }`
                  : `${draftCoords.length} pt${draftCoords.length === 1 ? '' : 's'}${
                      draftCoords.length >= 3
                        ? ` · ${formatArea(polygonAreaM2([...draftCoords, draftCoords[0]]))}`
                        : ''
                    }`}
              </span>
              {drawMode !== 'pin' && draftCoords.length > 0 && (
                <button
                  onClick={() => setDraftCoords((p) => p.slice(0, -1))}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-forest-800 border border-stonehill-300 dark:border-forest-700 font-semibold"
                >
                  <Undo2 className="w-3 h-3" /> Undo
                </button>
              )}
              {drawMode !== 'pin' && (
                <button
                  disabled={
                    (drawMode === 'line' && draftCoords.length < 2) ||
                    (drawMode === 'polygon' && draftCoords.length < 3)
                  }
                  onClick={finishSketch}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-forest-700 hover:bg-forest-800 disabled:opacity-40 text-white font-semibold"
                >
                  <Check className="w-3 h-3" /> Save
                </button>
              )}
              <button
                onClick={() => {
                  setDrawMode('none');
                  setDraftCoords([]);
                }}
                className="px-2 py-1 rounded-lg text-stonehill-600 dark:text-forest-300 hover:bg-stonehill-200/70 dark:hover:bg-forest-800 font-semibold"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}

      {/* SELECTED PERMANENT MARKER CARD */}
      {selectedPermanentFeature && (
        <div className="fixed z-30 bottom-16 sm:bottom-6 left-3 right-3 sm:left-3 sm:right-auto">
          <PermanentFeatureCard
            feature={selectedPermanentFeature}
            isOwner={isOwner}
            onClose={() => setSelectedPermanentFeature(null)}
            onNavigateTo={(pf) => navigateToCoords(pf.centroidLat, pf.centroidLng, pf.nameEn)}
            onEdit={(pf) => {
              setPermError(null);
              setPendingGeom(null);
              setEditingFeature(pf);
            }}
            onDelete={handleDeletePermanent}
          />
        </div>
      )}

      {/* SELECTED HOMESTAY CARD */}
      {selectedHomestay && !selectedPermanentFeature && (
        <div className="fixed z-30 bottom-16 sm:bottom-6 left-3 right-3 sm:left-3 sm:right-auto">
          <HomestayDetailCard
            homestay={selectedHomestay}
            onClose={() => setSelectedHomestay(null)}
            onNavigateTo={(h) => {
              setSelectedHomestay(null);
              navigateToCoords(h.lat, h.lng, h.name_en);
            }}
          />
        </div>
      )}

      {/* SELECTED TUKVAR SAMASTY CARD */}
      {selectedSamasty && !selectedPermanentFeature && !selectedHomestay && (
        <div className="fixed z-30 bottom-16 sm:bottom-6 left-3 right-3 sm:left-3 sm:right-auto">
          <SamastyDetailCard
            item={selectedSamasty}
            onClose={() => setSelectedSamasty(null)}
            onNavigateTo={(s) => {
              setSelectedSamasty(null);
              navigateToCoords(s.centroid_lat, s.centroid_lng, s.name_en);
            }}
          />
        </div>
      )}

      {/* SELECTED PLACE CARD */}
      {selectedPlace && !selectedPermanentFeature && !selectedHomestay && !selectedSamasty && (
        <div className="fixed z-30 bottom-16 sm:bottom-6 left-3 right-3 sm:left-3 sm:right-auto">
          <PlaceDetailCard
            place={selectedPlace}
            onClose={() => setSelectedPlace(null)}
            onNavigateTo={(p) => navigateToCoords(p.lat, p.lng, p.name_en)}
          />
        </div>
      )}

      {/* MINIMAL DESKTOP COORDINATES */}
      {!selectedPlace && !selectedPermanentFeature && !selectedHomestay && !selectedSamasty && (
        <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/90 dark:bg-forest-950/90 backdrop-blur-md border border-forest-700/15 shadow text-[10px] font-mono text-forest-900 dark:text-forest-200 fixed bottom-10 left-3 z-20">
          <span>{coords.lat.toFixed(4)}°N, {coords.lng.toFixed(4)}°E</span>
          <span className="text-stonehill-300 dark:text-forest-700">·</span>
          <span>z{coords.zoom.toFixed(1)}</span>
        </div>
      )}

      {/* PERMANENT MARKER EDITOR MODAL */}
      {(pendingGeom || editingFeature) && (
        <MapMakerModal
          featureType={editingFeature ? editingFeature.featureType : pendingGeom!.type}
          geometry={editingFeature ? editingFeature.geometry : pendingGeom!.geometry}
          editingFeature={editingFeature}
          saving={savingPerm}
          error={permError}
          onSave={handleSavePermanent}
          onCancel={() => {
            setPendingGeom(null);
            setEditingFeature(null);
            setPermError(null);
          }}
        />
      )}

      {/* TOAST */}
      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-forest-900 text-stonehill-50 border border-emerald-500/40 shadow-2xl text-xs font-semibold flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  );
}
