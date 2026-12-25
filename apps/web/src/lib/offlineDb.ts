// IndexedDB storage for PAHMA offline packages, saved locations, and sync queue

const DB_NAME = 'pahma-offline-db';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('packages')) db.createObjectStore('packages', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('saved_locations')) db.createObjectStore('saved_locations', { keyPath: 'localId' });
      if (!db.objectStoreNames.contains('saved_routes')) db.createObjectStore('saved_routes', { keyPath: 'localId' });
      if (!db.objectStoreNames.contains('sync_queue')) db.createObjectStore('sync_queue', { keyPath: 'id', autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putRecord(store: string, value: any): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getAllRecords<T>(store: string): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function deleteRecord(store: string, key: IDBValidKey): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export const offlineDb = {
  savePackage: (id: string, bundle: any) =>
    putRecord('packages', { id, downloadedAt: new Date().toISOString(), sizeKb: Math.round(JSON.stringify(bundle).length / 1024), bundle }),
  listPackages: () => getAllRecords<{ id: string; downloadedAt: string; sizeKb: number; bundle: any }>('packages'),
  removePackage: (id: string) => deleteRecord('packages', id),

  saveLocalLocation: (loc: any) => putRecord('saved_locations', { ...loc, localId: loc.localId || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }),
  listLocalLocations: () => getAllRecords<any>('saved_locations'),
  removeLocalLocation: (localId: string) => deleteRecord('saved_locations', localId),

  saveLocalRoute: (rt: any) => putRecord('saved_routes', { ...rt, localId: rt.localId || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }),
  listLocalRoutes: () => getAllRecords<any>('saved_routes'),
  removeLocalRoute: (localId: string) => deleteRecord('saved_routes', localId),

  enqueueSync: (action: { type: 'save_location' | 'save_route' | 'contribution'; payload: any }) =>
    putRecord('sync_queue', { ...action, createdAt: new Date().toISOString() }),
  getSyncQueue: () => getAllRecords<any>('sync_queue'),
  removeSyncItem: (id: number) => deleteRecord('sync_queue', id),
};

export function tileUrlsForBbox(bbox: [number, number, number, number], minZ: number, maxZ: number, template: string): string[] {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  const urls: string[] = [];
  const lon2x = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * Math.pow(2, z));
  const lat2y = (lat: number, z: number) =>
    Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * Math.pow(2, z));

  for (let z = minZ; z <= maxZ; z++) {
    const x0 = lon2x(minLng, z);
    const x1 = lon2x(maxLng, z);
    const y0 = lat2y(maxLat, z);
    const y1 = lat2y(minLat, z);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        urls.push(template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
        if (urls.length >= 160) return urls; // Keep PWA cache courteous to open tile servers
      }
    }
  }
  return urls;
}
