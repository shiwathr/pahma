import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  Cloud,
  Columns2,
  Download,
  ExternalLink,
  EyeOff,
  Info,
  Loader2,
  Radar,
  Satellite,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trees,
} from 'lucide-react';
import type { BasemapId } from '../types/pahma';
import {
  EOX_AVAILABLE_YEARS,
  buildLayerFromStacScene,
  buildStaticSatelliteLayers,
  exportSatelliteGeojson,
  searchSatelliteScenes,
  type SatelliteLayerDef,
  type StacSceneItem,
} from '../lib/satellite';

interface Props {
  bbox: [number, number, number, number];
  basemap: BasemapId;
  activeSatLayer: SatelliteLayerDef | null;
  compareEnabled: boolean;
  compareLayer: SatelliteLayerDef | null;
  satOpacity: number;
  onChangeBasemap: (b: BasemapId) => void;
  onSelectPrimaryLayer: (layer: SatelliteLayerDef | null) => void;
  onSelectCompareLayer: (layer: SatelliteLayerDef | null) => void;
  onToggleCompare: (enabled: boolean) => void;
  onChangeOpacity: (val: number) => void;
  onExportPng: () => void;
}

export const SatellitePanel: React.FC<Props> = ({
  bbox,
  basemap,
  activeSatLayer,
  compareEnabled,
  compareLayer,
  satOpacity,
  onChangeBasemap,
  onSelectPrimaryLayer,
  onSelectCompareLayer,
  onToggleCompare,
  onChangeOpacity,
  onExportPng,
}) => {
  const [subTab, setSubTab] = useState<'sources' | 'scenes' | 'compare'>('sources');
  const [gibsDate, setGibsDate] = useState<string>('latest');
  const [eoxYear, setEoxYear] = useState<number>(2024);

  // STAC Scene Search state
  const [collection, setCollection] = useState<'sentinel-2-l2a' | 'sentinel-1-rtc' | 'landsat-c2-l2'>('sentinel-2-l2a');
  const [startDate, setStartDate] = useState('2025-01-01');
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [maxCloud, setMaxCloud] = useState(35);
  const [scenes, setScenes] = useState<StacSceneItem[]>([]);
  const [stacSource, setStacSource] = useState<string | null>(null);
  const [stacWarning, setStacWarning] = useState<string | null>(null);
  const [loadingScenes, setLoadingScenes] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const staticLayers = buildStaticSatelliteLayers(gibsDate, eoxYear);

  // Auto-load recent Sentinel-2 scenes when switching to Scenes tab for the first time
  useEffect(() => {
    if (subTab === 'scenes' && scenes.length === 0 && !loadingScenes && !searchError) {
      runSearch('sentinel-2-l2a');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab]);

  const runSearch = async (col = collection) => {
    setLoadingScenes(true);
    setSearchError(null);
    setStacWarning(null);
    try {
      const res = await searchSatelliteScenes({
        collection: col,
        bbox,
        startDate,
        endDate,
        maxCloudPct: maxCloud,
        limit: 12,
      });
      setScenes(res.scenes);
      setStacSource(res.sourceUsed);
      if (res.warning) setStacWarning(res.warning);
    } catch (err: any) {
      setSearchError(err.message);
      setScenes([]);
    } finally {
      setLoadingScenes(false);
    }
  };

  // Re-apply GIBS or EOX layer immediately if user changes date/year while viewing one
  const handleGibsDateChange = (val: string) => {
    const next = val || 'latest';
    setGibsDate(next);
    if (activeSatLayer?.provider === 'nasa-gibs') {
      const updated = buildStaticSatelliteLayers(next, eoxYear).find((l) => l.id === activeSatLayer.id);
      if (updated) onSelectPrimaryLayer(updated);
    }
  };

  const handleEoxYearChange = (yr: number) => {
    setEoxYear(yr);
    const updated = buildStaticSatelliteLayers(gibsDate, yr).find((l) => l.provider === 'eox-sentinel2');
    if (updated) onSelectPrimaryLayer(updated);
  };

  const freshnessBadge = (f: string) => {
    if (f === 'near-real-time') return { label: 'NEAR-REAL-TIME', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200' };
    if (f === 'annual-mosaic') return { label: 'CLOUDLESS MOSAIC', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200' };
    if (f === 'elevation') return { label: 'DEM TERRAIN', cls: 'bg-stonehill-200 text-stonehill-700 dark:bg-stonehill-800 dark:text-stonehill-200' };
    return { label: 'HISTORICAL', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200' };
  };

  return (
    <div className="space-y-3.5">
      <div>
        <h2 className="text-sm font-bold text-forest-950 dark:text-stonehill-50 flex items-center gap-1.5">
          <Satellite className="w-4 h-4 text-forest-700 dark:text-forest-300" />
          Satellite Intelligence
        </h2>
        <p className="text-[11px] text-stonehill-600 dark:text-forest-300/80">
          NASA GIBS, Sentinel-2, Sentinel-1 Radar, Landsat & NDVI — keyless open data.
        </p>
      </div>

      {/* Base map quick selector */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-stonehill-200/70 dark:bg-forest-950/70 text-[11px] font-semibold">
        {[
          { id: 'satellite', label: 'Satellite' },
          { id: 'liberty', label: 'Street' },
          { id: 'topo', label: 'Terrain' },
        ].map((b) => (
          <button
            key={b.id}
            onClick={() => onChangeBasemap(b.id as BasemapId)}
            className={`py-1.5 rounded-lg transition ${
              basemap === b.id ? 'bg-forest-700 text-white shadow-sm' : 'text-stonehill-700 dark:text-forest-200'
            }`}
          >
            {b.label}
          </button>
        ))}
      </div>

      {/* Sub-tabs */}
      <div className="grid grid-cols-3 gap-1 border-b border-stonehill-200 dark:border-forest-800 text-[11px] font-semibold">
        {[
          { id: 'sources', label: 'Layers' },
          { id: 'scenes', label: 'STAC Scenes' },
          { id: 'compare', label: 'Compare' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id as any)}
            className={`py-1.5 border-b-2 transition ${
              subTab === t.id
                ? 'border-forest-700 text-forest-900 dark:border-forest-300 dark:text-forest-100'
                : 'border-transparent text-stonehill-500'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Active Layer Opacity & Metadata */}
      {activeSatLayer && (
        <div className="p-2.5 rounded-xl bg-forest-50/90 dark:bg-forest-950/70 border border-forest-200 dark:border-forest-800 space-y-2 text-[11px]">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${freshnessBadge(activeSatLayer.freshness).cls}`}>
                  {freshnessBadge(activeSatLayer.freshness).label}
                </span>
                {activeSatLayer.cloudCoverPct != null && (
                  <span className="inline-flex items-center gap-0.5 text-[9px] font-mono px-1.5 py-0.5 rounded bg-white dark:bg-forest-900 border border-stonehill-200 dark:border-forest-700">
                    <Cloud className="w-2.5 h-2.5" /> {activeSatLayer.cloudCoverPct}% cloud
                  </span>
                )}
              </div>
              <p className="font-bold text-forest-950 dark:text-stonehill-50 truncate">{activeSatLayer.name}</p>
              <p className="text-[10px] font-mono text-stonehill-500 dark:text-forest-400">
                {activeSatLayer.acquisitionDate} · {activeSatLayer.resolution}
              </p>
            </div>
            <button
              onClick={() => onSelectPrimaryLayer(null)}
              className="p-1 rounded text-stonehill-500 hover:text-rose-500 shrink-0"
              title="Turn off satellite overlay"
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between text-[10px] text-stonehill-600 dark:text-forest-300 mb-0.5">
              <span className="flex items-center gap-1"><SlidersHorizontal className="w-3 h-3" /> Overlay Opacity</span>
              <span className="font-mono font-semibold">{Math.round(satOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.05"
              value={satOpacity}
              onChange={(e) => onChangeOpacity(parseFloat(e.target.value))}
              className="w-full accent-forest-700"
            />
          </div>

          {activeSatLayer.category === 'ndvi' && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-semibold text-forest-900 dark:text-forest-200">
                <span className="flex items-center gap-1"><Trees className="w-3 h-3 text-emerald-600" /> NDVI Vegetation Index</span>
                <span className="font-mono font-normal">-0.2 → +0.8</span>
              </div>
              <div
                className="h-2 rounded-full w-full"
                style={{ background: 'linear-gradient(90deg, #a50026 0%, #f46d43 22%, #fee08b 45%, #a6d96a 70%, #006837 100%)' }}
              />
              <div className="flex justify-between text-[9px] text-stonehill-500">
                <span>Snow/Bare</span>
                <span>Sparse</span>
                <span>Tea/Forest</span>
              </div>
            </div>
          )}

          <div className="flex items-center gap-1.5 pt-1">
            <button
              onClick={() => exportSatelliteGeojson(activeSatLayer, bbox)}
              className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-forest-700 hover:bg-forest-800 text-white text-[10px] font-semibold"
            >
              <Download className="w-3 h-3" /> Metadata GeoJSON
            </button>
            <button
              onClick={onExportPng}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-forest-800 border border-stonehill-300 dark:border-forest-700 text-[10px] font-semibold"
              title="Export current map snapshot as PNG"
            >
              <Camera className="w-3 h-3" /> PNG
            </button>
          </div>
          <p className="text-[9px] text-stonehill-500 dark:text-forest-400 leading-tight flex items-start gap-1">
            <Info className="w-2.5 h-2.5 shrink-0 mt-0.5" />
            <span>
              {activeSatLayer.attribution} · {activeSatLayer.licence}{' '}
              <a href={activeSatLayer.docsUrl} target="_blank" rel="noreferrer" className="underline inline-flex items-center gap-0.5">
                docs <ExternalLink className="w-2 h-2" />
              </a>
            </span>
          </p>
        </div>
      )}

      {/* TAB 1: STATIC & MULTI-YEAR SOURCES */}
      {subTab === 'sources' && (
        <div className="space-y-3">
          {/* NASA GIBS Date Selector */}
          <div className="p-2.5 rounded-xl bg-stonehill-100/80 dark:bg-forest-950/60 border border-stonehill-200 dark:border-forest-800 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 flex items-center gap-1">
                <Calendar className="w-3 h-3" /> NASA GIBS Date
              </span>
              <button
                onClick={() => handleGibsDateChange('latest')}
                className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                  gibsDate === 'latest' ? 'bg-emerald-700 text-white' : 'bg-white dark:bg-forest-800 border border-stonehill-300 dark:border-forest-700'
                }`}
              >
                Latest NRT
              </button>
            </div>
            <input
              type="date"
              value={gibsDate === 'latest' ? '' : gibsDate}
              max={new Date().toISOString().slice(0, 10)}
              min="2015-01-01"
              onChange={(e) => handleGibsDateChange(e.target.value)}
              className="w-full px-2 py-1 text-xs font-mono rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700"
            />
          </div>

          {/* EOX Sentinel-2 Multi-Year Selector */}
          <div className="p-2.5 rounded-xl bg-stonehill-100/80 dark:bg-forest-950/60 border border-stonehill-200 dark:border-forest-800 space-y-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 block">
              Sentinel-2 Cloudless Archive (10m)
            </span>
            <div className="grid grid-cols-4 gap-1">
              {EOX_AVAILABLE_YEARS.map((yr) => (
                <button
                  key={yr}
                  onClick={() => handleEoxYearChange(yr)}
                  className={`py-1 rounded-lg text-[11px] font-mono font-semibold border transition ${
                    eoxYear === yr && activeSatLayer?.provider === 'eox-sentinel2'
                      ? 'bg-forest-700 text-white border-forest-700'
                      : 'bg-white dark:bg-forest-950 border-stonehill-200 dark:border-forest-800 hover:border-forest-500'
                  }`}
                >
                  {yr}
                </button>
              ))}
            </div>
          </div>

          {/* Layer cards */}
          <div className="space-y-1.5 max-h-[280px] overflow-y-auto pr-1">
            {staticLayers.map((layer) => {
              const active = activeSatLayer?.id === layer.id;
              const fb = freshnessBadge(layer.freshness);
              return (
                <button
                  key={layer.id}
                  onClick={() => onSelectPrimaryLayer(active ? null : layer)}
                  className={`w-full text-left p-2.5 rounded-xl border transition ${
                    active
                      ? 'bg-forest-50 dark:bg-forest-800/80 border-forest-600'
                      : 'bg-white/80 dark:bg-forest-950/50 border-stonehill-200 dark:border-forest-800 hover:border-forest-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-forest-950 dark:text-stonehill-50 truncate">{layer.name}</span>
                    <span className={`text-[8px] px-1.5 py-0.5 rounded font-bold shrink-0 ${fb.cls}`}>{fb.label}</span>
                  </div>
                  <p className="text-[10px] text-stonehill-500 dark:text-forest-400 mt-0.5 leading-snug">
                    {layer.resolution} · {layer.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: LIVE STAC SCENES (S2 L2A, S1 RADAR, LANDSAT) */}
      {subTab === 'scenes' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-3 gap-1">
            {[
              { id: 'sentinel-2-l2a', label: 'S2 Optical', icon: Sparkles },
              { id: 'sentinel-1-rtc', label: 'S1 Radar', icon: Radar },
              { id: 'landsat-c2-l2', label: 'Landsat', icon: Satellite },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => {
                  setCollection(id as any);
                  runSearch(id as any);
                }}
                className={`flex flex-col items-center gap-0.5 py-2 rounded-xl border text-[10px] font-semibold transition ${
                  collection === id
                    ? 'bg-forest-700 text-white border-forest-700'
                    : 'bg-white dark:bg-forest-950 border-stonehill-200 dark:border-forest-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <div>
              <label className="text-[9px] uppercase font-semibold text-stonehill-500">From</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-2 py-1 font-mono rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700"
              />
            </div>
            <div>
              <label className="text-[9px] uppercase font-semibold text-stonehill-500">To</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-2 py-1 font-mono rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700"
              />
            </div>
          </div>

          {collection !== 'sentinel-1-rtc' && (
            <div>
              <div className="flex justify-between text-[10px] text-stonehill-600 dark:text-forest-300">
                <span className="flex items-center gap-1"><Cloud className="w-3 h-3" /> Max Cloud Cover</span>
                <span className="font-mono font-semibold">{maxCloud}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={maxCloud}
                onChange={(e) => setMaxCloud(Number(e.target.value))}
                className="w-full accent-forest-700"
              />
            </div>
          )}

          <button
            onClick={() => runSearch()}
            disabled={loadingScenes}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-forest-700 hover:bg-forest-800 disabled:opacity-50 text-white text-xs font-semibold"
          >
            {loadingScenes ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            {loadingScenes ? 'Searching STAC...' : 'Search Scenes in Current View'}
          </button>

          {stacSource && (
            <p className="text-[10px] text-stonehill-500 dark:text-forest-400">
              Catalog: <strong>{stacSource}</strong> · {scenes.length} scene(s)
            </p>
          )}
          {stacWarning && (
            <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-[10px] text-amber-800 dark:text-amber-200 flex gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {stacWarning}
            </div>
          )}
          {searchError && (
            <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-[10px] text-rose-700 dark:text-rose-200">
              {searchError}
            </div>
          )}

          <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
            {scenes.map((sc) => (
              <div
                key={sc.id}
                className="p-2.5 rounded-xl bg-stonehill-100/90 dark:bg-forest-950/60 border border-stonehill-200 dark:border-forest-800 space-y-1.5 text-[11px]"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono font-bold text-forest-950 dark:text-stonehill-50">{sc.dateShort}</span>
                  {sc.cloudCoverPct != null ? (
                    <span
                      className={`text-[9px] font-mono px-1.5 py-0.5 rounded font-semibold ${
                        sc.cloudCoverPct < 15
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                          : sc.cloudCoverPct < 40
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
                          : 'bg-stonehill-200 text-stonehill-700 dark:bg-stonehill-800 dark:text-stonehill-200'
                      }`}
                    >
                      {sc.cloudCoverPct}% cloud
                    </span>
                  ) : (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-200 font-semibold">
                      SAR · Cloud-free
                    </span>
                  )}
                </div>
                <p className="text-[9px] font-mono text-stonehill-500 truncate">{sc.id}</p>
                <div className="flex flex-wrap gap-1">
                  {sc.collection === 'sentinel-1-rtc' ? (
                    <>
                      <button
                        onClick={() => onSelectPrimaryLayer(buildLayerFromStacScene(sc, 'vv'))}
                        className="px-2 py-1 rounded bg-forest-700 text-white text-[10px] font-semibold"
                      >
                        Load VV Radar
                      </button>
                      <button
                        onClick={() => onSelectPrimaryLayer(buildLayerFromStacScene(sc, 'vh'))}
                        className="px-2 py-1 rounded bg-ridge-600 text-white text-[10px] font-semibold"
                      >
                        VH
                      </button>
                      <button
                        onClick={() => {
                          onSelectCompareLayer(buildLayerFromStacScene(sc, 'vv'));
                          onToggleCompare(true);
                        }}
                        className="px-2 py-1 rounded bg-white dark:bg-forest-800 border border-stonehill-300 dark:border-forest-700 text-[10px] font-semibold"
                      >
                        Compare
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => onSelectPrimaryLayer(buildLayerFromStacScene(sc, 'visual'))}
                        className="px-2 py-1 rounded bg-forest-700 text-white text-[10px] font-semibold"
                      >
                        True Color
                      </button>
                      <button
                        onClick={() => onSelectPrimaryLayer(buildLayerFromStacScene(sc, 'ndvi'))}
                        className="px-2 py-1 rounded bg-emerald-700 text-white text-[10px] font-semibold"
                      >
                        NDVI
                      </button>
                      {sc.collection === 'sentinel-2-l2a' && (
                        <button
                          onClick={() => onSelectPrimaryLayer(buildLayerFromStacScene(sc, 'false-color'))}
                          className="px-2 py-1 rounded bg-terracotta-600 text-white text-[10px] font-semibold"
                        >
                          NIR
                        </button>
                      )}
                      <button
                        onClick={() => {
                          onSelectCompareLayer(buildLayerFromStacScene(sc, 'visual'));
                          onToggleCompare(true);
                        }}
                        className="px-2 py-1 rounded bg-white dark:bg-forest-800 border border-stonehill-300 dark:border-forest-700 text-[10px] font-semibold"
                      >
                        Compare
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: SPLIT-SCREEN COMPARISON */}
      {subTab === 'compare' && (
        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-stonehill-100/90 dark:bg-forest-950/60 border border-stonehill-200 dark:border-forest-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-forest-950 dark:text-stonehill-50 flex items-center gap-1.5">
                <Columns2 className="w-4 h-4 text-forest-700 dark:text-forest-300" />
                Split-Screen Swipe
              </span>
              <button
                onClick={() => onToggleCompare(!compareEnabled)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition ${
                  compareEnabled ? 'bg-forest-700 text-white' : 'bg-stonehill-300 dark:bg-forest-800 text-stonehill-700 dark:text-forest-200'
                }`}
              >
                {compareEnabled ? 'ACTIVE' : 'OFF'}
              </button>
            </div>
            <p className="text-[10px] text-stonehill-500 dark:text-forest-400 leading-snug">
              Drag the vertical slider on the map to compare historical years, optical vs radar, or true color vs NDVI.
            </p>
          </div>

          <div className="space-y-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500">
              One-Click Comparisons
            </span>
            <button
              onClick={() => {
                onSelectPrimaryLayer(buildStaticSatelliteLayers('latest', 2018).find((l) => l.provider === 'eox-sentinel2')!);
                onSelectCompareLayer(buildStaticSatelliteLayers('latest', 2024).find((l) => l.provider === 'eox-sentinel2')!);
                onToggleCompare(true);
              }}
              className="w-full text-left p-2.5 rounded-xl bg-white dark:bg-forest-950 border border-stonehill-200 dark:border-forest-800 hover:border-forest-500 text-xs font-semibold"
            >
              Sentinel-2: 2018 vs 2024
              <span className="block text-[10px] font-normal text-stonehill-500">Track 6 years of Eastern Himalayan land change</span>
            </button>
            <button
              onClick={() => {
                onSelectPrimaryLayer(buildStaticSatelliteLayers('latest', 2024).find((l) => l.provider === 'eox-sentinel2')!);
                onSelectCompareLayer(buildStaticSatelliteLayers('latest', 2024).find((l) => l.id === 'nasa-modis-ndvi')!);
                onToggleCompare(true);
              }}
              className="w-full text-left p-2.5 rounded-xl bg-white dark:bg-forest-950 border border-stonehill-200 dark:border-forest-800 hover:border-forest-500 text-xs font-semibold"
            >
              Optical vs Vegetation (NDVI)
              <span className="block text-[10px] font-normal text-stonehill-500">Sentinel-2 2024 vs NASA MODIS 8-Day NDVI</span>
            </button>
            <button
              onClick={() => {
                onSelectPrimaryLayer(buildStaticSatelliteLayers('latest', 2024).find((l) => l.provider === 'eox-sentinel2')!);
                onSelectCompareLayer(buildStaticSatelliteLayers('latest', 2024).find((l) => l.id === 'nasa-modis-721')!);
                onToggleCompare(true);
              }}
              className="w-full text-left p-2.5 rounded-xl bg-white dark:bg-forest-950 border border-stonehill-200 dark:border-forest-800 hover:border-forest-500 text-xs font-semibold"
            >
              True Color vs False Color 7-2-1
              <span className="block text-[10px] font-normal text-stonehill-500">Highlight snowpack, rivers & burn scars</span>
            </button>
          </div>

          {compareEnabled && (
            <div className="p-2.5 rounded-xl bg-forest-50 dark:bg-forest-950/70 border border-forest-200 dark:border-forest-800 text-[10px] space-y-1">
              <p><strong>Left:</strong> {activeSatLayer?.name || 'Base Map'}</p>
              <p><strong>Right:</strong> {compareLayer?.name || 'None selected'}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
