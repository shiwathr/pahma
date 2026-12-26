import React, { useState } from 'react';
import { BedDouble, Check, Copy, ExternalLink, Home, MapPin, Navigation, Phone, X } from 'lucide-react';

export interface HomestayItem {
  id: string;
  name_en: string;
  name_ne?: string | null;
  kind: 'homestay' | 'guest_house' | 'chalet';
  region: string;
  address?: string | null;
  phone?: string | null;
  website?: string | null;
  rooms?: string | null;
  description?: string | null;
  operator?: string | null;
  verification_status: string;
  osm_url?: string | null;
  lat: number;
  lng: number;
}

interface Props {
  homestay: HomestayItem;
  onClose: () => void;
  onNavigateTo: (h: HomestayItem) => void;
}

export const HomestayDetailCard: React.FC<Props> = ({ homestay, onClose, onNavigateTo }) => {
  const [copied, setCopied] = useState(false);

  const isHomestay = homestay.kind === 'homestay';
  const badgeColor = isHomestay ? '#B85D3B' : '#1E5B45';
  const badgeLabel = isHomestay ? 'Homestay' : homestay.kind === 'chalet' ? 'Chalet' : 'Guest House';

  const safeWebsite =
    homestay.website && (homestay.website.startsWith('https://') || homestay.website.startsWith('http://'))
      ? homestay.website
      : null;
  const safeOsmUrl =
    homestay.osm_url && homestay.osm_url.startsWith('https://www.openstreetmap.org/')
      ? homestay.osm_url
      : null;

  const handleCopyShare = () => {
    const url = `${window.location.origin}/?lat=${homestay.lat.toFixed(5)}&lng=${homestay.lng.toFixed(5)}&z=16&q=${encodeURIComponent(homestay.name_en)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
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
              style={{ backgroundColor: badgeColor }}
            >
              <Home className="w-2.5 h-2.5" />
              {badgeLabel}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-stonehill-200/80 text-stonehill-700 dark:bg-forest-800 dark:text-forest-200">
              {homestay.region}
            </span>
          </div>
          <h3 className="text-base font-bold text-forest-950 dark:text-stonehill-50 leading-snug break-words">
            {homestay.name_en}
          </h3>
          {homestay.name_ne && (
            <p className="text-sm text-terracotta-600 dark:text-terracotta-400 font-medium">{homestay.name_ne}</p>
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

      <div className="mt-2.5 space-y-1.5 text-xs text-stonehill-700 dark:text-forest-200">
        {homestay.address && (
          <p className="flex items-start gap-1.5 leading-snug">
            <MapPin className="w-3.5 h-3.5 text-stonehill-400 shrink-0 mt-0.5" />
            <span>{homestay.address}</span>
          </p>
        )}
        {homestay.phone && (
          <p className="flex items-center gap-1.5">
            <Phone className="w-3.5 h-3.5 text-stonehill-400 shrink-0" />
            <a href={`tel:${homestay.phone.replace(/[^\d+]/g, '')}`} className="font-mono hover:underline">
              {homestay.phone}
            </a>
          </p>
        )}
        {homestay.rooms && (
          <p className="flex items-center gap-1.5">
            <BedDouble className="w-3.5 h-3.5 text-stonehill-400 shrink-0" />
            <span>Rooms/Beds listed: {homestay.rooms}</span>
          </p>
        )}
        {homestay.description && (
          <p className="text-[11px] leading-relaxed text-stonehill-600 dark:text-forest-300 pt-0.5">
            {homestay.description}
          </p>
        )}
        <p className="text-[10px] font-mono text-stonehill-500 dark:text-forest-400">
          {homestay.lat.toFixed(5)}°, {homestay.lng.toFixed(5)}°
        </p>
      </div>

      <div className="mt-3 pt-2.5 border-t border-stonehill-200 dark:border-forest-800 flex items-center gap-2">
        <button
          onClick={() => onNavigateTo(homestay)}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold transition shadow-sm"
        >
          <Navigation className="w-3.5 h-3.5" /> Directions
        </button>
        {safeWebsite && (
          <a
            href={safeWebsite}
            target="_blank"
            rel="noopener noreferrer"
            className="p-2 rounded-xl bg-stonehill-100 hover:bg-stonehill-200 dark:bg-forest-800 dark:hover:bg-forest-700 text-forest-900 dark:text-stonehill-100 transition"
            title="Visit website"
            aria-label="Visit website"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        )}
        <button
          onClick={handleCopyShare}
          className="p-2 rounded-xl bg-stonehill-100 hover:bg-stonehill-200 dark:bg-forest-800 dark:hover:bg-forest-700 text-forest-900 dark:text-stonehill-100 transition"
          title="Copy share link"
          aria-label="Copy share link"
        >
          {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
        </button>
      </div>

      <p className="mt-2 text-[9px] text-stonehill-500 dark:text-forest-400 leading-tight flex items-center justify-between gap-2">
        <span>OpenStreetMap (community-mapped, ODbL 1.0)</span>
        {safeOsmUrl && (
          <a href={safeOsmUrl} target="_blank" rel="noopener noreferrer" className="underline shrink-0">
            OSM ↗
          </a>
        )}
      </p>
    </div>
  );
};
