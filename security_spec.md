# Crestline GP Firestore Security Specification

## 1. Data Invariants
1. **Default Deny**: No document in any unlisted path can be read or written.
2. **Private Profile Isolation**: `/profiles/{uid}` contains user customization and stats; only the authenticated owner (`request.auth.uid == uid`) may read or write it. No `list` queries are permitted on `/profiles`.
3. **Identity Integrity**: Every write to `/profiles/{uid}`, `/records/{recordId}`, `/tournaments/{tournamentId}`, and `/tournaments/{tournamentId}/entries/{entryUid}` must verify `request.auth.token.email_verified == true` and bind owner/uid fields strictly to `request.auth.uid`.
4. **Immutable Temporal & Ownership Fields**: `createdAt`, `uid`, `hostUid`, `trackId`, and `mode` are strictly immutable after creation, and `createdAt`/`updatedAt` must equal `request.time`.
5. **Master Gate & Terminal State Locking**: Tournament entries under `/tournaments/{tournamentId}/entries/{entryUid}` require the parent tournament document to exist and have status `'open'` or `'active'`. Once a tournament reaches `'completed'`, no further status updates or entry mutations are allowed.
6. **Public Query Enforcer**: Public leaderboards (`/records`) and tournaments (`/tournaments`, `/tournaments/*/entries`) enforce `resource.data.isPublic == true` directly in `allow get` and `allow list` rules.
7. **Strict Schema & Size Bounds**: Every string has explicit `.size()` bounds, colors match `^#[0-9a-fA-F]{6}$`, IDs match `^[a-zA-Z0-9_\-]+$`, arrays are bounded (`<= 4`) with static value allowlists, and `hasOnly()` blocks shadow fields.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Fail with PERMISSION_DENIED)
1. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/records/dolphin-cove_race_u1`.
2. **Identity Spoofing on Record**: User `u1` attempts to create `/records/dolphin-cove_race_u2` with `uid: "u2"`.
3. **Cross-User Profile Read**: User `u2` attempts `get` on `/profiles/u1`.
4. **Shadow Ghost Field Injection**: User `u1` attempts to create `/profiles/u1` with extra field `isAdmin: true`.
5. **Backdated Timestamp Attack**: User `u1` attempts to create `/records/rec1` with client-forged `createdAt` not equal to `request.time`.
6. **Immutable Track Mutation**: User `u1` updates `/records/rec1` changing `trackId` from `"dolphin-cove"` to `"typhoon-atoll"`.
7. **ID Poisoning Attack**: User `u1` attempts to create a tournament with a 200-char invalid ID containing spaces/slashes.
8. **Value Poisoning on Color**: User `u1` updates `/records/rec1` setting `craftColor: "javascript:alert(1)"`.
9. **Terminal State Bypass**: Host `u1` attempts to reopen a `'completed'` tournament back to `'active'`.
10. **Non-Host Tournament Tampering**: User `u2` attempts to update `/tournaments/cup1` owned by `u1`.
11. **Orphaned Tournament Entry**: User `u1` attempts to create `/tournaments/nonexistent_cup/entries/u1`.
12. **Array Overflow / Invalid Track Injection**: User `u1` creates a tournament with `trackIds: ["fake-track", "a", "b", "c", "d"]`.
