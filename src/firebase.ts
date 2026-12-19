import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  DEFAULT_CRAFT,
  type HullId,
  type PlayerProfile,
  type TournamentDoc,
  type TournamentEntry,
  type TrackId,
  type TrackRecord,
  type WatercraftConfig,
} from './types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connectivity validation required by Firebase Integration Skill
async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await firebaseSignOut(auth);
}

// Sanitization helpers synchronized verbatim with firebase-blueprint.json & firestore.rules
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const VALID_HULLS: HullId[] = ['viper', 'marlin', 'titan', 'phantom', 'apex'];
const VALID_DECALS = ['stripe', 'chevron', 'wave', 'carbon'] as const;
const VALID_TRACKS: TrackId[] = [
  'dolphin-cove',
  'drake-marina',
  'glacier-bay',
  'typhoon-atoll',
  'amazon-basin',
  'venice-canals',
  'prism-reef',
  'aegean-caldera',
  'kyoto-lanterns',
  'sahara-oasis',
  'biolum-lagoon',
];

export function sanitizeRacerName(raw: string): string {
  const cleaned = raw.trim().slice(0, 24);
  return cleaned.length >= 2 ? cleaned : 'Wave Rider';
}

export function sanitizeCraft(craft: WatercraftConfig, allowAdminUnlock = false): WatercraftConfig {
  let hullId = VALID_HULLS.includes(craft.hullId) ? craft.hullId : DEFAULT_CRAFT.hullId;
  if (hullId === 'apex' && !allowAdminUnlock) {
    hullId = DEFAULT_CRAFT.hullId;
  }
  const decalStyle = (VALID_DECALS as readonly string[]).includes(craft.decalStyle)
    ? craft.decalStyle
    : DEFAULT_CRAFT.decalStyle;
  const primaryColor = HEX_COLOR_RE.test(craft.primaryColor) ? craft.primaryColor : DEFAULT_CRAFT.primaryColor;
  const accentColor = HEX_COLOR_RE.test(craft.accentColor) ? craft.accentColor : DEFAULT_CRAFT.accentColor;
  const trimColor = HEX_COLOR_RE.test(craft.trimColor) ? craft.trimColor : DEFAULT_CRAFT.trimColor;
  const numberPlate = Math.max(1, Math.min(99, Math.round(craft.numberPlate || 64)));
  let engineTune = Math.max(1, Math.min(5, Math.round(craft.engineTune || 4)));
  let handlingTune = Math.max(1, Math.min(5, Math.round(craft.handlingTune || 3)));
  let stabilityTune = Math.max(1, Math.min(5, Math.round(craft.stabilityTune || 3)));

  if (!allowAdminUnlock) {
    let over = engineTune + handlingTune + stabilityTune - 10;
    while (over > 0) {
      if (stabilityTune > 1) {
        stabilityTune--;
      } else if (handlingTune > 1) {
        handlingTune--;
      } else if (engineTune > 1) {
        engineTune--;
      } else {
        break;
      }
      over--;
    }
  }

  return {
    hullId,
    primaryColor,
    accentColor,
    trimColor,
    decalStyle,
    numberPlate,
    engineTune,
    handlingTune,
    stabilityTune,
  };
}

