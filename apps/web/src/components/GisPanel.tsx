import React, { useRef, useState } from 'react';
import {
  Check,
  Download,
  Layers,
  MapPin,
  Minus,
  Pentagon,
  Ruler,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import type { DrawnFeature } from '../types/pahma';
import { formatArea, formatDistance, lineDistanceM, polygonAreaM2 } from '../lib/geo';
import { pahmaApi } from '../lib/api';

interface Props {
  drawMode: 'none' | 'point' | 'line' | 'polygon';
  draftCoords: number[][];
  drawnFeatures: DrawnFeature[];
  showBoundaries: boolean;
  onSetDrawMode: (mode: 'none' | 'point' | 'line' | 'polygon') => void;
  onUndoDraft: () => void;
  onFinishDraft: (name: string, category: string) => void;
  onCancelDraft: () => void;
  onDeleteFeature: (id: string) => void;
  onImportFeatures: (features: DrawnFeature[]) => void;
  onToggleBoundaries: () => void;
}

export const GisPanel: React.FC<Props> = ({
  drawMode,
  draftCoords,
  drawnFeatures,
  showBoundaries,
  onSetDrawMode,
  onUndoDraft,
  onFinishDraft,
  onCancelDraft,
  onDeleteFeature,
  onImportFeatures,
  onToggleBoundaries,
}) => {
  const [featureName, setFeatureName] = useState('');
  const [featureCat, setFeatureCat] = useState('survey');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Live measurement for active draft
  const draftDist = draftCoords.length >= 2 ? lineDistanceM(draftCoords) : 0;
  const draftArea = drawMode === 'polygon' && draftCoords.length >= 3 ? polygonAreaM2(draftCoords) : 0;

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setStatusMsg('Validating geospatial file...');
      const res = await pahmaApi.importFile(file, file.name, 'Imported via PAHMA GIS');
      const imported: DrawnFeature[] = (res.geojson.features || []).map((f: any, idx: number) => ({
        id: `imp-${Date.now()}-${idx}`,
        name: f.properties?.name || f.properties?.name_en || `Imported ${res.detected_format.toUpperCase()} #${idx + 1}`,
        category: f.properties?.category || 'imported',
        notes: f.properties?.description || `Source: ${file.name}`,
        geometry: f.geometry,
      }));
      onImportFeatures(imported);
      setStatusMsg(`Imported ${imported.length} features (${res.detected_format.toUpperCase()}).`);
    } catch (err: any) {
      setStatusMsg(`Import error: ${err.message}`);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleExport = async (format: 'geojson' | 'kml' | 'gpx' | 'gpkg') => {
    if (drawnFeatures.length === 0) {
      setStatusMsg('Draw or import at least one feature before exporting.');
      return;
    }
    try {
      setExporting(format);
      const fc: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: drawnFeatures.map((df) => ({
          type: 'Feature',
          properties: { name: df.name, category: df.category, notes: df.notes },
          geometry: df.geometry,
        })),
      };
      await pahmaApi.exportFeatures(fc, format, 'pahma_gis_layer');
      setStatusMsg(`Exported ${drawnFeatures.length} feature(s) as .${format.toUpperCase()}`);
    } catch (err: any) {
      setStatusMsg(`Export error: ${err.message}`);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-bold text-forest-950 dark:text-stonehill-50 flex items-center gap-1.5">
          <Ruler className="w-4 h-4 text-terracotta-600" />
          PAHMA GIS Workspace
        </h2>
        <p className="text-[11px] text-stonehill-600 dark:text-forest-300/80">
          Draw, edit, measure, and exchange GeoJSON, KML, GPX & QGIS GeoPackage (.gpkg).
        </p>
      </div>

      {/* Draw tools */}
      <div>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 dark:text-forest-400">
          Drawing & Measurement Tools
        </span>
        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
          {[
            { id: 'point', label: 'Point', icon: MapPin },
            { id: 'line', label: 'Line / Dist', icon: Minus },
            { id: 'polygon', label: 'Polygon / Area', icon: Pentagon },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => onSetDrawMode(drawMode === id ? 'none' : (id as any))}
              className={`flex flex-col items-center gap-1 py-2.5 px-2 rounded-xl border text-[11px] font-semibold transition ${
                drawMode === id
                  ? 'bg-terracotta-600 text-white border-terracotta-700 shadow-sm'
                  : 'bg-white dark:bg-forest-950/60 text-forest-900 dark:text-stonehill-100 border-stonehill-200 dark:border-forest-800 hover:border-forest-500'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Live Sketch Controls */}
      {drawMode !== 'none' && (
        <div className="rounded-xl p-3 bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-900 dark:text-amber-200">
            <span>Drawing {drawMode.toUpperCase()}</span>
            <span className="font-mono">{draftCoords.length} pts</span>
          </div>
          {draftDist > 0 && (
            <p className="text-[11px] font-mono text-amber-800 dark:text-amber-300">
              Length: {formatDistance(draftDist)}
              {draftArea > 0 ? ` · Area: ${formatArea(draftArea)}` : ''}
            </p>
          )}
          <input
            type="text"
            value={featureName}
            onChange={(e) => setFeatureName(e.target.value)}
            placeholder="Feature label (e.g. Tukvar Spring #3)"
            className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-forest-950 border border-amber-300 dark:border-amber-800 outline-none"
          />
          <select
            value={featureCat}
            onChange={(e) => setFeatureCat(e.target.value)}
            className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-forest-950 border border-amber-300 dark:border-amber-800 outline-none"
          >
            <option value="survey">Field Survey</option>
            <option value="tea_estate">Tea Garden Boundary</option>
            <option value="water">Water Resource / Spring</option>
            <option value="footpath">Footpath / Local Trail</option>
            <option value="agriculture">Agricultural Land</option>
            <option value="heritage">Historical Settlement</option>
          </select>
          <div className="flex gap-1.5">
            <button
              onClick={onUndoDraft}
              disabled={draftCoords.length === 0}
              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-forest-800 border border-stonehill-300 dark:border-forest-700 text-xs disabled:opacity-40"
              title="Undo last vertex"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => {
                onFinishDraft(featureName || `${drawMode} feature`, featureCat);
                setFeatureName('');
              }}
              disabled={
                (drawMode === 'point' && draftCoords.length < 1) ||
                (drawMode === 'line' && draftCoords.length < 2) ||
                (drawMode === 'polygon' && draftCoords.length < 3)
              }
              className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-forest-700 hover:bg-forest-800 disabled:opacity-40 text-white text-xs font-semibold"
            >
              <Check className="w-3.5 h-3.5" /> Save Feature
            </button>
            <button
              onClick={onCancelDraft}
              className="px-2.5 py-1.5 rounded-lg text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Administrative Boundaries Toggle */}
      <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-stonehill-100/80 dark:bg-forest-950/60 border border-stonehill-200 dark:border-forest-800 cursor-pointer">
        <input
          type="checkbox"
          checked={showBoundaries}
          onChange={onToggleBoundaries}
          className="mt-0.5 accent-forest-700"
        />
        <div className="text-xs leading-tight">
          <span className="font-semibold text-forest-950 dark:text-stonehill-100 flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-terracotta-600" /> Admin Boundaries (OSM)
          </span>
          <p className="text-[10px] text-stonehill-500 dark:text-forest-400 mt-0.5">
            Community-mapped Darjeeling, Kalimpong & Sikkim reference lines. Not official government delimitations.
          </p>
        </div>
      </label>

      {/* Import / Export */}
      <div className="space-y-2 pt-2 border-t border-stonehill-200 dark:border-forest-800">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 dark:text-forest-400">
          Import / Export
        </span>
        <input
          ref={fileRef}
          type="file"
          accept=".geojson,.json,.kml,.gpx"
          onChange={handleImport}
          className="hidden"
        />
        <button
          onClick={() => fileRef.current?.click()}
          className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border border-dashed border-forest-500 text-forest-800 dark:text-forest-200 hover:bg-forest-50 dark:hover:bg-forest-800/60 text-xs font-semibold transition"
        >
          <Upload className="w-3.5 h-3.5" /> Import GeoJSON, KML, or GPX
        </button>

        <div className="grid grid-cols-4 gap-1.5">
          {(['geojson', 'kml', 'gpx', 'gpkg'] as const).map((fmt) => (
            <button
              key={fmt}
              onClick={() => handleExport(fmt)}
              disabled={!!exporting}
              className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-forest-700 hover:bg-forest-800 disabled:opacity-50 text-white text-[11px] font-semibold uppercase transition"
              title={`Export as ${fmt.toUpperCase()}`}
            >
              <Download className="w-3 h-3" /> {fmt}
            </button>
          ))}
        </div>
        <p className="text-[10px] text-stonehill-500 dark:text-forest-400">
          <strong>.GPKG</strong> exports genuine OGC GeoPackage binaries ready for QGIS.
        </p>
      </div>

      {statusMsg && (
        <div className="text-[11px] p-2 rounded-lg bg-forest-50 dark:bg-forest-800/70 text-forest-900 dark:text-forest-100 border border-forest-200 dark:border-forest-700">
          {statusMsg}
        </div>
      )}

      {/* Feature List */}
      <div className="space-y-1.5 pt-2 border-t border-stonehill-200 dark:border-forest-800">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 dark:text-forest-400">
          Active Features ({drawnFeatures.length})
        </span>
        {drawnFeatures.length === 0 ? (
          <p className="text-xs text-stonehill-500 dark:text-forest-400 italic">No sketched or imported features yet.</p>
        ) : (
          <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
            {drawnFeatures.map((df) => (
              <div
                key={df.id}
                className="flex items-center justify-between gap-2 p-2 rounded-xl bg-stonehill-100/90 dark:bg-forest-950/60 border border-stonehill-200 dark:border-forest-800"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-forest-950 dark:text-stonehill-100 truncate">{df.name}</p>
                  <p className="text-[10px] text-stonehill-500 dark:text-forest-400 font-mono">
                    {df.geometry.type}
                    {df.metrics?.distance_m ? ` · ${formatDistance(df.metrics.distance_m)}` : ''}
                    {df.metrics?.area_m2 ? ` · ${formatArea(df.metrics.area_m2)}` : ''}
                  </p>
                </div>
                <button
                  onClick={() => onDeleteFeature(df.id)}
                  className="p-1 text-stonehill-400 hover:text-rose-500"
                  aria-label="Delete feature"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
