import type { User } from 'firebase/auth';
import type { AdminRoleStatus, MultiplayerRoomSummary } from '../types';

export const DEFAULT_ADMIN_STATUS: AdminRoleStatus = {
  isAdmin: false,
  role: 'player',
  email: null,
  unlocks: [],
  verifiedByServer: false,
};

export interface AdminServerStatus {
  ok: boolean;
  adminEmail: string;
  activeRooms: MultiplayerRoomSummary[];
  connectedPlayers: number;
  announcement: string | null;
  uptimeSec: number;
}

/**
 * Queries the authoritative server endpoint `/api/auth/role` with the user's signed Firebase ID token.
 * The server cryptographically verifies the token against Google Identity Toolkit before granting admin privileges.
 */
export async function fetchVerifiedAdminRole(user: User | null): Promise<AdminRoleStatus> {
  if (!user) {
    return { ...DEFAULT_ADMIN_STATUS, verifiedByServer: true };
  }
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/auth/role', {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return DEFAULT_ADMIN_STATUS;
    const data = (await res.json()) as Partial<AdminRoleStatus>;
    return {
      isAdmin: Boolean(data.isAdmin),
      role: data.isAdmin ? 'admin' : 'player',
      email: typeof data.email === 'string' ? data.email : null,
      unlocks: Array.isArray(data.unlocks) ? (data.unlocks as string[]) : [],
      verifiedByServer: Boolean(data.verifiedByServer),
    };
  } catch {
    return DEFAULT_ADMIN_STATUS;
  }
}

export async function fetchAdminServerStatus(user: User): Promise<AdminServerStatus> {
  const idToken = await user.getIdToken();
  const res = await fetch('/api/admin/status', {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!res.ok) {
    throw new Error(`Admin status request failed (${res.status})`);
  }
  return (await res.json()) as AdminServerStatus;
}

export async function adminCloseRoom(user: User, roomId: string): Promise<void> {
  const idToken = await user.getIdToken();
  const res = await fetch(`/api/admin/rooms/${encodeURIComponent(roomId)}/close`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!res.ok) {
    throw new Error(`Could not close room (${res.status})`);
  }
}

export async function adminSetAnnouncement(user: User, message: string): Promise<string | null> {
  const idToken = await user.getIdToken();
  const res = await fetch('/api/admin/announcement', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ message }),
  });
  if (!res.ok) {
    throw new Error(`Could not update announcement (${res.status})`);
  }
  const data = (await res.json()) as { announcement: string | null };
  return data.announcement;
}
