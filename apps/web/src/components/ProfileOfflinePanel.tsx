import React, { useEffect, useState } from 'react';
import {
  MapPin,
  Bookmark,
  CheckCircle2,
  CloudDownload,
  CloudOff,
  Download,
  HardDrive,
  LogOut,
  RefreshCw,
  Shield,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  Wifi,
} from 'lucide-react';
import type { OfflinePackage, UserProfile } from '../types/pahma';
import { isStandaloneMode, pahmaApi, setStoredToken } from '../lib/api';
import {
  OWNER_EMAIL,
  isOwnerUser,
  signInWithGooglePopup,
  signOutFirebase,
  type FirebaseUser,
} from '../lib/firebase';
import { permanentFeaturesToGeojson, type PermanentMapFeature } from '../lib/mapFeaturesDb';
import { offlineDb, tileUrlsForBbox } from '../lib/offlineDb';

interface Props {
  user: UserProfile | null;
  fbUser: FirebaseUser | null;
  permanentFeatures: PermanentMapFeature[];
  isOnline: boolean;
  installPrompt: any;
  onAuthChange: (user: UserProfile | null) => void;
  onJumpToCoord: (lat: number, lng: number, zoom?: number) => void;
  onSelectPermanentFeature: (f: PermanentMapFeature) => void;
  onStartPermanentDraw: (mode: 'pin' | 'line' | 'polygon') => void;
}

