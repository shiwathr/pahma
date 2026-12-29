import React, { useState } from 'react';
import { Calendar, Check, Copy, MapPin, Minus, Navigation, Pentagon, ShieldAlert, X } from 'lucide-react';
import { formatArea, formatDistance } from '../lib/geo';

export interface SamastyItem {
  id: string;
  name_en: string;
  name_ne?: string | null;
  folder: string;
  group: 'valley_boundary' | 'area' | 'settlement' | 'road' | 'marker';
  color: string;
  area_m2: number;
  distance_m: number;
  centroid_lat: number;
  centroid_lng: number;
  mapped_date?: string | null;
  geom_type: string;
}

interface Props {
  item: SamastyItem;
  onClose: () => void;
  onNavigateTo: (item: SamastyItem) => void;
}

const GROUP_LABELS: Record<SamastyItem['group'], string> = {
  valley_boundary: 'Valley Area',
  area: 'Estate / Area',
  settlement: 'Village / Division',
  road: 'Road / Track',
  marker: 'Marker',
};

export const SamastyDetailCard: React.FC<Props> = ({ item, onClose, onNavigateTo }) => {
  const [copied, setCopied] = useState(false);

  const Icon = item.geom_type === 'LineString' ? Minus : item.geom_type === 'Polygon' ? Pentagon : MapPin;
  const shareUrl = `${window.location.origin}/?lat=${item.centroid_lat.toFixed(5)}&lng=${item.centroid_lng.toFixed(5)}&z=13.5&q=${encodeURIComponent(item.name_en)}`;

  const handleCopy = () => {
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="bg-white/97 dark:bg-forest-900/97 backdrop-blur-md border border-forest-700/15 dark:border-forest-600/30 rounded-2xl shadow-2xl p-4 w-full sm:w-80">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap mb-1">
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold text-white"
              style={{ backgroundColor: item.color }}
            >
              <Icon className="w-2.5 h-2.5" />
              {GROUP_LABELS[item.group]}
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-stonehill-200/80 text-stonehill-700 dark:bg-forest-800 dark:text-forest-200">
              Tukvar Samasty
            </span>
          </div>
          <h3 className="text-base font-bold text-forest-950 dark:text-stonehill-50 leading-snug break-words">
            {item.name_en}
          </h3>
          {item.name_ne && (
            <p className="text-sm text-terracotta-600 dark:text-terracotta-400 font-medium">{item.name_ne}</p>
          )}
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg text-stonehill-500 hover:bg-stonehill-200/70 dark:hover:bg-forest-800 transition shrink-0"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px]">
        <div className="rounded-lg bg-stonehill-100/90 dark:bg-forest-950/60 p-2 border border-stonehill-200 dark:border-forest-800">
          <span className="text-[9px] uppercase tracking-wider text-stonehill-500 block">
            {item.area_m2 > 0 ? 'Area' : item.distance_m > 0 ? 'Length' : 'Latitude'}
          </span>
          <span className="font-mono font-semibold text-forest-950 dark:text-stonehill-50">
            {item.area_m2 > 0
              ? formatArea(item.area_m2)
              : item.distance_m > 0
              ? formatDistance(item.distance_m)
              : `${item.centroid_lat.toFixed(5)}°N`}
          </span>
        </div>
        <div className="rounded-lg bg-stonehill-100/90 dark:bg-forest-950/60 p-2 border border-stonehill-200 dark:border-forest-800">
          <span className="text-[9px] uppercase tracking-wider text-stonehill-500 block">
            {item.area_m2 > 0 ? 'Perimeter' : item.distance_m > 0 ? 'Folder' : 'Longitude'}
          </span>
          <span className="font-mono font-semibold text-forest-950 dark:text-stonehill-50 truncate block">
            {item.area_m2 > 0
              ? formatDistance(item.distance_m)
              : item.distance_m > 0
              ? item.folder.split('/').pop()?.trim() || 'Road'
              : `${item.centroid_lng.toFixed(5)}°E`}
          </span>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between text-[10px] text-stonehill-500 dark:text-forest-300">
        <span className="truncate">{item.folder}</span>
        {item.mapped_date && (
          <span className="inline-flex items-center gap-1 font-mono shrink-0 ml-2">
            <Calendar className="w-3 h-3" /> {item.mapped_date}
          </span>
        )}
      </div>

      <div className="mt-3 pt-2.5 border-t border-stonehill-200 dark:border-forest-800 flex items-center gap-2">
        <button
          onClick={() => onNavigateTo(item)}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold transition shadow-sm"
        >
          <Navigation className="w-3.5 h-3.5" /> Directions
        </button>
        <button
          onClick={handleCopy}
          className="p-2 rounded-xl bg-stonehill-100 hover:bg-stonehill-200 dark:bg-forest-800 dark:hover:bg-forest-700 text-forest-900 dark:text-stonehill-100 transition"
          title="Copy link"
          aria-label="Copy link"
        >
          {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
        </button>
      </div>

      <p className="mt-2 text-[9px] text-stonehill-500 dark:text-forest-400 flex items-center gap-1 leading-tight">
        <ShieldAlert className="w-3 h-3 shrink-0 text-amber-600" />
        Owner field-mapped boundary; not an official government delimitation.
      </p>
    </div>
  );
};
