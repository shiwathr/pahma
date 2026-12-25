import React, { useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  MapPin,
  Minus,
  Mountain,
  Navigation,
  Pentagon,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { MAP_FEATURE_CATEGORIES, type PermanentMapFeature } from '../lib/mapFeaturesDb';
import { formatArea, formatDistance } from '../lib/geo';

interface Props {
  feature: PermanentMapFeature;
  isOwner: boolean;
  onClose: () => void;
  onNavigateTo: (feature: PermanentMapFeature) => void;
  onEdit: (feature: PermanentMapFeature) => void;
  onDelete: (feature: PermanentMapFeature) => void;
}

export const PermanentFeatureCard: React.FC<Props> = ({
  feature,
  isOwner,
  onClose,
  onNavigateTo,
  onEdit,
  onDelete,
}) => {
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const catMeta = MAP_FEATURE_CATEGORIES.find((c) => c.id === feature.category);
  const TypeIcon = feature.featureType === 'line' ? Minus : feature.featureType === 'polygon' ? Pentagon : MapPin;

  const handleCopyLink = () => {
    const url = `${window.location.origin}/?lat=${feature.centroidLat.toFixed(5)}&lng=${feature.centroidLng.toFixed(5)}&z=15&q=${encodeURIComponent(feature.nameEn)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="bg-white/97 dark:bg-forest-900/97 backdrop-blur-md border border-forest-700/20 dark:border-forest-500/30 rounded-2xl shadow-2xl overflow-hidden w-full sm:w-80 topo-pattern">
      {feature.photoUrl && (
        <div className="h-32 w-full bg-stonehill-200 dark:bg-forest-950 overflow-hidden">
          <img
            src={feature.photoUrl}
            alt={feature.nameEn}
            className="w-full h-full object-cover"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
        </div>
      )}

      <div className="p-4 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap mb-1">
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold text-white"
                style={{ backgroundColor: feature.color }}
              >
                <TypeIcon className="w-2.5 h-2.5" />
                {catMeta?.label || feature.category}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">
                <ShieldCheck className="w-2.5 h-2.5" /> Permanent
              </span>
            </div>
            <h3 className="text-base font-bold text-forest-950 dark:text-stonehill-50 leading-snug break-words">
              {feature.nameEn}
            </h3>
            {feature.nameNe && (
              <p className="text-sm font-medium text-terracotta-600 dark:text-terracotta-400">{feature.nameNe}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-stonehill-500 hover:bg-stonehill-200/70 dark:hover:bg-forest-800 shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Metrics grid */}
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <div className="rounded-lg bg-stonehill-100/90 dark:bg-forest-950/60 p-2 border border-stonehill-200 dark:border-forest-800">
            <span className="text-[9px] uppercase tracking-wider text-stonehill-500 block">Coordinates</span>
            <span className="font-mono font-medium">{feature.centroidLat.toFixed(5)}, {feature.centroidLng.toFixed(5)}</span>
          </div>
          <div className="rounded-lg bg-stonehill-100/90 dark:bg-forest-950/60 p-2 border border-stonehill-200 dark:border-forest-800">
            <span className="text-[9px] uppercase tracking-wider text-stonehill-500 flex items-center gap-0.5">
              <Mountain className="w-2.5 h-2.5" /> {feature.areaM2 > 0 ? 'Area' : feature.distanceM > 0 ? 'Length' : 'Elevation'}
            </span>
            <span className="font-mono font-medium">
              {feature.areaM2 > 0
                ? formatArea(feature.areaM2)
                : feature.distanceM > 0
                ? formatDistance(feature.distanceM)
                : feature.elevationM != null
                ? `${Math.round(feature.elevationM)} m`
                : '—'}
            </span>
          </div>
        </div>

        {feature.division && (
          <p className="text-[11px] text-stonehill-600 dark:text-forest-200">
            Locality: <strong className="text-forest-900 dark:text-stonehill-100">{feature.division}</strong>
            {feature.elevationM != null && (feature.areaM2 > 0 || feature.distanceM > 0) && (
              <span className="ml-1.5 font-mono text-stonehill-500">· {Math.round(feature.elevationM)} m</span>
            )}
          </p>
        )}

        {feature.description && (
          <p className="text-xs text-forest-900 dark:text-stonehill-200 leading-relaxed">{feature.description}</p>
        )}

        {feature.notes && (
          <p className="text-[11px] p-2 rounded-lg bg-forest-50 dark:bg-forest-950/70 border border-forest-200 dark:border-forest-800 text-forest-900 dark:text-forest-100">
            {feature.notes}
          </p>
        )}

        {feature.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {feature.tags.map((t) => (
              <span
                key={t}
                className="px-2 py-0.5 rounded-full bg-stonehill-200/80 dark:bg-forest-800 text-[10px] font-medium text-stonehill-700 dark:text-forest-200"
              >
                #{t}
              </span>
            ))}
          </div>
        )}

        {/* Actions */}
        <div className="pt-2 border-t border-stonehill-200 dark:border-forest-800 flex items-center gap-1.5">
          <button
            onClick={() => onNavigateTo(feature)}
            className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold"
          >
            <Navigation className="w-3.5 h-3.5" /> Directions
          </button>
          <button
            onClick={handleCopyLink}
            className="p-2 rounded-xl bg-stonehill-100 hover:bg-stonehill-200 dark:bg-forest-800 text-forest-900 dark:text-stonehill-100"
            title="Copy share link"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
          {isOwner && (
            <>
              <button
                onClick={() => onEdit(feature)}
                className="p-2 rounded-xl bg-amber-100 hover:bg-amber-200 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200"
                title="Edit permanent feature"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  if (confirmDelete) onDelete(feature);
                  else {
                    setConfirmDelete(true);
                    setTimeout(() => setConfirmDelete(false), 3000);
                  }
                }}
                className={`px-2 py-2 rounded-xl text-[10px] font-bold transition ${
                  confirmDelete
                    ? 'bg-rose-600 text-white'
                    : 'bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300'
                }`}
                title="Delete permanent feature"
              >
                {confirmDelete ? 'Confirm?' : <Trash2 className="w-3.5 h-3.5" />}
              </button>
            </>
          )}
        </div>

        <p className="text-[9px] text-stonehill-500 dark:text-forest-400">
          Added by PAHMA owner · {feature.sourceNote || 'Field verified'}
        </p>
      </div>
    </div>
  );
};
