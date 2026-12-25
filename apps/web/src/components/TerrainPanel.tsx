import React, { useState } from 'react';
import { Compass, Droplets, Loader2, Mountain, SlidersHorizontal, Waves } from 'lucide-react';
import type { MapOverlayVisibility, TerrainPointResult } from '../types/pahma';

interface Props {
  overlays: MapOverlayVisibility;
  terrainExaggeration: number;
  pickMode: 'none' | 'waypoint' | 'terrain';
  terrainPoint: TerrainPointResult | null;
  contourStats: { min_elevation_m?: number; max_elevation_m?: number; contour_levels?: number; interval_m?: number } | null;
  watershedStats: {
    min_elevation_m?: number;
    max_elevation_m?: number;
    mean_slope_deg?: number;
    max_slope_deg?: number;
    steep_area_pct?: number;
    drainage_segments?: number;
  } | null;
  loadingContours: boolean;
  loadingWatershed: boolean;
  terrainError: string | null;
  onToggleOverlay: (key: keyof MapOverlayVisibility) => void;
  onChangeExaggeration: (val: number) => void;
  onTogglePickTerrain: () => void;
  onGenerateContours: (intervalM: number) => void;
  onAnalyzeWatershed: () => void;
  onFocusTukvar3D: () => void;
}

