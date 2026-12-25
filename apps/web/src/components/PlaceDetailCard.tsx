import React, { useEffect, useState } from 'react';
import { Bookmark, Check, Copy, MapPin, Mountain, Navigation, ShieldCheck, X } from 'lucide-react';
import type { PlaceItem } from '../types/pahma';
import { categoryColor, categoryLabel, verificationBadge } from '../lib/geo';
import { pahmaApi } from '../lib/api';

interface Props {
  place: PlaceItem;
  onClose: () => void;
  onNavigateTo: (place: PlaceItem) => void;
  onSave: (place: PlaceItem) => void;
}

export const PlaceDetailCard: React.FC<Props> = ({ place, onClose, onNavigateTo, onSave }) => {
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [elevation, setElevation] = useState<number | null>(place.elevation_m ?? null);
  const [slopeDeg, setSlopeDeg] = useState<number | null>(null);

  useEffect(() => {
    setElevation(place.elevation_m ?? null);
    setSlopeDeg(null);
    setSaved(false);
    pahmaApi
      .getElevation(place.lat, place.lng, 12)
      .then((res) => {
        if (place.elevation_m == null) setElevation(res.elevation_m);
        setSlopeDeg(res.slope_deg);
      })
      .catch(() => {});
  }, [place.lat, place.lng, place.elevation_m]);

  const badge = verificationBadge(place.verification_status);

  const handleCopyShare = () => {
    const url = `${window.location.origin}/?lat=${place.lat.toFixed(5)}&lng=${place.lng.toFixed(5)}&z=14&q=${encodeURIComponent(place.name_en)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="bg-white/95 dark:bg-forest-900/95 backdrop-blur-md border border-forest-700/15 dark:border-forest-500/25 rounded-2xl shadow-xl p-4 w-full sm:w-80 topo-pattern">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 mb-1 flex-wrap">
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold text-white"
              style={{ backgroundColor: categoryColor(place.category) }}
            >
              <MapPin className="w-2.5 h-2.5" />
              {categoryLabel(place.category)}
            </span>
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${badge.cls}`}>
              <ShieldCheck className="w-2.5 h-2.5" />
              {badge.label}
            </span>
          </div>
          <h3 className="text-base font-bold text-forest-950 dark:text-stonehill-50 leading-snug break-words">
            {place.name_en}
          </h3>
          {place.name_ne && (
            <p className="text-sm text-terracotta-600 dark:text-terracotta-400 font-medium">{place.name_ne}</p>
          )}
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg text-stonehill-500 hover:bg-stonehill-200/70 dark:hover:bg-forest-800 transition"
          aria-label="Close place details"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-lg bg-stonehill-100/90 dark:bg-forest-950/60 p-2 border border-stonehill-200 dark:border-forest-800">
          <span className="text-[10px] uppercase tracking-wider text-stonehill-500 dark:text-forest-400 block">Coordinates</span>
          <span className="font-mono text-[11px] font-medium text-forest-900 dark:text-stonehill-100">
            {place.lat.toFixed(5)}, {place.lng.toFixed(5)}
          </span>
        </div>
        <div className="rounded-lg bg-stonehill-100/90 dark:bg-forest-950/60 p-2 border border-stonehill-200 dark:border-forest-800">
          <span className="text-[10px] uppercase tracking-wider text-stonehill-500 dark:text-forest-400 flex items-center gap-1">
            <Mountain className="w-3 h-3" /> Elevation
          </span>
          <span className="font-mono text-[11px] font-medium text-forest-900 dark:text-stonehill-100">
            {elevation != null ? `${Math.round(elevation)} m` : 'Sampling...'}
            {slopeDeg != null ? ` · ${slopeDeg}° slope` : ''}
          </span>
        </div>
      </div>

      {place.region && (
        <p className="mt-2.5 text-xs text-stonehill-600 dark:text-forest-200/80">
          Region: <span className="font-semibold text-forest-900 dark:text-stonehill-100">{place.region}</span>
          {place.pilot_area === 'tukvar-valley' && (
            <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-forest-100 text-forest-800 dark:bg-forest-800 dark:text-forest-200">
              Tukvar Pilot
            </span>
          )}
        </p>
      )}

      <div className="mt-3 pt-2.5 border-t border-stonehill-200 dark:border-forest-800 flex items-center gap-2">
        <button
          onClick={() => onNavigateTo(place)}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold transition shadow-sm"
        >
          <Navigation className="w-3.5 h-3.5" /> Directions
        </button>
        <button
          onClick={() => {
            onSave(place);
            setSaved(true);
          }}
          className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-stonehill-100 hover:bg-stonehill-200 dark:bg-forest-800 dark:hover:bg-forest-700 text-forest-900 dark:text-stonehill-100 text-xs font-semibold transition"
          title="Save location"
        >
          {saved ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Bookmark className="w-3.5 h-3.5" />}
          {saved ? 'Saved' : 'Save'}
        </button>
        <button
          onClick={handleCopyShare}
          className="p-2 rounded-xl bg-stonehill-100 hover:bg-stonehill-200 dark:bg-forest-800 dark:hover:bg-forest-700 text-forest-900 dark:text-stonehill-100 transition"
          title="Copy shareable location link"
          aria-label="Copy share link"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
      </div>

      <p className="mt-2 text-[10px] text-stonehill-500 dark:text-forest-400 leading-tight">
        Source: {place.provenance?.source || place.source || 'OpenStreetMap (Overpass/Nominatim)'} ·{' '}
        {place.provenance?.licence || 'ODbL 1.0'} · © OpenStreetMap contributors
      </p>
    </div>
  );
};
