import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ADMIN_EMAIL = 'drchrisfloyd13@gmail.com';
const ADMIN_UNLOCKS = [
  'all_circuits',
  'all_watercraft',
  'apex_hull',
  'max_tuning',
  'admin_panel',
];

// Load Firebase API key from local project config for server-side Firebase ID token verification
let firebaseApiKey = '';
try {
  const cfgRaw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
  const cfg = JSON.parse(cfgRaw) as { apiKey?: string };
  firebaseApiKey = typeof cfg.apiKey === 'string' ? cfg.apiKey : '';
} catch {
  firebaseApiKey = '';
}

interface VerifiedAuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  isAdmin: boolean;
}

const tokenCache = new Map<string, { user: VerifiedAuthUser; expiresAt: number }>();

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedAuthUser | null> {
  if (!idToken || idToken.length < 20 || !firebaseApiKey) return null;
  const hash = crypto.createHash('sha256').update(idToken).digest('hex');
  const cached = tokenCache.get(hash);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: { localId?: string; email?: string; emailVerified?: boolean }[];
    };
    const u = data.users?.[0];
    if (!u || !u.localId || !u.email) return null;
    const emailLower = u.email.toLowerCase();
    const emailVerified = Boolean(u.emailVerified);
    const verified: VerifiedAuthUser = {
      uid: u.localId,
      email: emailLower,
      emailVerified,
      isAdmin: emailVerified && emailLower === ADMIN_EMAIL,
    };
    tokenCache.set(hash, { user: verified, expiresAt: Date.now() + 60_000 });
    return verified;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return '';
  return header.slice('Bearer '.length).trim();
}

async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication token required.' });
    return;
  }
  const verified = await verifyFirebaseIdToken(token);
  if (!verified || !verified.isAdmin) {
    res.status(403).json({ error: 'Admin privileges required.' });
    return;
  }
  (req as Request & { adminUser?: VerifiedAuthUser }).adminUser = verified;
  next();
}

interface ServerWatercraft {
  hullId: string;
  primaryColor: string;
  accentColor: string;
  trimColor: string;
  decalStyle: string;
  numberPlate: number;
  engineTune: number;
  handlingTune: number;
  stabilityTune: number;
}

interface RoomPlayer {
  clientId: string;
  uid: string;
  racerName: string;
  craft: ServerWatercraft;
  ready: boolean;
  isHost: boolean;
  ws: WebSocket;
  state: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    roll: number;
    speed: number;
    lap: number;
    progress: number;
    turboLevel: number;
    finished: boolean;
    finishTimeMs: number;
    bestLapMs: number;
  };
}

interface RoomRecord {
  roomId: string;
  name: string;
  trackId: string;
  laps: number;
  difficulty: 'rookie' | 'pro' | 'champion';
  engineClass: '50cc' | '150cc' | '250cc';
  status: 'lobby' | 'countdown' | 'racing' | 'finished';
  maxPlayers: number;
  fillBots: boolean;
  hostId: string;
  waveEpochMs: number;
  players: Map<string, RoomPlayer>;
}

const VALID_TRACKS = new Set([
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
]);
const VALID_DIFFICULTIES = new Set(['rookie', 'pro', 'champion']);
const VALID_ENGINE_CLASSES = new Set(['50cc', '150cc', '250cc']);
const rooms = new Map<string, RoomRecord>();
const clientToRoom = new Map<string, string>();
const allSockets = new Map<string, WebSocket>();
let activeAnnouncement: string | null = null;
const serverStartMs = Date.now();

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function sanitizeText(raw: unknown, fallback: string, maxLen: number): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function serializeRoom(room: RoomRecord) {
  return {
    roomId: room.roomId,
    name: room.name,
    trackId: room.trackId,
    laps: room.laps,
    difficulty: room.difficulty,
    engineClass: room.engineClass,
    status: room.status,
    maxPlayers: room.maxPlayers,
    fillBots: room.fillBots,
    hostId: room.hostId,
    players: Array.from(room.players.values()).map((p) => ({
      clientId: p.clientId,
      uid: p.uid,
      racerName: p.racerName,
      craft: p.craft,
      ready: p.ready,
      isHost: p.isHost,
    })),
  };
}

