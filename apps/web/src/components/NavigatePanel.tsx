import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Bike,
  Bookmark,
  Car,
  Footprints,
  Loader2,
  MapPin,
  Plus,
  Route as RouteIcon,
  Trash2,
} from 'lucide-react';
import type { RouteResponse, Waypoint } from '../types/pahma';
import { formatDistance, formatDuration } from '../lib/geo';

interface Props {
  waypoints: Waypoint[];
  profile: 'auto' | 'pedestrian' | 'bicycle';
  pickMode: 'none' | 'waypoint' | 'terrain';
  routeData: RouteResponse | null;
  activeRouteIndex: number;
  loading: boolean;
  error: string | null;
  onChangeProfile: (p: 'auto' | 'pedestrian' | 'bicycle') => void;
  onTogglePickWaypoint: () => void;
  onRemoveWaypoint: (idx: number) => void;
  onSwapWaypoints: () => void;
  onClearWaypoints: () => void;
  onComputeRoute: () => void;
  onSelectRouteIndex: (idx: number) => void;
  onSaveRoute: (name: string) => void;
  onQuickPreset: (label: string, wps: Waypoint[]) => void;
}

export const NavigatePanel: React.FC<Props> = ({
  waypoints,
  profile,
  pickMode,
  routeData,
  activeRouteIndex,
  loading,
  error,
  onChangeProfile,
  onTogglePickWaypoint,
  onRemoveWaypoint,
  onSwapWaypoints,
  onClearWaypoints,
  onComputeRoute,
  onSelectRouteIndex,
  onSaveRoute,
  onQuickPreset,
}) => {
  const [saveName, setSaveName] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const activeRoute = routeData?.routes?.[activeRouteIndex];
  const pts = activeRoute?.elevation_profile?.points || [];

  // Build crisp SVG elevation profile sparkline
  const svgW = 280;
  const svgH = 74;
  let pathD = '';
  let areaD = '';
  let minE = 0;
  let maxE = 100;
  if (pts.length >= 2) {
    minE = Math.min(...pts.map((p) => p.elev_m));
    maxE = Math.max(...pts.map((p) => p.elev_m));
    const spanE = Math.max(10, maxE - minE);
    const maxD = Math.max(0.01, pts[pts.length - 1].dist_km);
    const coords = pts.map((p) => {
      const x = (p.dist_km / maxD) * svgW;
      const y = svgH - 8 - ((p.elev_m - minE) / spanE) * (svgH - 18);
      return [x, y];
    });
    pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(' ');
    areaD = `${pathD} L${svgW},${svgH} L0,${svgH} Z`;
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-bold text-forest-950 dark:text-stonehill-50 flex items-center gap-1.5">
          <RouteIcon className="w-4 h-4 text-forest-700 dark:text-forest-300" />
          PAHMA Navigate
        </h2>
        <p className="text-[11px] text-stonehill-600 dark:text-forest-300/80">
          Mountain-road-aware directions powered by Valhalla (OpenStreetMap).
        </p>
      </div>

      {/* Mode Selector */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-stonehill-200/70 dark:bg-forest-950/70">
        {[
          { id: 'auto', label: 'Drive', icon: Car },
          { id: 'pedestrian', label: 'Walk', icon: Footprints },
          { id: 'bicycle', label: 'Cycle', icon: Bike },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => onChangeProfile(id as any)}
            className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition ${
              profile === id
                ? 'bg-forest-700 text-white shadow-sm'
                : 'text-stonehill-700 dark:text-forest-200 hover:bg-white/60 dark:hover:bg-forest-800/60'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* Quick real regional corridors */}
      <div>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 dark:text-forest-400">
          Sample Himalayan Corridors
        </span>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <button
            onClick={() =>
              onQuickPreset('Darjeeling -> Tukvar', [
                { lat: 27.041, lng: 88.2627, label: 'Darjeeling Chowrasta' },
                { lat: 27.08597, lng: 88.25836, label: 'Tukvar Hospital' },
              ])
            }
            className="text-[11px] px-2.5 py-1 rounded-lg bg-forest-50 dark:bg-forest-800/70 text-forest-800 dark:text-forest-100 border border-forest-200 dark:border-forest-700 hover:bg-forest-100 transition"
          >
            Darjeeling → Tukvar
          </button>
          <button
            onClick={() =>
              onQuickPreset('Darjeeling -> Kalimpong', [
                { lat: 27.041, lng: 88.2627, label: 'Darjeeling' },
                { lat: 27.0689, lng: 88.4695, label: 'Kalimpong' },
              ])
            }
            className="text-[11px] px-2.5 py-1 rounded-lg bg-forest-50 dark:bg-forest-800/70 text-forest-800 dark:text-forest-100 border border-forest-200 dark:border-forest-700 hover:bg-forest-100 transition"
          >
            Darjeeling → Kalimpong
          </button>
          <button
            onClick={() =>
              onQuickPreset('Siliguri -> Gangtok', [
                { lat: 26.7271, lng: 88.3953, label: 'Siliguri' },
                { lat: 27.3314, lng: 88.6138, label: 'Gangtok' },
              ])
            }
            className="text-[11px] px-2.5 py-1 rounded-lg bg-forest-50 dark:bg-forest-800/70 text-forest-800 dark:text-forest-100 border border-forest-200 dark:border-forest-700 hover:bg-forest-100 transition"
          >
            Siliguri → Gangtok
          </button>
        </div>
      </div>

      {/* Waypoints */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 dark:text-forest-400">
            Waypoints ({waypoints.length})
          </span>
          <div className="flex items-center gap-1">
            {waypoints.length >= 2 && (
              <button
                onClick={onSwapWaypoints}
                className="text-[11px] px-2 py-0.5 rounded bg-stonehill-200/70 dark:bg-forest-800 text-stonehill-700 dark:text-forest-200 flex items-center gap-1 hover:bg-stonehill-300/70"
                title="Reverse waypoints"
              >
                <ArrowUpDown className="w-3 h-3" /> Swap
              </button>
            )}
            {waypoints.length > 0 && (
              <button
                onClick={onClearWaypoints}
                className="text-[11px] px-2 py-0.5 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {waypoints.length === 0 ? (
          <div className="rounded-xl border border-dashed border-forest-400/50 p-3 text-center text-xs text-stonehill-600 dark:text-forest-300">
            Click <strong>Add on Map</strong> below or select a place and tap <em>Directions</em>.
          </div>
        ) : (
          <div className="space-y-1.5">
            {waypoints.map((wp, i) => (
              <div
                key={`${wp.lat}-${wp.lng}-${i}`}
                className="flex items-center gap-2 p-2 rounded-xl bg-stonehill-100 dark:bg-forest-950/60 border border-stonehill-200 dark:border-forest-800"
              >
                <span
                  className="w-5 h-5 rounded-full text-[10px] font-bold text-white flex items-center justify-center shrink-0"
                  style={{ backgroundColor: i === 0 ? '#153A2E' : i === waypoints.length - 1 ? '#B85D3B' : '#3B6E8C' }}
                >
                  {String.fromCharCode(65 + i)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-forest-950 dark:text-stonehill-100 truncate">{wp.label}</p>
                  <p className="text-[10px] font-mono text-stonehill-500 dark:text-forest-400">
                    {wp.lat.toFixed(4)}, {wp.lng.toFixed(4)}
                  </p>
                </div>
                <button
                  onClick={() => onRemoveWaypoint(i)}
                  className="p-1 text-stonehill-400 hover:text-rose-500"
                  aria-label="Remove waypoint"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex gap-2">
          <button
            onClick={onTogglePickWaypoint}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold border transition ${
              pickMode === 'waypoint'
                ? 'bg-terracotta-600 text-white border-terracotta-700'
                : 'bg-white dark:bg-forest-800 text-forest-900 dark:text-stonehill-100 border-stonehill-300 dark:border-forest-700 hover:bg-stonehill-50'
            }`}
          >
            {pickMode === 'waypoint' ? <MapPin className="w-3.5 h-3.5 animate-pulse" /> : <Plus className="w-3.5 h-3.5" />}
            {pickMode === 'waypoint' ? 'Click Map to Add...' : 'Add on Map'}
          </button>
          <button
            onClick={onComputeRoute}
            disabled={waypoints.length < 2 || loading}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 disabled:opacity-45 text-white text-xs font-semibold transition shadow-sm"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RouteIcon className="w-3.5 h-3.5" />}
            {loading ? 'Routing...' : 'Get Route'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Results */}
      {routeData && activeRoute && (
        <div className="space-y-3 pt-2 border-t border-stonehill-200 dark:border-forest-800">
          <div className="flex items-center justify-between text-[10px] text-stonehill-500 dark:text-forest-400">
            <span>Engine: <strong className="text-forest-800 dark:text-forest-200">{routeData.engine}</strong></span>
            <span>{routeData.routes.length} option{routeData.routes.length > 1 ? 's' : ''}</span>
          </div>

          <div className="space-y-1.5">
            {routeData.routes.map((rt, idx) => (
              <button
                key={idx}
                onClick={() => onSelectRouteIndex(idx)}
                className={`w-full text-left p-2.5 rounded-xl border transition ${
                  idx === activeRouteIndex
                    ? 'bg-forest-50 dark:bg-forest-800/80 border-forest-600'
                    : 'bg-white/70 dark:bg-forest-950/40 border-stonehill-200 dark:border-forest-800 hover:border-forest-400'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-forest-950 dark:text-stonehill-50">{rt.label}</span>
                  <span className="text-xs font-mono font-semibold text-terracotta-600 dark:text-terracotta-400">
                    {formatDuration(rt.duration_s)}
                  </span>
                </div>
                <div className="text-[11px] text-stonehill-600 dark:text-forest-300 flex items-center gap-3 mt-0.5 font-mono">
                  <span>{formatDistance(rt.distance_m)}</span>
                  {rt.elevation_profile?.ascent_m > 0 && <span>↗ +{Math.round(rt.elevation_profile.ascent_m)} m</span>}
                  {rt.elevation_profile?.descent_m > 0 && <span>↘ -{Math.round(rt.elevation_profile.descent_m)} m</span>}
                </div>
              </button>
            ))}
          </div>

          {/* Elevation Profile Chart */}
          {pts.length >= 2 && (
            <div className="rounded-xl bg-stonehill-100/90 dark:bg-forest-950/70 p-2.5 border border-stonehill-200 dark:border-forest-800">
              <div className="flex items-center justify-between text-[10px] mb-1">
                <span className="font-semibold text-forest-900 dark:text-stonehill-100">Elevation Profile (Terrarium DEM)</span>
                <span className="font-mono text-stonehill-500">
                  {Math.round(minE)}–{Math.round(maxE)} m
                </span>
              </div>
              <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-[74px] overflow-visible">
                <defs>
                  <linearGradient id="elevGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2C6A50" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#2C6A50" stopOpacity="0.04" />
                  </linearGradient>
                </defs>
                <path d={areaD} fill="url(#elevGrad)" />
                <path d={pathD} fill="none" stroke="#1E4D3B" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <div className="flex justify-between text-[10px] font-mono text-stonehill-500 mt-1">
                <span>0 km</span>
                <span>Max grade: {activeRoute.elevation_profile.max_grade_pct}%</span>
                <span>{pts[pts.length - 1].dist_km.toFixed(1)} km</span>
              </div>
            </div>
          )}

          {/* Mountain Road Advisories */}
          {activeRoute.mountain_advisories?.length > 0 && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 p-2.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5" /> Mountain-Road Advisory
              </div>
              {activeRoute.mountain_advisories.map((n, i) => (
                <p key={i} className="text-[11px] text-amber-900/90 dark:text-amber-200/90 leading-snug">{n}</p>
              ))}
            </div>
          )}

          {/* Save Route */}
          <div className="flex gap-1.5">
            <input
              type="text"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder="Name route to save..."
              className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none focus:border-forest-600"
            />
            <button
              onClick={() => {
                onSaveRoute(saveName || `${waypoints[0]?.label} → ${waypoints[waypoints.length - 1]?.label}`);
                setSaveName('');
                setSavedMsg('Route saved!');
                setTimeout(() => setSavedMsg(''), 2000);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold"
            >
              <Bookmark className="w-3.5 h-3.5" /> Save
            </button>
          </div>
          {savedMsg && <p className="text-[11px] text-emerald-600 font-medium">{savedMsg}</p>}

          {/* Turn-by-turn maneuvers */}
          {activeRoute.maneuvers?.length > 0 && (
            <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500">
                Turn-by-Turn ({activeRoute.maneuvers.length})
              </span>
              {activeRoute.maneuvers.map((m, i) => (
                <div key={i} className="text-[11px] flex justify-between gap-2 py-1 border-b border-stonehill-200/60 dark:border-forest-800/60">
                  <span className="text-forest-950 dark:text-stonehill-200">{i + 1}. {m.instruction}</span>
                  <span className="font-mono text-stonehill-500 shrink-0">{m.length_km.toFixed(2)} km</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