export const TerrainPanel: React.FC<Props> = ({
  overlays,
  terrainExaggeration,
  pickMode,
  terrainPoint,
  contourStats,
  watershedStats,
  loadingContours,
  loadingWatershed,
  terrainError,
  onToggleOverlay,
  onChangeExaggeration,
  onTogglePickTerrain,
  onGenerateContours,
  onAnalyzeWatershed,
  onFocusTukvar3D,
}) => {
  const [intervalM, setIntervalM] = useState(100);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-bold text-forest-950 dark:text-stonehill-50 flex items-center gap-1.5">
          <Mountain className="w-4 h-4 text-forest-700 dark:text-forest-300" />
          PAHMA Terrain & DEM
        </h2>
        <p className="text-[11px] text-stonehill-600 dark:text-forest-300/80">
          Live AWS Terrarium DEM (SRTM / GMTED / Copernicus-derived) elevation analysis.
        </p>
      </div>

      {/* 3D & Hillshade Controls */}
      <div className="space-y-2 p-3 rounded-xl bg-stonehill-100/80 dark:bg-forest-950/60 border border-stonehill-200 dark:border-forest-800">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-forest-950 dark:text-stonehill-100">3D Terrain Relief</span>
          <button
            onClick={() => onToggleOverlay('terrain3d')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition ${
              overlays.terrain3d ? 'bg-forest-700 text-white' : 'bg-stonehill-300 dark:bg-forest-800 text-stonehill-700 dark:text-forest-200'
            }`}
          >
            {overlays.terrain3d ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-forest-950 dark:text-stonehill-100">Hillshade Layer</span>
          <button
            onClick={() => onToggleOverlay('hillshade')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition ${
              overlays.hillshade ? 'bg-forest-700 text-white' : 'bg-stonehill-300 dark:bg-forest-800 text-stonehill-700 dark:text-forest-200'
            }`}
          >
            {overlays.hillshade ? 'ON' : 'OFF'}
          </button>
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] text-stonehill-600 dark:text-forest-300 mb-1">
            <span className="flex items-center gap-1"><SlidersHorizontal className="w-3 h-3" /> Relief Exaggeration</span>
            <span className="font-mono font-semibold">{terrainExaggeration.toFixed(1)}×</span>
          </div>
          <input
            type="range"
            min="0.8"
            max="2.8"
            step="0.1"
            value={terrainExaggeration}
            onChange={(e) => onChangeExaggeration(parseFloat(e.target.value))}
            className="w-full accent-forest-700"
          />
        </div>

        <button
          onClick={onFocusTukvar3D}
          className="w-full py-1.5 rounded-lg bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold transition"
        >
          View Tukvar Valley in 3D
        </button>
      </div>

      {/* Point Inspection: Elevation / Slope / Aspect */}
      <div className="space-y-2">
        <button
          onClick={onTogglePickTerrain}
          className={`w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold border transition ${
            pickMode === 'terrain'
              ? 'bg-terracotta-600 text-white border-terracotta-700'
              : 'bg-white dark:bg-forest-800 text-forest-900 dark:text-stonehill-100 border-stonehill-300 dark:border-forest-700 hover:bg-stonehill-50'
          }`}
        >
          <Compass className="w-3.5 h-3.5" />
          {pickMode === 'terrain' ? 'Tap Any Point on Map...' : 'Query Elevation, Slope & Aspect'}
        </button>

        {terrainPoint && (
          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="p-2 rounded-xl bg-forest-50 dark:bg-forest-950 border border-forest-200 dark:border-forest-800">
              <span className="text-[10px] text-stonehill-500 block">Elevation</span>
              <span className="text-xs font-mono font-bold text-forest-900 dark:text-stonehill-50">
                {Math.round(terrainPoint.elevation_m)} m
              </span>
            </div>
            <div className="p-2 rounded-xl bg-forest-50 dark:bg-forest-950 border border-forest-200 dark:border-forest-800">
              <span className="text-[10px] text-stonehill-500 block">Slope</span>
              <span className="text-xs font-mono font-bold text-terracotta-600 dark:text-terracotta-400">
                {terrainPoint.slope_deg}° ({terrainPoint.slope_pct}%)
              </span>
            </div>
            <div className="p-2 rounded-xl bg-forest-50 dark:bg-forest-950 border border-forest-200 dark:border-forest-800">
              <span className="text-[10px] text-stonehill-500 block">Aspect</span>
              <span className="text-xs font-mono font-bold text-ridge-600 dark:text-ridge-400">
                {terrainPoint.aspect_cardinal} ({Math.round(terrainPoint.aspect_deg)}°)
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Contours Generator */}
      <div className="space-y-2 pt-2 border-t border-stonehill-200 dark:border-forest-800">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 dark:text-forest-400 flex items-center gap-1">
          <Waves className="w-3.5 h-3.5" /> Contour Lines (Marching Squares)
        </span>
        <div className="flex gap-1.5">
          {[50, 100, 200].map((v) => (
            <button
              key={v}
              onClick={() => setIntervalM(v)}
              className={`flex-1 py-1.5 rounded-lg text-xs font-mono font-semibold border transition ${
                intervalM === v
                  ? 'bg-terracotta-600 text-white border-terracotta-700'
                  : 'bg-white dark:bg-forest-950 text-stonehill-700 dark:text-forest-200 border-stonehill-300 dark:border-forest-700'
              }`}
            >
              {v}m
            </button>
          ))}
        </div>
        <button
          onClick={() => onGenerateContours(intervalM)}
          disabled={loadingContours}
          className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 disabled:opacity-50 text-white text-xs font-semibold transition"
        >
          {loadingContours ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Waves className="w-3.5 h-3.5" />}
          {loadingContours ? 'Computing Contours...' : 'Generate Contours for View'}
        </button>
        {contourStats && (
          <p className="text-[11px] font-mono text-stonehill-600 dark:text-forest-300">
            {contourStats.contour_levels} levels · {Math.round(contourStats.min_elevation_m || 0)}–{Math.round(contourStats.max_elevation_m || 0)} m ({contourStats.interval_m}m step)
          </p>
        )}
      </div>

      {/* Watershed / D8 Flow Accumulation */}
      <div className="space-y-2 pt-2 border-t border-stonehill-200 dark:border-forest-800">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 dark:text-forest-400 flex items-center gap-1">
          <Droplets className="w-3.5 h-3.5 text-sky-600" /> Watershed & Drainage (D8 Flow)
        </span>
        <button
          onClick={onAnalyzeWatershed}
          disabled={loadingWatershed}
          className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-ridge-600 hover:bg-ridge-500 disabled:opacity-50 text-white text-xs font-semibold transition"
        >
          {loadingWatershed ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Droplets className="w-3.5 h-3.5" />}
          {loadingWatershed ? 'Running D8 Analysis...' : 'Analyze Watershed for View'}
        </button>
        {watershedStats && (
          <div className="p-2.5 rounded-xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 text-[11px] space-y-1 font-mono">
            <div className="flex justify-between"><span>Drainage channels:</span><strong>{watershedStats.drainage_segments}</strong></div>
            <div className="flex justify-between"><span>Mean / Max slope:</span><strong>{watershedStats.mean_slope_deg}° / {watershedStats.max_slope_deg}°</strong></div>
            <div className="flex justify-between"><span>Steep terrain (≥25°):</span><strong>{watershedStats.steep_area_pct}%</strong></div>
            <div className="flex justify-between"><span>Elevation span:</span><strong>{Math.round(watershedStats.min_elevation_m || 0)}–{Math.round(watershedStats.max_elevation_m || 0)} m</strong></div>
          </div>
        )}
      </div>

      {terrainError && (
        <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">
          {terrainError}
        </div>
      )}
    </div>
  );
};
