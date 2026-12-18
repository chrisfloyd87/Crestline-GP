import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
]);
const VALID_DIFFICULTIES = new Set(['rookie', 'pro', 'champion']);
const rooms = new Map<string, RoomRecord>();
const clientToRoom = new Map<string, string>();
const allSockets = new Map<string, WebSocket>();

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

function broadcastRoomList(): void {
  const list = Array.from(rooms.values()).map(serializeRoom);
  const payload = JSON.stringify({ type: 'room:list', rooms: list });
  for (const ws of allSockets.values()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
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
    res.json({ ok: true, activeRooms: rooms.size, connectedPlayers: allSockets.size });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: Array.from(rooms.values()).map(serializeRoom) });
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
    console.log(`Crestline GP server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
