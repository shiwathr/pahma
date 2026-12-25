import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  CloudDownload,
  CloudOff,
  Download,
  HardDrive,
  LogOut,
  RefreshCw,
  Shield,
  Trash2,
  User as UserIcon,
  Wifi,
} from 'lucide-react';
import type { OfflinePackage, UserProfile } from '../types/pahma';
import { isStandaloneMode, pahmaApi, setStoredToken } from '../lib/api';
import { offlineDb, tileUrlsForBbox } from '../lib/offlineDb';

interface Props {
  user: UserProfile | null;
  isOnline: boolean;
  installPrompt: any;
  onAuthChange: (user: UserProfile | null) => void;
  onJumpToCoord: (lat: number, lng: number, zoom?: number) => void;
}

export const ProfileOfflinePanel: React.FC<Props> = ({
  user,
  isOnline,
  installPrompt,
  onAuthChange,
  onJumpToCoord,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authErr, setAuthErr] = useState<string | null>(null);

  const [packages, setPackages] = useState<OfflinePackage[]>([]);
  const [downloadedPkgs, setDownloadedPkgs] = useState<Record<string, { downloadedAt: string; sizeKb: number }>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [tileProgress, setTileProgress] = useState<string | null>(null);

  const [localLocations, setLocalLocations] = useState<any[]>([]);
  const [localRoutes, setLocalRoutes] = useState<any[]>([]);
  const [syncCount, setSyncCount] = useState(0);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const refreshLocal = async () => {
    const pkgs = await offlineDb.listPackages();
    const map: Record<string, { downloadedAt: string; sizeKb: number }> = {};
    pkgs.forEach((p) => {
      map[p.id] = { downloadedAt: p.downloadedAt, sizeKb: p.sizeKb };
    });
    setDownloadedPkgs(map);
    setLocalLocations(await offlineDb.listLocalLocations());
    setLocalRoutes(await offlineDb.listLocalRoutes());
    const q = await offlineDb.getSyncQueue();
    setSyncCount(q.length);
  };

  useEffect(() => {
    refreshLocal();
    pahmaApi
      .getOfflinePackages()
      .then((res) => setPackages(res.packages || []))
      .catch(() => {});

    const swHandler = (event: MessageEvent) => {
      if (event.data?.type === 'CACHE_PROGRESS') {
        setTileProgress(`Cached ${event.data.done}/${event.data.total} map tiles`);
        if (event.data.done === event.data.total) {
          setTimeout(() => setTileProgress(null), 2500);
        }
      }
    };
    navigator.serviceWorker?.addEventListener('message', swHandler);
    return () => navigator.serviceWorker?.removeEventListener('message', swHandler);
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr(null);
    try {
      const res =
        authMode === 'login'
          ? await pahmaApi.login(email, password)
          : await pahmaApi.register(email, password, displayName, 'en');
      setStoredToken(res.access_token);
      onAuthChange(res.user);
      setEmail('');
      setPassword('');
    } catch (err: any) {
      setAuthErr(err.message);
    }
  };

  const handleDownloadPackage = async (pkg: OfflinePackage) => {
    try {
      setDownloadingId(pkg.id);
      const bundle = await pahmaApi.downloadOfflineBundle(pkg.id);
      await offlineDb.savePackage(pkg.id, bundle);

      // Ask Service Worker to pre-cache OpenTopoMap raster tiles for offline viewing
      const tileTemplate =
        import.meta.env.VITE_OPENTOPOMAP_URL || 'https://tile.opentopomap.org/{z}/{x}/{y}.png';
      const urls = tileUrlsForBbox(
        pkg.bbox,
        pkg.recommended_zoom[0],
        Math.min(pkg.recommended_zoom[0] + 1, pkg.recommended_zoom[1]),
        tileTemplate
      );
      navigator.serviceWorker?.controller?.postMessage({ type: 'CACHE_TILES', urls });
      setTileProgress(`Queued ${urls.length} tiles for offline viewing...`);
      await refreshLocal();
    } catch (err: any) {
      setSyncMsg(`Package download failed: ${err.message}`);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleSyncQueue = async () => {
    if (!user) {
      setSyncMsg('Sign in to sync queued changes to server.');
      return;
    }
    const items = await offlineDb.getSyncQueue();
    let synced = 0;
    for (const item of items) {
      try {
        if (item.type === 'save_location') await pahmaApi.saveLocation(item.payload);
        if (item.type === 'save_route') await pahmaApi.saveRoute(item.payload);
        if (item.type === 'contribution') await pahmaApi.submitContribution(item.payload);
        await offlineDb.removeSyncItem(item.id);
        synced++;
      } catch {
        break;
      }
    }
    setSyncMsg(`Synced ${synced} pending item(s).`);
    await refreshLocal();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-forest-950 dark:text-stonehill-50 flex items-center gap-1.5">
          <UserIcon className="w-4 h-4 text-forest-700 dark:text-forest-300" />
          Profile & Offline
        </h2>
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
            isOnline
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
              : 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200'
          }`}
        >
          {isOnline ? <Wifi className="w-3 h-3" /> : <CloudOff className="w-3 h-3" />}
          {isOnline ? 'Online' : 'Offline'}
        </span>
      </div>

      {/* PWA Install prompt */}
      {installPrompt && (
        <button
          onClick={() => installPrompt.prompt()}
          className="w-full py-2 rounded-xl bg-terracotta-600 hover:bg-terracotta-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm"
        >
          <Download className="w-3.5 h-3.5" /> Install PAHMA App (Android / Desktop PWA)
        </button>
      )}

      {/* Auth / Account Card */}
      {isStandaloneMode() && !user ? (
        <div className="p-3 rounded-xl bg-forest-50 dark:bg-forest-950/70 border border-forest-200 dark:border-forest-800 space-y-1.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-bold text-forest-900 dark:text-stonehill-50">Standalone Web Preview</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-forest-700 text-white text-[9px] uppercase font-semibold">
              <Shield className="w-2.5 h-2.5" /> Live OSM
            </span>
          </div>
          <p className="text-stonehill-600 dark:text-forest-300 leading-snug">
            Explore, Navigate (Valhalla), GIS, Terrain (Terrarium DEM), and Offline packages run live in your browser.
          </p>
          <p className="text-stonehill-500 dark:text-forest-400 leading-snug">
            Platform owner: <span className="font-mono">shiwathr@gmail.com</span>. Connect a FastAPI + PostGIS backend via{' '}
            <code className="font-mono">VITE_API_BASE_URL</code> to enable cloud login, moderation, and `.gpkg` export.
          </p>
        </div>
      ) : user ? (
        <div className="p-3 rounded-xl bg-forest-50 dark:bg-forest-950/70 border border-forest-200 dark:border-forest-800 space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-forest-950 dark:text-stonehill-50">{user.display_name}</p>
              <p className="text-[11px] text-stonehill-600 dark:text-forest-300">{user.email}</p>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-forest-700 text-white text-[10px] uppercase font-semibold">
              <Shield className="w-2.5 h-2.5" /> {user.role}
            </span>
          </div>
          <button
            onClick={() => {
              setStoredToken(null);
              onAuthChange(null);
            }}
            className="w-full py-1.5 rounded-lg bg-white dark:bg-forest-800 border border-stonehill-300 dark:border-forest-700 text-xs font-semibold flex items-center justify-center gap-1"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      ) : (
        <form onSubmit={handleAuth} className="p-3 rounded-xl bg-stonehill-100/90 dark:bg-forest-950/60 border border-stonehill-200 dark:border-forest-800 space-y-2">
          <div className="flex gap-1 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              className={`flex-1 py-1 rounded ${authMode === 'login' ? 'bg-forest-700 text-white' : 'text-stonehill-600'}`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setAuthMode('register')}
              className={`flex-1 py-1 rounded ${authMode === 'register' ? 'bg-forest-700 text-white' : 'text-stonehill-600'}`}
            >
              Register
            </button>
          </div>
          {authMode === 'register' && (
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Full name"
              className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700"
            />
          )}
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email address"
            className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700"
          />
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (min 8 chars)"
            className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-forest-950 border border-stonehill-300 dark:border-forest-700"
          />
          {authErr && <p className="text-[11px] text-rose-600">{authErr}</p>}
          <button
            type="submit"
            className="w-full py-2 rounded-lg bg-forest-700 hover:bg-forest-800 text-white text-xs font-semibold"
          >
            {authMode === 'login' ? 'Sign In' : 'Create Contributor Account'}
          </button>
        </form>
      )}

      {/* Offline Capabilities Clarity Banner */}
      <div className="p-2.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] space-y-1">
        <p className="font-semibold text-amber-900 dark:text-amber-200">Offline Viewing vs. Offline Routing</p>
        <p className="text-amber-800/90 dark:text-amber-300/90 leading-snug">
          <strong>Offline Map Viewing:</strong> Supported via cached map tiles + IndexedDB POIs/saved items.
        </p>
        <p className="text-amber-800/90 dark:text-amber-300/90 leading-snug">
          <strong>Offline Routing:</strong> Requires a local Valhalla tile graph (not available in browser-only PWA mode).
        </p>
      </div>

      {/* Sync Queue */}
      {syncCount > 0 && (
        <button
          onClick={handleSyncQueue}
          className="w-full py-2 rounded-xl bg-forest-100 dark:bg-forest-800 text-forest-900 dark:text-forest-100 text-xs font-semibold flex items-center justify-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Sync {syncCount} Pending Change(s)
        </button>
      )}
      {syncMsg && <p className="text-[11px] text-emerald-700 dark:text-emerald-300">{syncMsg}</p>}
      {tileProgress && <p className="text-[11px] font-mono text-forest-700 dark:text-forest-300">{tileProgress}</p>}

      {/* Regional Offline Packages */}
      <div className="space-y-2 pt-2 border-t border-stonehill-200 dark:border-forest-800">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 dark:text-forest-400 flex items-center gap-1">
          <HardDrive className="w-3.5 h-3.5" /> Regional Map Packages
        </span>
        <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
          {packages.map((pkg) => {
            const dl = downloadedPkgs[pkg.id];
            return (
              <div
                key={pkg.id}
                className="p-2.5 rounded-xl bg-stonehill-100/80 dark:bg-forest-950/60 border border-stonehill-200 dark:border-forest-800 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-forest-950 dark:text-stonehill-100 truncate">
                    {pkg.name_en} <span className="text-terracotta-600 font-normal text-[10px]">{pkg.name_ne}</span>
                  </p>
                  <p className="text-[10px] text-stonehill-500 font-mono">
                    {pkg.place_count} POIs · View ✓ · Route ✗
                    {dl ? ` · ${dl.sizeKb} KB saved` : ''}
                  </p>
                </div>
                {dl ? (
                  <button
                    onClick={async () => {
                      await offlineDb.removePackage(pkg.id);
                      await refreshLocal();
                    }}
                    className="p-1.5 rounded-lg text-emerald-700 hover:text-rose-500"
                    title="Downloaded (click to remove)"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    onClick={() => handleDownloadPackage(pkg)}
                    disabled={downloadingId === pkg.id}
                    className="px-2.5 py-1.5 rounded-lg bg-forest-700 hover:bg-forest-800 disabled:opacity-50 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0"
                  >
                    <CloudDownload className="w-3.5 h-3.5" />
                    {downloadingId === pkg.id ? '...' : 'Get'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Saved Locations & Routes */}
      <div className="space-y-2 pt-2 border-t border-stonehill-200 dark:border-forest-800">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 dark:text-forest-400 flex items-center gap-1">
          <Bookmark className="w-3.5 h-3.5" /> Saved Offline ({localLocations.length} places · {localRoutes.length} routes)
        </span>
        {localLocations.map((loc) => (
          <div key={loc.localId} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-stonehill-100 dark:bg-forest-950/60 text-xs">
            <button onClick={() => onJumpToCoord(loc.lat, loc.lng, 14)} className="text-left min-w-0 flex-1">
              <p className="font-medium truncate text-forest-950 dark:text-stonehill-100">{loc.name}</p>
              <p className="text-[10px] font-mono text-stonehill-500">{Number(loc.lat).toFixed(4)}, {Number(loc.lng).toFixed(4)}</p>
            </button>
            <button
              onClick={async () => {
                await offlineDb.removeLocalLocation(loc.localId);
                await refreshLocal();
              }}
              className="p-1 text-stonehill-400 hover:text-rose-500"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
