import React, { useState } from 'react';
import { Check, Copy, MapPin, Navigation, X } from 'lucide-react';
import type { PlaceItem } from '../types/pahma';
import { categoryColor, categoryLabel } from '../lib/geo';

interface Props {
  place: PlaceItem;
  onClose: () => void;
  onNavigateTo: (place: PlaceItem) => void;
}

export const PlaceDetailCard: React.FC<Props> = ({ place, onClose, onNavigateTo }) => {
  const [copied, setCopied] = useState(false);

  const handleCopyShare = () => {
    const url = `${window.location.origin}/?lat=${place.lat.toFixed(5)}&lng=${place.lng.toFixed(5)}&z=15&q=${encodeURIComponent(place.name_en)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="bg-white/95 dark:bg-forest-900/95 backdrop-blur-md border border-forest-700/15 dark:border-forest-600/30 rounded-2xl shadow-xl p-4 w-full sm:w-80">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold text-white mb-1"
            style={{ backgroundColor: categoryColor(place.category) }}
          >
            <MapPin className="w-2.5 h-2.5" />
            {categoryLabel(place.category)}
          </span>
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
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="mt-2 text-[11px] font-mono text-stonehill-600 dark:text-forest-300">
        {place.lat.toFixed(5)}°, {place.lng.toFixed(5)}°
        {place.region ? ` · ${place.region}` : ''}
      </p>

      <div className="mt-3 pt-2.5 border-t border-stonehill-200 dark:border-forest-800 flex items-center gap-2">
        <button
          onClick={() => onNavigateTo(place)}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold transition shadow-sm"
        >
          <Navigation className="w-3.5 h-3.5" /> Directions
        </button>
        <button
          onClick={handleCopyShare}
          className="p-2 rounded-xl bg-stonehill-100 hover:bg-stonehill-200 dark:bg-forest-800 dark:hover:bg-forest-700 text-forest-900 dark:text-stonehill-100 transition"
          title="Copy link"
          aria-label="Copy share link"
        >
          {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
};