export const ProfileOfflinePanel: React.FC<Props> = ({
  user,
  fbUser,
  permanentFeatures,
  isOnline,
  installPrompt,
  onAuthChange,
  onJumpToCoord,
  onSelectPermanentFeature,
  onStartPermanentDraw,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleFallbackUrl, setGoogleFallbackUrl] = useState<string | null>(null);

  const isOwner = isOwnerUser(fbUser);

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

      {/* Google Sign-In / Owner Account Card */}
      <div className="p-3 rounded-xl bg-forest-50 dark:bg-forest-950/70 border border-forest-200 dark:border-forest-800 space-y-2.5 text-xs">
        {fbUser ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {fbUser.photoURL ? (
                  <img src={fbUser.photoURL} alt="" className="w-8 h-8 rounded-full border border-forest-300 shrink-0" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-forest-700 text-white flex items-center justify-center text-xs font-bold shrink-0">
                    {(fbUser.displayName || fbUser.email || 'U')[0].toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-bold text-forest-950 dark:text-stonehill-50 truncate">{fbUser.displayName || 'PAHMA Account'}</p>
                  <p className="text-[10px] text-stonehill-600 dark:text-forest-300 truncate">{fbUser.email}</p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] uppercase font-bold shrink-0 ${
                  isOwner ? 'bg-emerald-700 text-white' : 'bg-stonehill-200 text-stonehill-700 dark:bg-forest-800 dark:text-forest-200'
                }`}
              >
                <ShieldCheck className="w-2.5 h-2.5" /> {isOwner ? 'Owner' : 'Viewer'}
              </span>
            </div>

            {isOwner ? (
              <div className="space-y-1.5 pt-1">
                <p className="text-[10px] text-emerald-800 dark:text-emerald-300 font-medium">
                  Owner mapping unlocked — anything you add is saved permanently for everyone.
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    onClick={() => onStartPermanentDraw('pin')}
                    className="py-1.5 rounded-lg bg-forest-700 hover:bg-forest-800 text-white text-[11px] font-semibold"
                  >
                    + Pin
                  </button>
                  <button
                    onClick={() => onStartPermanentDraw('line')}
                    className="py-1.5 rounded-lg bg-forest-700 hover:bg-forest-800 text-white text-[11px] font-semibold"
                  >
                    + Line
                  </button>
                  <button
                    onClick={() => onStartPermanentDraw('polygon')}
                    className="py-1.5 rounded-lg bg-forest-700 hover:bg-forest-800 text-white text-[11px] font-semibold"
                  >
                    + Polygon
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[10px] text-stonehill-500 dark:text-forest-400">
                Signed in as viewer. Only platform owner (<span className="font-mono">{OWNER_EMAIL}</span>) can publish permanent map features.
              </p>
            )}

            <button
              onClick={() => signOutFirebase()}
              className="w-full py-1.5 rounded-lg bg-white dark:bg-forest-800 border border-stonehill-300 dark:border-forest-700 text-[11px] font-semibold flex items-center justify-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out of Google
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <span className="font-bold text-forest-950 dark:text-stonehill-50">Owner / Admin Google Login</span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-forest-700 text-white text-[9px] uppercase font-semibold">
                <Shield className="w-2.5 h-2.5" /> Google Auth
              </span>
            </div>
            <p className="text-[11px] text-stonehill-600 dark:text-forest-300 leading-snug">
              Sign in with Google (<span className="font-mono">{OWNER_EMAIL}</span>) to add, edit, and save permanent Pins, Lines & Polygons with photos and details.
            </p>
            <button
              type="button"
              disabled={googleBusy}
              onClick={async () => {
                setGoogleBusy(true);
                setAuthErr(null);
                setGoogleFallbackUrl(null);
                const res = await signInWithGooglePopup();
                if (res.error) setAuthErr(res.error);
                if (res.needsExternalBrowser && res.standaloneUrl) setGoogleFallbackUrl(res.standaloneUrl);
                setGoogleBusy(false);
              }}
              className="w-full py-2.5 rounded-xl bg-white hover:bg-stonehill-50 dark:bg-forest-900 dark:hover:bg-forest-800 text-forest-950 dark:text-stonehill-50 border border-stonehill-300 dark:border-forest-600 font-semibold text-xs flex items-center justify-center gap-2 shadow-sm transition"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              {googleBusy ? 'Signing in...' : 'Continue with Google'}
            </button>
            {authErr && <p className="text-[11px] text-rose-600 dark:text-rose-300">{authErr}</p>}
            {googleFallbackUrl && (
              <a
                href={googleFallbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block text-center py-1.5 rounded-lg bg-forest-700 text-white text-[11px] font-semibold"
              >
                Open in Browser to Sign In
              </a>
            )}
          </>
        )}
      </div>

      {/* Permanent Owner Map Features List */}
      <div className="space-y-2 pt-1">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-stonehill-500 dark:text-forest-400 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-emerald-600" /> Permanent Map Features ({permanentFeatures.length})
          </span>
          {permanentFeatures.length > 0 && (
            <button
              onClick={() => {
                const fc = permanentFeaturesToGeojson(permanentFeatures);
                const blob = new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'pahma_permanent_features.geojson';
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
              }}
              className="text-[10px] font-semibold text-forest-700 dark:text-forest-300 hover:underline"
            >
              Export GeoJSON
            </button>
          )}
        </div>
        {permanentFeatures.length === 0 ? (
          <p className="text-[11px] text-stonehill-500 dark:text-forest-400 italic">
            No permanent markers published yet. Sign in with Google as owner to add Pins, Lines & Polygons.
          </p>
        ) : (
          <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
            {permanentFeatures.map((pf) => (
              <button
                key={pf.id}
                onClick={() => {
                  onSelectPermanentFeature(pf);
                  onJumpToCoord(pf.centroidLat, pf.centroidLng, 15);
                }}
                className="w-full text-left p-2 rounded-lg bg-stonehill-100/80 dark:bg-forest-950/60 hover:bg-forest-50 dark:hover:bg-forest-800 border border-stonehill-200 dark:border-forest-800 flex items-center gap-2"
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: pf.color }} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold truncate text-forest-950 dark:text-stonehill-100">{pf.nameEn}</p>
                  <p className="text-[10px] text-stonehill-500 truncate">
                    {pf.featureType.toUpperCase()} · {pf.nameNe || pf.division || pf.category}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Optional Backend API Auth (hidden on standalone Vercel) */}
      {!isStandaloneMode() && !user && (
        <form onSubmit={handleAuth} className="p-3 rounded-xl bg-stonehill-100/90 dark:bg-forest-950/60 border border-stonehill-200 dark:border-forest-800 space-y-2">
          <div className="flex gap-1 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              className={`flex-1 py-1 rounded ${authMode === 'login' ? 'bg-forest-700 text-white' : 'text-stonehill-600'}`}
            >
              API Sign In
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

      {user && (
        <div className="p-3 rounded-xl bg-stonehill-100/90 dark:bg-forest-950/60 border border-stonehill-200 dark:border-forest-800 space-y-2">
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
            <LogOut className="w-3.5 h-3.5" /> Sign Out API
          </button>
        </div>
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