export async function loadOrCreateProfile(user: User, fallbackCraft: WatercraftConfig): Promise<PlayerProfile> {
  const path = `profiles/${user.uid}`;
  const ref = doc(db, 'profiles', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: user.uid,
        racerName: sanitizeRacerName(String(data.racerName ?? user.displayName ?? 'Wave Rider')),
        craft: sanitizeCraft((data.craft as WatercraftConfig) ?? fallbackCraft),
        totalRaces: Number(data.totalRaces ?? 0),
        totalWins: Number(data.totalWins ?? 0),
      };
    }

    const racerName = sanitizeRacerName(user.displayName?.split(' ')[0] ?? 'Wave Rider');
    const craft = sanitizeCraft(fallbackCraft);
    await setDoc(ref, {
      uid: user.uid,
      racerName,
      craft,
      totalRaces: 0,
      totalWins: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { uid: user.uid, racerName, craft, totalRaces: 0, totalWins: 0 };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveProfileCraft(
  uid: string,
  racerName: string,
  craft: WatercraftConfig
): Promise<void> {
  const path = `profiles/${uid}`;
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      racerName: sanitizeRacerName(racerName),
      craft: sanitizeCraft(craft),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function incrementProfileStats(uid: string, won: boolean, current: PlayerProfile): Promise<void> {
  const path = `profiles/${uid}`;
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      totalRaces: current.totalRaces + 1,
      totalWins: current.totalWins + (won ? 1 : 0),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchTrackRecords(trackId: TrackId): Promise<TrackRecord[]> {
  const path = 'records';
  try {
    const q = query(
      collection(db, path),
      where('isPublic', '==', true),
      where('trackId', '==', trackId),
      limit(50)
    );
    const snap = await getDocs(q);
    const rows: TrackRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        uid: String(data.uid),
        racerName: String(data.racerName),
        trackId: data.trackId as TrackId,
        mode: data.mode === 'time_trial' ? 'time_trial' : 'race',
        totalTimeMs: Number(data.totalTimeMs),
        bestLapMs: Number(data.bestLapMs),
        craftHull: (data.craftHull as HullId) ?? 'viper',
        craftColor: String(data.craftColor ?? '#0ea5e9'),
        isPublic: true,
        updatedAt: data.updatedAt,
      };
    });
    rows.sort((a, b) => a.totalTimeMs - b.totalTimeMs);
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllPublicRecords(): Promise<TrackRecord[]> {
  const path = 'records';
  try {
    const q = query(collection(db, path), where('isPublic', '==', true), limit(100));
    const snap = await getDocs(q);
    const rows: TrackRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        uid: String(data.uid),
        racerName: String(data.racerName),
        trackId: data.trackId as TrackId,
        mode: data.mode === 'time_trial' ? 'time_trial' : 'race',
        totalTimeMs: Number(data.totalTimeMs),
        bestLapMs: Number(data.bestLapMs),
        craftHull: (data.craftHull as HullId) ?? 'viper',
        craftColor: String(data.craftColor ?? '#0ea5e9'),
        isPublic: true,
        updatedAt: data.updatedAt,
      };
    });
    rows.sort((a, b) => a.totalTimeMs - b.totalTimeMs);
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Upserts a player's Personal Record for a track + mode only if it improves on their stored best.
 * Returns true if a new Personal Record was set.
 */
export async function submitTrackRecord(params: {
  uid: string;
  racerName: string;
  trackId: TrackId;
  mode: 'race' | 'time_trial';
  totalTimeMs: number;
  bestLapMs: number;
  craft: WatercraftConfig;
}): Promise<boolean> {
  const recordId = `${params.trackId}_${params.mode}_${params.uid}`;
  const path = `records/${recordId}`;
  const ref = doc(db, 'records', recordId);
  const cleanCraft = sanitizeCraft(params.craft);
  const safeTotal = Math.max(10000, Math.min(3600000, Math.round(params.totalTimeMs)));
  const safeBestLap = Math.max(3000, Math.min(safeTotal, Math.round(params.bestLapMs || safeTotal / 3)));

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const prev = existingSnap.data();
      const prevTotal = Number(prev.totalTimeMs ?? Infinity);
      const prevLap = Number(prev.bestLapMs ?? Infinity);
      const improvedTotal = safeTotal < prevTotal;
      const improvedLap = safeBestLap < prevLap;
      if (!improvedTotal && !improvedLap) {
        return false;
      }
      await updateDoc(ref, {
        racerName: sanitizeRacerName(params.racerName),
        totalTimeMs: improvedTotal ? safeTotal : prevTotal,
        bestLapMs: improvedLap ? safeBestLap : prevLap,
        craftHull: cleanCraft.hullId,
        craftColor: cleanCraft.primaryColor,
        updatedAt: serverTimestamp(),
      });
      return true;
    }

    await setDoc(ref, {
      uid: params.uid,
      racerName: sanitizeRacerName(params.racerName),
      trackId: params.trackId,
      mode: params.mode,
      totalTimeMs: safeTotal,
      bestLapMs: safeBestLap,
      craftHull: cleanCraft.hullId,
      craftColor: cleanCraft.primaryColor,
      isPublic: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchTournaments(): Promise<TournamentDoc[]> {
  const path = 'tournaments';
  try {
    const q = query(collection(db, path), where('isPublic', '==', true), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title),
        hostUid: String(data.hostUid),
        hostName: String(data.hostName),
        trackIds: (Array.isArray(data.trackIds) ? data.trackIds : ['dolphin-cove']) as TrackId[],
        status: (data.status as TournamentDoc['status']) ?? 'open',
        maxEntries: Number(data.maxEntries ?? 16),
        isPublic: true,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchTournamentEntries(tournamentId: string): Promise<TournamentEntry[]> {
  const path = `tournaments/${tournamentId}/entries`;
  try {
    const q = query(collection(db, 'tournaments', tournamentId, 'entries'), where('isPublic', '==', true), limit(32));
    const snap = await getDocs(q);
    const list: TournamentEntry[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid),
        racerName: String(data.racerName),
        craftHull: (data.craftHull as HullId) ?? 'viper',
        craftColor: String(data.craftColor ?? '#0ea5e9'),
        points: Number(data.points ?? 0),
        totalTimeMs: Number(data.totalTimeMs ?? 0),
        bestLapMs: Number(data.bestLapMs ?? 0),
        completedTracks: (Array.isArray(data.completedTracks) ? data.completedTracks : []) as TrackId[],
        isPublic: true,
        updatedAt: data.updatedAt,
      };
    });
    list.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      return (a.totalTimeMs || Infinity) - (b.totalTimeMs || Infinity);
    });
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createTournament(params: {
  title: string;
  hostUid: string;
  hostName: string;
  trackIds: TrackId[];
  maxEntries: number;
}): Promise<string> {
  const cleanTracks = params.trackIds.filter((t) => VALID_TRACKS.includes(t)).slice(0, 4);
  const tracks = cleanTracks.length > 0 ? cleanTracks : (['dolphin-cove'] as TrackId[]);
  const tournamentId = `cup_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `tournaments/${tournamentId}`;
  const cleanTitle = params.title.trim().slice(0, 48);

  try {
    await setDoc(doc(db, 'tournaments', tournamentId), {
      title: cleanTitle.length >= 3 ? cleanTitle : 'Pacific Open Cup',
      hostUid: params.hostUid,
      hostName: sanitizeRacerName(params.hostName),
      trackIds: tracks,
      status: 'open',
      maxEntries: Math.max(4, Math.min(32, Math.round(params.maxEntries || 16))),
      isPublic: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return tournamentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTournamentStatus(
  tournamentId: string,
  status: 'active' | 'completed'
): Promise<void> {
  const path = `tournaments/${tournamentId}`;
  try {
    await updateDoc(doc(db, 'tournaments', tournamentId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function registerAndSubmitTournamentLeg(params: {
  tournamentId: string;
  uid: string;
  racerName: string;
  craft: WatercraftConfig;
  trackId: TrackId;
  position: number;
  totalTimeMs: number;
  bestLapMs: number;
}): Promise<void> {
  const path = `tournaments/${params.tournamentId}/entries/${params.uid}`;
  const ref = doc(db, 'tournaments', params.tournamentId, 'entries', params.uid);
  const cleanCraft = sanitizeCraft(params.craft);
  const legPoints = params.position === 1 ? 100 : params.position === 2 ? 80 : params.position === 3 ? 65 : 50;
  const safeTotal = Math.max(10000, Math.min(3600000, Math.round(params.totalTimeMs)));
  const safeLap = Math.max(3000, Math.min(safeTotal, Math.round(params.bestLapMs || safeTotal / 3)));

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: params.uid,
        racerName: sanitizeRacerName(params.racerName),
        craftHull: cleanCraft.hullId,
        craftColor: cleanCraft.primaryColor,
        points: legPoints,
        totalTimeMs: safeTotal,
        bestLapMs: safeLap,
        completedTracks: [params.trackId],
        isPublic: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const prev = snap.data();
    const prevTracks: TrackId[] = Array.isArray(prev.completedTracks) ? prev.completedTracks : [];
    const alreadyDone = prevTracks.includes(params.trackId);
    const nextTracks = alreadyDone ? prevTracks : [...prevTracks, params.trackId].slice(0, 4);
    const nextPoints = alreadyDone
      ? Math.max(Number(prev.points ?? 0), legPoints)
      : Math.min(400, Number(prev.points ?? 0) + legPoints);
    const nextTotal = alreadyDone
      ? Math.min(Number(prev.totalTimeMs ?? safeTotal), safeTotal)
      : Number(prev.totalTimeMs ?? 0) + safeTotal;
    const prevLap = Number(prev.bestLapMs ?? 0);
    const nextLap = prevLap > 0 ? Math.min(prevLap, safeLap) : safeLap;

    await updateDoc(ref, {
      racerName: sanitizeRacerName(params.racerName),
      craftHull: cleanCraft.hullId,
      craftColor: cleanCraft.primaryColor,
      points: nextPoints,
      totalTimeMs: nextTotal,
      bestLapMs: nextLap,
      completedTracks: nextTracks,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function joinTournamentEntry(params: {
  tournamentId: string;
  uid: string;
  racerName: string;
  craft: WatercraftConfig;
}): Promise<void> {
  const path = `tournaments/${params.tournamentId}/entries/${params.uid}`;
  const ref = doc(db, 'tournaments', params.tournamentId, 'entries', params.uid);
  const cleanCraft = sanitizeCraft(params.craft);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) return;
    await setDoc(ref, {
      uid: params.uid,
      racerName: sanitizeRacerName(params.racerName),
      craftHull: cleanCraft.hullId,
      craftColor: cleanCraft.primaryColor,
      points: 0,
      totalTimeMs: 0,
      bestLapMs: 0,
      completedTracks: [],
      isPublic: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
