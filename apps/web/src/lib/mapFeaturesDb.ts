import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  isOwnerUser,
  OWNER_EMAIL,
  type FirebaseUser,
} from './firebase';
import { lineDistanceM, polygonAreaM2 } from './geo';

export type PermanentFeatureType = 'pin' | 'line' | 'polygon';

export type MapFeatureCategory =
  | 'village'
  | 'tea_estate'
  | 'water'
  | 'road'
  | 'footpath'
  | 'school'
  | 'hospital'
  | 'tourism'
  | 'heritage'
  | 'agriculture'
  | 'hazard'
  | 'landmark';

export interface CategoryMeta {
  id: MapFeatureCategory;
  label: string;
  ne: string;
  color: string;
}

export const MAP_FEATURE_CATEGORIES: CategoryMeta[] = [
  { id: 'village', label: 'Village / Division', ne: 'गाउँ / डिभिजन', color: '#6E5A44' },
  { id: 'tea_estate', label: 'Tea Estate / Block', ne: 'चिया बगान', color: '#2C6A50' },
  { id: 'water', label: 'Water / Spring / River', ne: 'धारा / खोला / पानी', color: '#0284C7' },
  { id: 'road', label: 'Road / Motorable', ne: 'सडक', color: '#334155' },
  { id: 'footpath', label: 'Footpath / Trail', ne: 'गोरेटो बाटो', color: '#B85D3B' },
  { id: 'school', label: 'School / Education', ne: 'विद्यालय', color: '#2563EB' },
  { id: 'hospital', label: 'Hospital / Health', ne: 'अस्पताल / स्वास्थ्य', color: '#DC2626' },
  { id: 'tourism', label: 'Tourism / Viewpoint', ne: 'पर्यटन / भ्यूपोइन्ट', color: '#D97706' },
  { id: 'heritage', label: 'Monastery / Heritage', ne: 'गुम्बा / सम्पदा', color: '#7C3AED' },
  { id: 'agriculture', label: 'Agriculture / Farm', ne: 'खेतीपाती', color: '#65A30D' },
  { id: 'hazard', label: 'Landslide / Hazard', ne: 'पहिरो / जोखिम', color: '#BE123C' },
  { id: 'landmark', label: 'Landmark / Marker', ne: 'चिनारी / स्थान', color: '#153A2E' },
];

export const COLOR_SWATCHES = [
  '#153A2E', '#2C6A50', '#B85D3B', '#DC2626',
  '#D97706', '#0284C7', '#2563EB', '#7C3AED',
  '#65A30D', '#6E5A44', '#BE123C', '#334155',
];

export interface PermanentMapFeature {
  id: string;
  nameEn: string;
  nameNe: string;
  featureType: PermanentFeatureType;
  category: MapFeatureCategory;
  color: string;
  description: string;
  notes: string;
  division: string;
  elevationM: number | null;
  photoUrl: string;
  tags: string[];
  geometry: GeoJSON.Geometry;
  centroidLat: number;
  centroidLng: number;
  distanceM: number;
  areaM2: number;
  ownerId: string;
  sourceNote: string;
  verificationStatus: 'verified';
  createdAt?: any;
  updatedAt?: any;
}

export interface MapFeatureInput {
  nameEn: string;
  nameNe?: string;
  featureType: PermanentFeatureType;
  category: MapFeatureCategory;
  color: string;
  description?: string;
  notes?: string;
  division?: string;
  elevationM?: number | null;
  photoUrl?: string;
  tags?: string[];
  geometry: GeoJSON.Geometry;
  sourceNote?: string;
}