function broadcastGlobal(msg: Record<string, unknown>): void {
  const payload = JSON.stringify(msg);
  for (const ws of allSockets.values()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function broadcastRoomList(): void {
  const list = Array.from(rooms.values()).map(serializeRoom);
  broadcastGlobal({ type: 'room:list', rooms: list });
}

function broadcastToRoom(room: RoomRecord, msg: Record<string, unknown>, excludeClientId?: string): void {
  const payload = JSON.stringify(msg);
  for (const player of room.players.values()) {
    if (excludeClientId && player.clientId === excludeClientId) continue;
    if (player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(payload);
    }
  }
}

function leaveCurrentRoom(clientId: string): void {
  const roomId = clientToRoom.get(clientId);
  if (!roomId) return;
  clientToRoom.delete(clientId);
  const room = rooms.get(roomId);
  if (!room) return;

  room.players.delete(clientId);
  if (room.players.size === 0) {
    rooms.delete(roomId);
  } else {
    if (room.hostId === clientId) {
      const nextHost = room.players.values().next().value as RoomPlayer | undefined;
      if (nextHost) {
        nextHost.isHost = true;
        room.hostId = nextHost.clientId;
      }
    }
    broadcastToRoom(room, { type: 'room:updated', room: serializeRoom(room) });
  }
  broadcastRoomList();
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  // Health & room inspection API
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      brand: 'Wave Run GP',
      activeRooms: rooms.size,
      connectedPlayers: allSockets.size,
      uptimeSec: Math.floor((Date.now() - serverStartMs) / 1000),
    });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: Array.from(rooms.values()).map(serializeRoom) });
  });

  app.get('/api/announcement', (_req, res) => {
    res.json({ announcement: activeAnnouncement });
  });

  // Server-enforced Auth Role check (cryptographically verifies Firebase ID token against Google Auth)
  app.get('/api/auth/role', async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.json({
        isAdmin: false,
        role: 'player',
        email: null,
        unlocks: [],
        verifiedByServer: true,
      });
      return;
    }
    const verified = await verifyFirebaseIdToken(token);
    if (!verified || !verified.isAdmin) {
      res.json({
        isAdmin: false,
        role: 'player',
        email: verified?.email ?? null,
        unlocks: [],
        verifiedByServer: true,
      });
      return;
    }
    res.json({
      isAdmin: true,
      role: 'admin',
      email: verified.email,
      unlocks: ADMIN_UNLOCKS,
      verifiedByServer: true,
    });
  });

  // Protected Server-Side Admin Endpoints (strictly enforced for drchrisfloyd13@gmail.com)
  app.get('/api/admin/status', requireAdmin, (_req, res) => {
    res.json({
      ok: true,
      adminEmail: ADMIN_EMAIL,
      activeRooms: Array.from(rooms.values()).map(serializeRoom),
      connectedPlayers: allSockets.size,
      announcement: activeAnnouncement,
      uptimeSec: Math.floor((Date.now() - serverStartMs) / 1000),
    });
  });

  app.post('/api/admin/rooms/:roomId/close', requireAdmin, (req, res) => {
    const roomId = String(req.params.roomId || '');
    const room = rooms.get(roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    for (const player of room.players.values()) {
      clientToRoom.delete(player.clientId);
      if (player.ws.readyState === WebSocket.OPEN) {
        player.ws.send(JSON.stringify({ type: 'room:updated', room: null }));
        player.ws.send(JSON.stringify({ type: 'error', message: 'Room was closed by a race administrator.' }));
      }
    }
    rooms.delete(roomId);
    broadcastRoomList();
    res.json({ ok: true, closedRoomId: roomId });
  });

  app.post('/api/admin/announcement', requireAdmin, (req, res) => {
    const raw = (req.body as { message?: unknown } | undefined)?.message;
    const text = typeof raw === 'string' ? raw.trim().slice(0, 140) : '';
    activeAnnouncement = text.length > 0 ? text : null;
    broadcastGlobal({ type: 'server:announcement', announcement: activeAnnouncement });
    res.json({ ok: true, announcement: activeAnnouncement });
  });

  // Authoritative Pro Shop Catalog & Checkout Endpoints (Stripe-ready with sandbox fallback)
  const STORE_SKUS: Record<string, { name: string; priceUsdCents: number; creditsGrant?: number }> = {
    'pack-all-access': { name: 'Wave Run GP All-Access Pro Pass', priceUsdCents: 999, creditsGrant: 2500 },
    'circuit-world-tour': { name: 'Circuit 2 · World Tour Pass', priceUsdCents: 399 },
    'circuit-horizon-frontiers': { name: 'Circuit 3 · Horizon Frontiers Pass', priceUsdCents: 499 },
    'hull-phantom': { name: 'Phantom Hydro R Prototype', priceUsdCents: 249 },
    'pack-neon-liveries': { name: 'Pro Neon Livery & Paint Pack', priceUsdCents: 199 },
    'credits-pouch': { name: '1,200 Wave Credits Pouch', priceUsdCents: 199, creditsGrant: 1200 },
    'credits-chest': { name: '3,500 Wave Credits Chest', priceUsdCents: 499, creditsGrant: 3500 },
  };

  app.get('/api/store/catalog', (_req, res) => {
    res.json({
      ok: true,
      stripeEnabled: Boolean(process.env.STRIPE_SECRET_KEY),
      items: Object.entries(STORE_SKUS).map(([id, sku]) => ({
        id,
        name: sku.name,
        priceUsd: sku.priceUsdCents / 100,
        creditsGrant: sku.creditsGrant ?? 0,
      })),
    });
  });

  app.post('/api/store/checkout', async (req, res) => {
    const itemId = String((req.body as { itemId?: unknown } | undefined)?.itemId ?? '');
    const sku = STORE_SKUS[itemId];
    if (!sku) {
      res.status(400).json({ ok: false, error: 'Unknown store item.' });
      return;
    }

    const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (stripeKey) {
      try {
        const origin = req.headers.origin || `http://${req.headers.host}`;
        const form = new URLSearchParams();
        form.append('mode', 'payment');
        form.append('success_url', `${origin}/?checkout_success=${encodeURIComponent(itemId)}`);
        form.append('cancel_url', `${origin}/?checkout_cancel=1`);
        form.append('line_items[0][quantity]', '1');
        form.append('line_items[0][price_data][currency]', 'usd');
        form.append('line_items[0][price_data][unit_amount]', String(sku.priceUsdCents));
        form.append('line_items[0][price_data][product_data][name]', sku.name);

        const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${stripeKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        });
        const session = (await stripeRes.json()) as { id?: string; url?: string; error?: { message?: string } };
        if (!stripeRes.ok || !session.url) {
          res.status(502).json({ ok: false, error: session.error?.message ?? 'Stripe Checkout session failed.' });
          return;
        }
        res.json({
          ok: true,
          mode: 'stripe',
          itemId,
          receiptId: session.id,
          checkoutUrl: session.url,
          message: 'Redirecting to Stripe Checkout...',
        });
        return;
      } catch {
        res.status(502).json({ ok: false, error: 'Unable to reach Stripe Checkout API.' });
        return;
      }
    }

    // Development / Sandbox Checkout Mode when STRIPE_SECRET_KEY is not configured
    res.json({
      ok: true,
      mode: 'sandbox',
      itemId,
      receiptId: makeId('rcpt'),
      message: `${sku.name} unlocked (Test Checkout Mode — connect STRIPE_SECRET_KEY for live billing).`,
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = makeId('racer');
    allSockets.set(clientId, ws);

    ws.send(
      JSON.stringify({
        type: 'welcome',
        clientId,
        rooms: Array.from(rooms.values()).map(serializeRoom),
        announcement: activeAnnouncement,
      })
    );

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'room:list') {
        ws.send(JSON.stringify({ type: 'room:list', rooms: Array.from(rooms.values()).map(serializeRoom) }));
        return;
      }

      if (type === 'room:create') {
        leaveCurrentRoom(clientId);
        const trackId = typeof msg.trackId === 'string' && VALID_TRACKS.has(msg.trackId) ? msg.trackId : 'dolphin-cove';
        const laps = typeof msg.laps === 'number' && msg.laps >= 1 && msg.laps <= 5 ? Math.floor(msg.laps) : 3;
        const roomId = makeId('gp');
        const roomName = sanitizeText(msg.name, 'Open Water GP', 32);
        const racerName = sanitizeText(msg.racerName, 'Racer', 24);
        const uid = sanitizeText(msg.uid, clientId, 64);
        const fillBots = Boolean(msg.fillBots);
        const craft = (msg.craft as ServerWatercraft) ?? {
          hullId: 'viper',
          primaryColor: '#0ea5e9',
          accentColor: '#f59e0b',
          trimColor: '#f8fafc',
          decalStyle: 'chevron',
          numberPlate: 64,
          engineTune: 4,
          handlingTune: 3,
          stabilityTune: 3,
        };

        const player: RoomPlayer = {
          clientId,
          uid,
          racerName,
          craft,
          ready: true,
          isHost: true,
          ws,
          state: {
            x: 0,
            y: 0,
            z: 0,
            yaw: 0,
            pitch: 0,
            roll: 0,
            speed: 0,
            lap: 1,
            progress: 0,
            turboLevel: 1,
            finished: false,
            finishTimeMs: 0,
            bestLapMs: 0,
          },
        };

        const room: RoomRecord = {
          roomId,
          name: roomName,
          trackId,
          laps,
          difficulty:
            typeof msg.difficulty === 'string' && VALID_DIFFICULTIES.has(msg.difficulty)
              ? (msg.difficulty as 'rookie' | 'pro' | 'champion')
              : 'pro',
          engineClass:
            typeof msg.engineClass === 'string' && VALID_ENGINE_CLASSES.has(msg.engineClass)
              ? (msg.engineClass as '50cc' | '150cc' | '250cc')
              : '150cc',
          status: 'lobby',
          maxPlayers: 6,
          fillBots,
          hostId: clientId,
          waveEpochMs: Date.now(),
          players: new Map([[clientId, player]]),
        };
        rooms.set(roomId, room);
        clientToRoom.set(clientId, roomId);

        ws.send(JSON.stringify({ type: 'room:joined', room: serializeRoom(room) }));
        broadcastRoomList();
        return;
      }

      if (type === 'room:join') {
        const targetRoomId = typeof msg.roomId === 'string' ? msg.roomId : '';
        const room = rooms.get(targetRoomId);
        if (!room) {
          ws.send(JSON.stringify({ type: 'error', message: 'Room no longer exists.' }));
          return;
        }
        if (room.players.size >= room.maxPlayers) {
          ws.send(JSON.stringify({ type: 'error', message: 'Room is full.' }));
          return;
        }
        if (room.status !== 'lobby') {
          ws.send(JSON.stringify({ type: 'error', message: 'Race already in progress.' }));
          return;
        }

        leaveCurrentRoom(clientId);
        const racerName = sanitizeText(msg.racerName, 'Racer', 24);
        const uid = sanitizeText(msg.uid, clientId, 64);
        const craft = msg.craft as ServerWatercraft;

        const player: RoomPlayer = {
          clientId,
          uid,
          racerName,
          craft,
          ready: false,
          isHost: false,
          ws,
          state: {
            x: 0,
            y: 0,
            z: 0,
            yaw: 0,
            pitch: 0,
            roll: 0,
            speed: 0,
            lap: 1,
            progress: 0,
            turboLevel: 1,
            finished: false,
            finishTimeMs: 0,
            bestLapMs: 0,
          },
        };

        room.players.set(clientId, player);
        clientToRoom.set(clientId, room.roomId);

        ws.send(JSON.stringify({ type: 'room:joined', room: serializeRoom(room) }));
        broadcastToRoom(room, { type: 'room:updated', room: serializeRoom(room) }, clientId);
        broadcastRoomList();
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom(clientId);
        return;
      }

      if (type === 'room:ready') {
        const roomId = clientToRoom.get(clientId);
        if (!roomId) return;
        const room = rooms.get(roomId);
        const player = room?.players.get(clientId);
        if (!room || !player) return;
        player.ready = Boolean(msg.ready);
        broadcastToRoom(room, { type: 'room:updated', room: serializeRoom(room) });
        broadcastRoomList();
        return;
      }

      if (type === 'room:config') {
        const roomId = clientToRoom.get(clientId);
        if (!roomId) return;
        const room = rooms.get(roomId);
        if (!room || room.hostId !== clientId || room.status !== 'lobby') return;
        if (typeof msg.trackId === 'string' && VALID_TRACKS.has(msg.trackId)) {
          room.trackId = msg.trackId;
        }
        if (typeof msg.fillBots === 'boolean') {
          room.fillBots = msg.fillBots;
        }
        if (typeof msg.laps === 'number' && msg.laps >= 1 && msg.laps <= 5) {
          room.laps = Math.floor(msg.laps);
        }
        if (typeof msg.difficulty === 'string' && VALID_DIFFICULTIES.has(msg.difficulty)) {
          room.difficulty = msg.difficulty as 'rookie' | 'pro' | 'champion';
        }
        if (typeof msg.engineClass === 'string' && VALID_ENGINE_CLASSES.has(msg.engineClass)) {
          room.engineClass = msg.engineClass as '50cc' | '150cc' | '250cc';
        }
        broadcastToRoom(room, { type: 'room:updated', room: serializeRoom(room) });
        broadcastRoomList();
        return;
      }

      if (type === 'race:start') {
        const roomId = clientToRoom.get(clientId);
        if (!roomId) return;
        const room = rooms.get(roomId);
        if (!room || room.hostId !== clientId) return;

        room.status = 'racing';
        room.waveEpochMs = Date.now();
        for (const p of room.players.values()) {
          p.state.finished = false;
          p.state.finishTimeMs = 0;
          p.state.lap = 1;
          p.state.progress = 0;
        }

        broadcastToRoom(room, {
          type: 'race:started',
          room: serializeRoom(room),
          waveEpochOffsetSec: (room.waveEpochMs % 60000) / 1000,
        });
        broadcastRoomList();
        return;
      }

      if (type === 'player:state') {
        const roomId = clientToRoom.get(clientId);
        if (!roomId) return;
        const room = rooms.get(roomId);
        const player = room?.players.get(clientId);
        if (!room || !player || room.status !== 'racing') return;

        const pkt = msg.state as Partial<RoomPlayer['state']> | undefined;
        if (!pkt) return;

        // Server bounds validation
        if (typeof pkt.x === 'number' && Number.isFinite(pkt.x)) player.state.x = Math.max(-2000, Math.min(2000, pkt.x));
        if (typeof pkt.y === 'number' && Number.isFinite(pkt.y)) player.state.y = Math.max(-20, Math.min(100, pkt.y));
        if (typeof pkt.z === 'number' && Number.isFinite(pkt.z)) player.state.z = Math.max(-2000, Math.min(2000, pkt.z));
        if (typeof pkt.yaw === 'number' && Number.isFinite(pkt.yaw)) player.state.yaw = pkt.yaw;
        if (typeof pkt.pitch === 'number' && Number.isFinite(pkt.pitch)) player.state.pitch = pkt.pitch;
        if (typeof pkt.roll === 'number' && Number.isFinite(pkt.roll)) player.state.roll = pkt.roll;
        if (typeof pkt.speed === 'number' && Number.isFinite(pkt.speed)) player.state.speed = pkt.speed;
        if (typeof pkt.lap === 'number' && Number.isFinite(pkt.lap)) player.state.lap = pkt.lap;
        if (typeof pkt.progress === 'number' && Number.isFinite(pkt.progress)) player.state.progress = pkt.progress;
        if (typeof pkt.turboLevel === 'number' && Number.isFinite(pkt.turboLevel)) player.state.turboLevel = pkt.turboLevel;
        if (typeof pkt.finished === 'boolean') player.state.finished = pkt.finished;
        if (typeof pkt.finishTimeMs === 'number' && Number.isFinite(pkt.finishTimeMs)) player.state.finishTimeMs = pkt.finishTimeMs;
        if (typeof pkt.bestLapMs === 'number' && Number.isFinite(pkt.bestLapMs)) player.state.bestLapMs = pkt.bestLapMs;

        // Return to lobby if all human players finished
        const allFinished = Array.from(room.players.values()).every((p) => p.state.finished);
        if (allFinished) {
          room.status = 'lobby';
          broadcastRoomList();
        }
      }
    });

    ws.on('close', () => {
      allSockets.delete(clientId);
      leaveCurrentRoom(clientId);
    });
  });

  // Authoritative 16Hz snapshot broadcast for active racing rooms
  setInterval(() => {
    for (const room of rooms.values()) {
      if (room.status !== 'racing' || room.players.size < 2) continue;
      const racers = Array.from(room.players.values()).map((p) => ({
        id: p.clientId,
        racerName: p.racerName,
        craft: p.craft,
        ...p.state,
      }));
      broadcastToRoom(room, { type: 'race:snapshot', racers });
    }
  }, 62);

  const PORT = 3000;
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Wave Run GP server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
