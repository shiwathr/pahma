import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  History,
  Layers,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { StudioLayerItem, UserProfile } from '../types/pahma';
import { pahmaApi } from '../lib/api';
import { verificationBadge } from '../lib/geo';

interface Props {
  user: UserProfile | null;
  layers: StudioLayerItem[];
  activeStudioLayerIds: number[];
  onToggleStudioLayer: (layer: StudioLayerItem) => void;
  onRefreshLayers: () => void;
  onGoToProfile: () => void;
}

export const StudioPanel: React.FC<Props> = ({
  user,
  layers,
  activeStudioLayerIds,
  onToggleStudioLayer,
  onRefreshLayers,
  onGoToProfile,
}) => {
  const [subTab, setSubTab] = useState<'layers' | 'datasets' | 'upload'>('layers');
  const [datasets, setDatasets] = useState<any[]>([]);
  const [versions, setVersions] = useState<{ name: string; list: any[] } | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadSource, setUploadSource] = useState('Local field GPS survey');
  const [uploadLicence, setUploadLicence] = useState('CC-BY 4.0');
  const [uploadColor, setUploadColor] = useState('#2C6A50');
  const [msg, setMsg] = useState<string | null>(null);
  const [parsedGeojson, setParsedGeojson] = useState<any | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadDatasets = () => {
    pahmaApi.getDatasets().then((r) => setDatasets(r.items || [])).catch(() => {});
  };

  useEffect(() => {
    loadDatasets();
  }, []);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setMsg('Validating file...');
      const res = await pahmaApi.importFile(file, uploadSource, uploadLicence);
      setParsedGeojson(res);
      if (!uploadTitle) setUploadTitle(file.name.replace(/\.[^.]+$/, ''));
      setMsg(`Validated ${res.feature_count} features (${res.geometry_types.join(', ')}). Ready to publish.`);
    } catch (err: any) {
      setMsg(`Validation failed: ${err.message}`);
      setParsedGeojson(null);
    }
  };

  const handlePublish = async () => {
    if (!user) {
      onGoToProfile();
      return;
    }
    if (!parsedGeojson || !uploadTitle.trim()) return;
    try {
      await pahmaApi.createLayer({
        title: uploadTitle.trim(),
        category: 'custom',
        style_color: uploadColor,
        source: uploadSource,
        licence: uploadLicence,
        attribution: `${user.display_name} via PAHMA Studio`,
        is_published: true,
        geojson: parsedGeojson.geojson,
      });
      setMsg('Layer published to PAHMA Studio!');
      setParsedGeojson(null);
      setUploadTitle('');
      onRefreshLayers();
      loadDatasets();
      setSubTab('layers');
    } catch (err: any) {
      setMsg(`Publish failed: ${err.message}`);
    }
  };

  const handleVerifyDataset = async (id: number, status: string) => {
    try {
      await pahmaApi.adminVerifyDataset(id, status, `Status updated by ${user?.email}`);
      loadDatasets();
      onRefreshLayers();
      setMsg(`Dataset #${id} marked ${status}.`);
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-bold text-forest-950 dark:text-stonehill-50 flex items-center gap-1.5">
          <Database className="w-4 h-4 text-forest-700 dark:text-forest-300" />
          PAHMA Studio
        </h2>
        <p className="text-[11px] text-stonehill-600 dark:text-forest-300/80">
          Dataset provenance, versioning, layer publishing & verification.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-stonehill-200/70 dark:bg-forest-950/70 text-[11px] font-semibold">
        {[
          { id: 'layers', label: 'Layers' },
          { id: 'datasets', label: 'Provenance' },
          { id: 'upload', label: 'Publish' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id as any)}
            className={`py-1.5 rounded-lg transition ${
              subTab === t.id ? 'bg-forest-700 text-white' : 'text-stonehill-700 dark:text-forest-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {msg && (
        <div className="text-[11px] p-2 rounded-lg bg-forest-50 dark:bg-forest-800/70 text-forest-900 dark:text-forest-100 border border-forest-200 dark:border-forest-700">
          {msg}
        </div>
      )}

      {subTab === 'layers' && (
        <div className="space-y-2">
          {layers.length === 0 ? (
            <p className="text-xs text-stonehill-500 italic">No custom Studio layers published yet.</p>
          ) : (
            layers.map((l) => {
              const active = activeStudioLayerIds.includes(l.id);
              const badge = verificationBadge(l.verification_status);
              return (
                <div
                  key={l.id}
                  className="p-2.5 rounded-xl bg-stonehill-100/80 dark:bg-forest-950/60 border border-stonehill-200 dark:border-forest-800 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: l.style_color }} />
                        <p className="text-xs font-bold text-forest-950 dark:text-stonehill-50 truncate">{l.title}</p>
                      </div>
                      <p className="text-[10px] text-stonehill-500 dark:text-forest-400 font-mono">
                        {l.feature_count} features · v{l.version} · {l.provenance.licence}
                      </p>
                    </div>
                    <span className={`text-[9px] px-1.5 py-0.5 rounded-full shrink-0 ${badge.cls}`}>{badge.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => onToggleStudioLayer(l)}
                      className={`flex-1 py-1 rounded-lg text-[11px] font-semibold transition flex items-center justify-center gap-1 ${
                        active
                          ? 'bg-forest-700 text-white'
                          : 'bg-white dark:bg-forest-800 text-forest-900 dark:text-stonehill-100 border border-stonehill-300 dark:border-forest-700'
                      }`}
                    >
                      <Layers className="w-3 h-3" /> {active ? 'Visible on Map' : 'Show on Map'}
                    </button>
                    {(user?.role === 'admin' || user?.role === 'owner') && (
                      <button
                        onClick={async () => {
                          await pahmaApi.deleteLayer(l.id);
                          onRefreshLayers();
                        }}
                        className="p-1.5 rounded-lg text-stonehill-400 hover:text-rose-500"
                        title="Delete layer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {subTab === 'datasets' && (
        <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
          {datasets.map((ds) => {
            const badge = verificationBadge(ds.verification_status);
            return (
              <div
                key={ds.id}
                className="p-2.5 rounded-xl bg-stonehill-100/80 dark:bg-forest-950/60 border border-stonehill-200 dark:border-forest-800 space-y-1 text-[11px]"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-forest-950 dark:text-stonehill-50">{ds.name}</p>
                  <span className={`text-[9px] px-1.5 py-0.5 rounded-full shrink-0 ${badge.cls}`}>{badge.label}</span>
                </div>
                <p className="text-stonehill-600 dark:text-forest-300">Source: {ds.source}</p>
                <p className="text-stonehill-500 dark:text-forest-400">
                  Licence: {ds.licence} · Date: {ds.collection_date || 'N/A'} · v{ds.version}
                </p>
                <p className="text-[10px] text-stonehill-500">{ds.attribution}</p>
                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    onClick={async () => {
                      const v = await pahmaApi.getDatasetVersions(ds.id);
                      setVersions({ name: ds.name, list: v.versions });
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white dark:bg-forest-800 border border-stonehill-300 dark:border-forest-700 text-[10px] font-semibold"
                  >
                    <History className="w-3 h-3" /> Versions ({ds.version_count})
                  </button>
                  {user && (user.role === 'admin' || user.role === 'verifier' || user.role === 'owner') && (
                    <button
                      onClick={() => handleVerifyDataset(ds.id, 'verified')}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-700 text-white text-[10px] font-semibold"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Verify
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {versions && (
            <div className="p-2.5 rounded-xl bg-forest-50 dark:bg-forest-900 border border-forest-300 dark:border-forest-700 space-y-1 text-[10px]">
              <div className="flex justify-between font-semibold text-forest-900 dark:text-stonehill-100">
                <span>History: {versions.name}</span>
                <button onClick={() => setVersions(null)} className="text-terracotta-600">Close</button>
              </div>
              {versions.list.map((v) => (
                <div key={v.id} className="border-t border-forest-200 dark:border-forest-800 pt-1">
                  <span className="font-mono font-bold">v{v.version}</span> · {v.feature_count} features · {v.status}
                  <p className="text-stonehill-500">{v.changelog}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'upload' && (
        <div className="space-y-2.5">
          {!user && (
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px]">
              Sign in to publish datasets to PAHMA Studio.{' '}
              <button onClick={onGoToProfile} className="underline font-semibold text-terracotta-600">
                Go to Profile
              </button>
            </div>
          )}
          <input ref={fileRef} type="file" accept=".geojson,.json,.kml,.gpx" onChange={handleFileSelect} className="hidden" />
          <button
            onClick={() => fileRef.current?.click()}
            className="w-full py-2.5 rounded-xl border border-dashed border-forest-500 text-forest-800 dark:text-forest-200 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-forest-50 dark:hover:bg-forest-800/50"
          >
            <Upload className="w-4 h-4" /> Select & Validate GeoJSON / KML / GPX
          </button>
          <input
            type="text"
            value={uploadTitle}
            onChange={(e) => setUploadTitle(e.target.value)}
            placeholder="Layer Title (e.g. Tukvar Springs Survey)"
            className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700"
          />
          <input
            type="text"
            value={uploadSource}
            onChange={(e) => setUploadSource(e.target.value)}
            placeholder="Source (required for provenance)"
            className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={uploadLicence}
              onChange={(e) => setUploadLicence(e.target.value)}
              placeholder="Licence (e.g. CC-BY 4.0)"
              className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700"
            />
            <input
              type="color"
              value={uploadColor}
              onChange={(e) => setUploadColor(e.target.value)}
              className="w-10 h-8 rounded border border-stonehill-300 cursor-pointer"
              title="Layer color"
            />
          </div>
          <button
            onClick={handlePublish}
            disabled={!parsedGeojson || !uploadTitle.trim()}
            className="w-full py-2 rounded-xl bg-forest-700 hover:bg-forest-800 disabled:opacity-45 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Publish Layer to PAHMA
          </button>
          <p className="text-[10px] text-stonehill-500 flex items-center gap-1">
            <ShieldCheck className="w-3 h-3" /> All datasets require source, licence & attribution metadata.
          </p>
        </div>
      )}
    </div>
  );
};