export function computeFeatureStats(geom: GeoJSON.Geometry): {
  centroidLat: number;
  centroidLng: number;
  distanceM: number;
  areaM2: number;
} {
  if (geom.type === 'Point') {
    return {
      centroidLat: Number(geom.coordinates[1]),
      centroidLng: Number(geom.coordinates[0]),
      distanceM: 0,
      areaM2: 0,
    };
  }
  if (geom.type === 'LineString') {
    const pts = geom.coordinates;
    const lat = pts.reduce((s, c) => s + c[1], 0) / pts.length;
    const lng = pts.reduce((s, c) => s + c[0], 0) / pts.length;
    return {
      centroidLat: lat,
      centroidLng: lng,
      distanceM: Number(lineDistanceM(pts).toFixed(2)),
      areaM2: 0,
    };
  }
  if (geom.type === 'Polygon' && geom.coordinates[0]?.length) {
    const ring = geom.coordinates[0];
    const pts = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
      ? ring.slice(0, -1)
      : ring;
    const lat = pts.reduce((s, c) => s + c[1], 0) / pts.length;
    const lng = pts.reduce((s, c) => s + c[0], 0) / pts.length;
    return {
      centroidLat: lat,
      centroidLng: lng,
      distanceM: Number(lineDistanceM(ring).toFixed(2)),
      areaM2: Number(polygonAreaM2(ring).toFixed(2)),
    };
  }
  return { centroidLat: 27.058, centroidLng: 88.2627, distanceM: 0, areaM2: 0 };
}

function cleanHttpsUrl(url?: string | null): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('https://')) {
    return trimmed.slice(0, 2048);
  }
  return '';
}

function validateGeometryJson(featureType: PermanentFeatureType, geometry: GeoJSON.Geometry): string {
  const expectedType =
    featureType === 'pin' ? 'Point' : featureType === 'line' ? 'LineString' : 'Polygon';
  if (!geometry || geometry.type !== expectedType) {
    throw new Error(`Geometry type "${geometry?.type || 'unknown'}" does not match feature type "${featureType}".`);
  }
  const geometryJson = JSON.stringify(geometry);
  if (geometryJson.length < 2 || geometryJson.length > 100000) {
    throw new Error('Geometry is too large (max 100,000 characters). Simplify the path or polygon and try again.');
  }
  return geometryJson;
}

