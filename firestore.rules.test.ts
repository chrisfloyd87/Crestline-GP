/**
 * Phase 0 Security TDD Test Matrix for Crestline GP Firestore Rules.
 * Verifies all "Dirty Dozen" adversarial payloads are rejected by firestore.rules.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update';
  path: string;
  auth: { uid: string; emailVerified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  blockingGate: string;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unverified Email Write',
    operation: 'create',
    path: '/records/dolphin-cove_race_u1',
    auth: { uid: 'u1', emailVerified: false },
    payload: { uid: 'u1', racerName: 'Ace', trackId: 'dolphin-cove', mode: 'race', totalTimeMs: 85000, bestLapMs: 28000, craftHull: 'viper', craftColor: '#0ea5e9', isPublic: true },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'isVerified() requires request.auth.token.email_verified == true',
  },
  {
    id: 2,
    name: 'Identity Spoofing on Record',
    operation: 'create',
    path: '/records/dolphin-cove_race_u2',
    auth: { uid: 'u1', emailVerified: true },
    payload: { uid: 'u2', racerName: 'Spoof', trackId: 'dolphin-cove', mode: 'race', totalTimeMs: 85000, bestLapMs: 28000, craftHull: 'viper', craftColor: '#0ea5e9', isPublic: true },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'incoming().uid == request.auth.uid',
  },
  {
    id: 3,
    name: 'Cross-User Profile Read',
    operation: 'get',
    path: '/profiles/u1',
    auth: { uid: 'u2', emailVerified: true },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'request.auth.uid == uid',
  },
  {
    id: 4,
    name: 'Shadow Ghost Field Injection',
    operation: 'create',
    path: '/profiles/u1',
    auth: { uid: 'u1', emailVerified: true },
    payload: { uid: 'u1', racerName: 'Ace', craft: {}, totalRaces: 0, totalWins: 0, isAdmin: true },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'data.keys().hasOnly([...]) inside isValidProfile()',
  },
  {
    id: 5,
    name: 'Backdated Timestamp Attack',
    operation: 'create',
    path: '/records/dolphin-cove_race_u1',
    auth: { uid: 'u1', emailVerified: true },
    payload: { uid: 'u1', createdAt: '2020-01-01T00:00:00Z', updatedAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'incoming().createdAt == request.time',
  },
  {
    id: 6,
    name: 'Immutable Track Mutation',
    operation: 'update',
    path: '/records/dolphin-cove_race_u1',
    auth: { uid: 'u1', emailVerified: true },
    payload: { trackId: 'typhoon-atoll' },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'incoming().diff(existing()).affectedKeys().hasOnly([...]) & incoming().trackId == existing().trackId',
  },
  {
    id: 7,
    name: 'ID Poisoning Attack',
    operation: 'create',
    path: '/tournaments/bad id with spaces and 200 chars',
    auth: { uid: 'u1', emailVerified: true },
    payload: { title: 'Cup', hostUid: 'u1' },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'isValidId(tournamentId)',
  },
  {
    id: 8,
    name: 'Value Poisoning on Color',
    operation: 'update',
    path: '/records/dolphin-cove_race_u1',
    auth: { uid: 'u1', emailVerified: true },
    payload: { craftColor: 'javascript:alert(1)' },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'isValidColor(data.craftColor) inside isValidRecord()',
  },
  {
    id: 9,
    name: 'Terminal State Bypass',
    operation: 'update',
    path: '/tournaments/cup_1',
    auth: { uid: 'u1', emailVerified: true },
    payload: { status: 'active' },
    expected: 'PERMISSION_DENIED',
    blockingGate: "existing().status != 'completed'",
  },
  {
    id: 10,
    name: 'Non-Host Tournament Tampering',
    operation: 'update',
    path: '/tournaments/cup_1',
    auth: { uid: 'u2', emailVerified: true },
    payload: { status: 'completed' },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'existing().hostUid == request.auth.uid',
  },
  {
    id: 11,
    name: 'Orphaned Tournament Entry',
    operation: 'create',
    path: '/tournaments/nonexistent_cup/entries/u1',
    auth: { uid: 'u1', emailVerified: true },
    payload: { uid: 'u1', racerName: 'Ace', craftHull: 'viper', craftColor: '#0ea5e9', points: 0, totalTimeMs: 0, bestLapMs: 0, completedTracks: [], isPublic: true },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'exists(/databases/$(database)/documents/tournaments/$(tournamentId))',
  },
  {
    id: 12,
    name: 'Array Overflow / Invalid Track Injection',
    operation: 'create',
    path: '/tournaments/cup_2',
    auth: { uid: 'u1', emailVerified: true },
    payload: { title: 'Bad Cup', hostUid: 'u1', hostName: 'Ace', trackIds: ['fake-track', 'a', 'b', 'c', 'd'], status: 'open', maxEntries: 16, isPublic: true },
    expected: 'PERMISSION_DENIED',
    blockingGate: 'data.trackIds.size() <= 4 && data.trackIds.hasOnly([...])',
  },
];
