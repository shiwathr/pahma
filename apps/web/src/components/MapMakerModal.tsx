import React, { useEffect, useState } from 'react';
import {
  Check,
  Loader2,
  MapPin,
  Minus,
  Mountain,
  Pentagon,
  Save,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  COLOR_SWATCHES,
  MAP_FEATURE_CATEGORIES,
  computeFeatureStats,
  type MapFeatureCategory,
  type MapFeatureInput,
  type PermanentFeatureType,
  type PermanentMapFeature,
} from '../lib/mapFeaturesDb';
import { formatArea, formatDistance } from '../lib/geo';
import { pahmaApi } from '../lib/api';

interface Props {
  featureType: PermanentFeatureType;
  geometry: GeoJSON.Geometry;
  editingFeature?: PermanentMapFeature | null;
  saving: boolean;
  error: string | null;
  onSave: (data: MapFeatureInput) => void;
  onCancel: () => void;
}

export const MapMakerModal: React.FC<Props> = ({
  featureType,
  geometry,
  editingFeature,
  saving,
  error,
  onSave,
  onCancel,
}) => {
  const stats = computeFeatureStats(geometry);

  const [nameEn, setNameEn] = useState(editingFeature?.nameEn || '');
  const [nameNe, setNameNe] = useState(editingFeature?.nameNe || '');
  const [category, setCategory] = useState<MapFeatureCategory>(
    editingFeature?.category || (featureType === 'line' ? 'road' : featureType === 'polygon' ? 'tea_estate' : 'landmark')
  );
  const [color, setColor] = useState(
    editingFeature?.color ||
      MAP_FEATURE_CATEGORIES.find(
        (c) => c.id === (editingFeature?.category || (featureType === 'line' ? 'road' : featureType === 'polygon' ? 'tea_estate' : 'landmark'))
      )?.color ||
      '#153A2E'
  );
  const [division, setDivision] = useState(editingFeature?.division || '');
  const [elevationM, setElevationM] = useState<string>(
    editingFeature?.elevationM != null ? String(Math.round(editingFeature.elevationM)) : ''
  );
  const [description, setDescription] = useState(editingFeature?.description || '');
  const [notes, setNotes] = useState(editingFeature?.notes || '');
  const [tagsText, setTagsText] = useState((editingFeature?.tags || []).join(', '));
  const [photoUrl, setPhotoUrl] = useState(editingFeature?.photoUrl || '');
  const [sourceNote, setSourceNote] = useState(editingFeature?.sourceNote || 'Owner field mapping');
  const [loadingMeta, setLoadingMeta] = useState(false);

  // Auto-sample real DEM elevation & locality for new features
  useEffect(() => {
    if (editingFeature) return;
    setLoadingMeta(true);
    Promise.all([
      pahmaApi
        .getElevation(stats.centroidLat, stats.centroidLng, 12)
        .then((res) => {
          if (typeof res?.elevation_m === 'number') setElevationM(String(Math.round(res.elevation_m)));
        })
        .catch(() => {}),
      pahmaApi
        .reverse(stats.centroidLat, stats.centroidLng, 'en')
        .then((rev) => {
          const addr = rev?.address || {};
          const loc = addr.hamlet || addr.village || addr.suburb || addr.neighbourhood || addr.town || '';
          if (loc) setDivision(loc);
          if (rev?.name_ne && !nameNe) setNameNe(rev.name_ne);
        })
        .catch(() => {}),
    ]).finally(() => setLoadingMeta(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats.centroidLat, stats.centroidLng, editingFeature]);

  const handleCategoryChange = (cat: MapFeatureCategory) => {
    setCategory(cat);
    const meta = MAP_FEATURE_CATEGORIES.find((c) => c.id === cat);
    if (meta) setColor(meta.color);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameEn.trim()) return;
    const eleNum = elevationM.trim() === '' ? null : Number(elevationM);
    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12);

    onSave({
      nameEn: nameEn.trim(),
      nameNe: nameNe.trim(),
      featureType,
      category,
      color,
      division: division.trim(),
      elevationM: eleNum != null && !Number.isNaN(eleNum) ? eleNum : null,
      description: description.trim(),
      notes: notes.trim(),
      tags,
      photoUrl: photoUrl.trim(),
      sourceNote: sourceNote.trim() || 'Owner field mapping',
      geometry,
    });
  };

  const Icon = featureType === 'line' ? Minus : featureType === 'polygon' ? Pentagon : MapPin;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-forest-950/60 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl max-h-[92vh] bg-white dark:bg-forest-900 border border-forest-700/20 dark:border-forest-600/30 rounded-2xl shadow-2xl flex flex-col overflow-hidden topo-pattern"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-stonehill-200 dark:border-forest-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-sm"
              style={{ backgroundColor: color }}
            >
              <Icon className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-forest-950 dark:text-stonehill-50">
                {editingFeature ? 'Edit Permanent' : 'Save Permanent'}{' '}
                {featureType === 'pin' ? 'Pin / Marker' : featureType === 'line' ? 'Line / Path' : 'Polygon / Area'}
              </h2>
              <p className="text-[11px] font-mono text-stonehill-500 dark:text-forest-300 flex items-center gap-2">
                <span>{stats.centroidLat.toFixed(5)}°, {stats.centroidLng.toFixed(5)}°</span>
                {stats.distanceM > 0 && <span>· {formatDistance(stats.distanceM)}</span>}
                {stats.areaM2 > 0 && <span>· {formatArea(stats.areaM2)}</span>}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-2 rounded-xl text-stonehill-500 hover:bg-stonehill-200/70 dark:hover:bg-forest-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs">
          {/* Names */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold block mb-1 text-forest-950 dark:text-stonehill-100">
                Name (English) *
              </label>
              <input
                required
                autoFocus
                maxLength={160}
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder={
                  featureType === 'pin'
                    ? 'e.g. Upper Tukvar Dhara'
                    : featureType === 'line'
                    ? 'e.g. Patlebas Footpath'
                    : 'e.g. Tukvar Division 3 Block'
                }
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none focus:border-forest-600"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold block mb-1 text-forest-950 dark:text-stonehill-100">
                Nepali Name (नेपाली)
              </label>
              <input
                maxLength={160}
                value={nameNe}
                onChange={(e) => setNameNe(e.target.value)}
                placeholder="उदाहरण: तुक्वर धारा"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none focus:border-forest-600"
              />
            </div>
          </div>

          {/* Category */}
          <div>
            <label className="text-[11px] font-semibold block mb-1.5 text-forest-950 dark:text-stonehill-100">
              Category
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {MAP_FEATURE_CATEGORIES.map((c) => {
                const selected = category === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleCategoryChange(c.id)}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition ${
                      selected
                        ? 'border-forest-700 bg-forest-50 dark:bg-forest-800/80 shadow-sm'
                        : 'border-stonehill-200 dark:border-forest-800 bg-white/70 dark:bg-forest-950/50 hover:border-forest-400'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                    <span className="min-w-0 leading-tight">
                      <span className="block text-[11px] font-semibold truncate">{c.label}</span>
                      <span className="block text-[9px] text-stonehill-500 dark:text-forest-400 truncate">{c.ne}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Color Swatches */}
          <div>
            <label className="text-[11px] font-semibold block mb-1.5 text-forest-950 dark:text-stonehill-100">
              Marker / Stroke Color
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {COLOR_SWATCHES.map((sw) => (
                <button
                  key={sw}
                  type="button"
                  onClick={() => setColor(sw)}
                  className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition ${
                    color.toLowerCase() === sw.toLowerCase() ? 'border-forest-950 dark:border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: sw }}
                  title={sw}
                >
                  {color.toLowerCase() === sw.toLowerCase() && <Check className="w-3 h-3 text-white" />}
                </button>
              ))}
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-7 h-6 rounded border border-stonehill-300 cursor-pointer"
                title="Custom color"
              />
            </div>
          </div>

          {/* Division & Elevation */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold block mb-1 text-forest-950 dark:text-stonehill-100">
                Village / Division / Area
              </label>
              <input
                maxLength={120}
                value={division}
                onChange={(e) => setDivision(e.target.value)}
                placeholder={loadingMeta ? 'Detecting locality...' : 'e.g. Tukvar Valley, Darjeeling'}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none focus:border-forest-600"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold flex items-center gap-1 mb-1 text-forest-950 dark:text-stonehill-100">
                <Mountain className="w-3 h-3" /> Elevation (m)
              </label>
              <input
                type="number"
                step="1"
                value={elevationM}
                onChange={(e) => setElevationM(e.target.value)}
                placeholder={loadingMeta ? 'Sampling DEM...' : 'e.g. 1640'}
                className="w-full px-3 py-2 font-mono rounded-xl bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none focus:border-forest-600"
              />
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="text-[11px] font-semibold block mb-1 text-forest-950 dark:text-stonehill-100">
              Description
            </label>
            <textarea
              rows={2}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is at this place? History, significance, landmarks, water availability, road condition..."
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none focus:border-forest-600"
            />
          </div>

          {/* Notes & Tags */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold block mb-1 text-forest-950 dark:text-stonehill-100">
                Local Access / Directions Note
              </label>
              <input
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. 15 min walk from factory gate"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none focus:border-forest-600"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold block mb-1 text-forest-950 dark:text-stonehill-100">
                Tags (comma-separated)
              </label>
              <input
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="spring, heritage, shortcut, tea"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none focus:border-forest-600"
              />
            </div>
          </div>

          {/* Optional Photo URL & Source */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold block mb-1 text-forest-950 dark:text-stonehill-100">
                Photo URL (optional https://)
              </label>
              <input
                type="url"
                maxLength={2048}
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none focus:border-forest-600"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold block mb-1 text-forest-950 dark:text-stonehill-100">
                Source / Verification Note
              </label>
              <input
                maxLength={240}
                value={sourceNote}
                onChange={(e) => setSourceNote(e.target.value)}
                placeholder="Owner field GPS survey"
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700 outline-none focus:border-forest-600"
              />
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-stonehill-200 dark:border-forest-800 bg-stonehill-50/80 dark:bg-forest-950/50 flex items-center justify-between gap-3">
          <span className="text-[10px] text-stonehill-500 dark:text-forest-400 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Saved permanently to PAHMA cloud (`pahma-db`)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-stonehill-700 dark:text-forest-200 hover:bg-stonehill-200/70 dark:hover:bg-forest-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !nameEn.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 disabled:opacity-50 text-white text-xs font-semibold shadow-sm"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {saving ? 'Saving...' : editingFeature ? 'Update Permanently' : 'Save Permanently'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