export async function syncSignedInUserProfile(user: FirebaseUser): Promise<void> {
  if (!db) return;
  const safeDisplayName = (user.displayName || 'PAHMA User').trim().slice(0, 120) || 'PAHMA User';
  const safePhotoUrl = cleanHttpsUrl(user.photoURL);

  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName: safeDisplayName,
        photoURL: safePhotoUrl,
        role: 'user',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName: safeDisplayName,
        photoURL: safePhotoUrl,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Public profile sync skipped:', err);
  }

  if (user.email && user.emailVerified) {
    try {
      const privRef = doc(db, 'users_private', user.uid);
      const privSnap = await getDoc(privRef);
      if (!privSnap.exists()) {
        await setDoc(privRef, {
          uid: user.uid,
          email: user.email.trim().toLowerCase(),
          preferredLanguage: 'en',
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(privRef, {
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.warn('Private profile sync skipped:', err);
    }
  }
}

export function subscribePermanentFeatures(
  onData: (features: PermanentMapFeature[]) => void,
  onError?: (err: string) => void
): Unsubscribe {
  if (!db) {
    onData([]);
    return () => {};
  }
  const q = query(collection(db, 'map_features'), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const items: PermanentMapFeature[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        try {
          const geometry = JSON.parse(d.geometryJson) as GeoJSON.Geometry;
          items.push({
            id: docSnap.id,
            nameEn: String(d.nameEn || 'Unnamed'),
            nameNe: String(d.nameNe || ''),
            featureType: d.featureType as PermanentFeatureType,
            category: d.category as MapFeatureCategory,
            color: String(d.color || '#153A2E'),
            description: String(d.description || ''),
            notes: String(d.notes || ''),
            division: String(d.division || ''),
            elevationM: typeof d.elevationM === 'number' ? d.elevationM : null,
            photoUrl: cleanHttpsUrl(d.photoUrl),
            tags: Array.isArray(d.tags) ? d.tags.map(String) : [],
            geometry,
            centroidLat: Number(d.centroidLat),
            centroidLng: Number(d.centroidLng),
            distanceM: Number(d.distanceM || 0),
            areaM2: Number(d.areaM2 || 0),
            ownerId: String(d.ownerId || ''),
            sourceNote: String(d.sourceNote || ''),
            verificationStatus: 'verified',
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
          });
        } catch {
          // Skip malformed record gracefully
        }
      });
      onData(items);
    },
    (err) => {
      if (onError) onError(err.message);
      console.warn('map_features listener error:', err.message);
    }
  );
}

export async function createPermanentFeature(input: MapFeatureInput): Promise<string> {
  if (!auth || !db) throw new Error('Firebase is not configured.');
  const user = auth.currentUser;
  if (!isOwnerUser(user)) {
    throw new Error(`Only verified owner (${OWNER_EMAIL}) can add permanent map features.`);
  }
  const geometryJson = validateGeometryJson(input.featureType, input.geometry);
  const stats = computeFeatureStats(input.geometry);
  const payload = {
    nameEn: input.nameEn.trim().slice(0, 160),
    nameNe: (input.nameNe || '').trim().slice(0, 160),
    featureType: input.featureType,
    category: input.category,
    color: /^#[0-9a-fA-F]{6}$/.test(input.color) ? input.color : '#153A2E',
    description: (input.description || '').trim().slice(0, 2000),
    notes: (input.notes || '').trim().slice(0, 1000),
    division: (input.division || '').trim().slice(0, 120),
    elevationM: typeof input.elevationM === 'number' && !Number.isNaN(input.elevationM) ? input.elevationM : null,
    photoUrl: cleanHttpsUrl(input.photoUrl),
    tags: (input.tags || []).map((t) => t.trim().slice(0, 40)).filter(Boolean).slice(0, 12),
    geometryJson,
    centroidLat: stats.centroidLat,
    centroidLng: stats.centroidLng,
    distanceM: stats.distanceM,
    areaM2: stats.areaM2,
    ownerId: user!.uid,
    sourceNote: (input.sourceNote || 'Owner field mapping').trim().slice(0, 240),
    verificationStatus: 'verified' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = await addDoc(collection(db, 'map_features'), payload);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'map_features');
  }
}

export async function updatePermanentFeature(id: string, input: MapFeatureInput): Promise<void> {
  if (!auth || !db) throw new Error('Firebase is not configured.');
  const user = auth.currentUser;
  if (!isOwnerUser(user)) {
    throw new Error(`Only verified owner (${OWNER_EMAIL}) can edit permanent map features.`);
  }
  const geometryJson = validateGeometryJson(input.featureType, input.geometry);
  const stats = computeFeatureStats(input.geometry);
  const payload = {
    nameEn: input.nameEn.trim().slice(0, 160),
    nameNe: (input.nameNe || '').trim().slice(0, 160),
    category: input.category,
    color: /^#[0-9a-fA-F]{6}$/.test(input.color) ? input.color : '#153A2E',
    description: (input.description || '').trim().slice(0, 2000),
    notes: (input.notes || '').trim().slice(0, 1000),
    division: (input.division || '').trim().slice(0, 120),
    elevationM: typeof input.elevationM === 'number' && !Number.isNaN(input.elevationM) ? input.elevationM : null,
    photoUrl: cleanHttpsUrl(input.photoUrl),
    tags: (input.tags || []).map((t) => t.trim().slice(0, 40)).filter(Boolean).slice(0, 12),
    geometryJson,
    centroidLat: stats.centroidLat,
    centroidLng: stats.centroidLng,
    distanceM: stats.distanceM,
    areaM2: stats.areaM2,
    sourceNote: (input.sourceNote || 'Owner field mapping').trim().slice(0, 240),
    verificationStatus: 'verified' as const,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'map_features', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `map_features/${id}`);
  }
}

export async function deletePermanentFeature(id: string): Promise<void> {
  if (!auth || !db) throw new Error('Firebase is not configured.');
  const user = auth.currentUser;
  if (!isOwnerUser(user)) {
    throw new Error(`Only verified owner (${OWNER_EMAIL}) can delete permanent map features.`);
  }
  try {
    await deleteDoc(doc(db, 'map_features', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `map_features/${id}`);
  }
}

export function permanentFeaturesToGeojson(features: PermanentMapFeature[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: features.map((f) => ({
      type: 'Feature',
      id: f.id,
      properties: {
        id: f.id,
        name: f.nameEn,
        name_en: f.nameEn,
        name_ne: f.nameNe,
        feature_type: f.featureType,
        category: f.category,
        color: f.color,
        division: f.division,
        elevation_m: f.elevationM,
        description: f.description,
        notes: f.notes,
        photo_url: f.photoUrl,
        tags: f.tags.join(', '),
        distance_m: f.distanceM,
        area_m2: f.areaM2,
        source_note: f.sourceNote,
        verification_status: f.verificationStatus,
      },
      geometry: f.geometry,
    })),
  };
}
