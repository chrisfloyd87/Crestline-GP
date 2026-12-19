import type {
  EngineClassId,
  MultiplayerRoomSummary,
  RaceDifficulty,
  RemoteRacerPacket,
  TrackId,
  WatercraftConfig,
} from '../types';

export type MultiplayerConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export interface MultiplayerClientEvents {
  onStatusChange: (
    status: MultiplayerConnectionStatus,
    clientId: string | null,
    reason?: string | null
  ) => void;
  onRoomsList: (rooms: MultiplayerRoomSummary[]) => void;
  onRoomUpdated: (room: MultiplayerRoomSummary | null) => void;
  onRaceStarted: (room: MultiplayerRoomSummary, waveEpochOffsetSec: number) => void;
  onRaceSnapshot: (racers: RemoteRacerPacket[]) => void;
  onAnnouncement?: (announcement: string | null) => void;
  onError: (message: string) => void;
}

const MAX_AUTO_RETRIES = 3;
const CONNECT_TIMEOUT_MS = 5000;

function resolveWebSocketUrl(): string {
  const envUrl = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  if (envUrl) {
    if (envUrl.startsWith('https://')) return `wss://${envUrl.slice('https://'.length)}`;
    if (envUrl.startsWith('http://')) return `ws://${envUrl.slice('http://'.length)}`;
    return envUrl;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private events: MultiplayerClientEvents;
  private clientId: string | null = null;
  private reconnectTimer: number | null = null;
  private connectTimeout: number | null = null;
  private retryCount = 0;
  private hasEverConnected = false;
  private closedManually = false;

  constructor(events: MultiplayerClientEvents) {
    this.events = events;
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.connectTimeout !== null) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
  }

  public retry(): void {
    this.clearTimers();
    this.retryCount = 0;
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
    this.connect();
  }

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.clearTimers();
    this.closedManually = false;
    const url = resolveWebSocketUrl();

    this.events.onStatusChange(
      this.retryCount > 0 || this.hasEverConnected ? 'reconnecting' : 'connecting',
      this.clientId,
      null
    );

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      this.connectTimeout = window.setTimeout(() => {
        if (ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      }, CONNECT_TIMEOUT_MS);

      ws.onopen = () => {
        if (this.connectTimeout !== null) {
          clearTimeout(this.connectTimeout);
          this.connectTimeout = null;
        }
        this.retryCount = 0;
        this.hasEverConnected = true;
        this.events.onStatusChange('connected', this.clientId, null);
      };

      ws.onmessage = (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = msg.type;
        if (type === 'welcome') {
          this.clientId = typeof msg.clientId === 'string' ? msg.clientId : null;
          this.events.onStatusChange('connected', this.clientId, null);
          if (Array.isArray(msg.rooms)) {
            this.events.onRoomsList(msg.rooms as MultiplayerRoomSummary[]);
          }
          if (typeof msg.announcement === 'string' || msg.announcement === null) {
            this.events.onAnnouncement?.(msg.announcement as string | null);
          }
        } else if (type === 'room:list' && Array.isArray(msg.rooms)) {
          this.events.onRoomsList(msg.rooms as MultiplayerRoomSummary[]);
        } else if (type === 'room:joined' || type === 'room:updated') {
          this.events.onRoomUpdated((msg.room as MultiplayerRoomSummary) ?? null);
        } else if (type === 'race:started') {
          this.events.onRaceStarted(
            msg.room as MultiplayerRoomSummary,
            typeof msg.waveEpochOffsetSec === 'number' ? msg.waveEpochOffsetSec : 0
          );
        } else if (type === 'race:snapshot' && Array.isArray(msg.racers)) {
          this.events.onRaceSnapshot(msg.racers as RemoteRacerPacket[]);
        } else if (type === 'server:announcement') {
          this.events.onAnnouncement?.(typeof msg.announcement === 'string' ? msg.announcement : null);
        } else if (type === 'error' && typeof msg.message === 'string') {
          this.events.onError(msg.message);
        }
      };

      ws.onclose = () => {
        if (this.connectTimeout !== null) {
          clearTimeout(this.connectTimeout);
          this.connectTimeout = null;
        }
        if (this.ws === ws) {
          this.ws = null;
        }
        if (this.closedManually) {
          this.events.onStatusChange('offline', null, null);
          return;
        }

        this.retryCount += 1;
        if (this.retryCount <= MAX_AUTO_RETRIES) {
          this.events.onStatusChange('reconnecting', this.clientId, null);
          const delayMs = 1200 * Math.pow(2, this.retryCount - 1);
          this.reconnectTimer = window.setTimeout(() => this.connect(), delayMs);
        } else {
          this.events.onStatusChange(
            'offline',
            null,
            `Could not reach the multiplayer lobby server (${url}).`
          );
        }
      };

      ws.onerror = () => {
        // Error triggers onclose which handles bounded backoff & offline transition
      };
    } catch {
      this.events.onStatusChange(
        'offline',
        null,
        `WebSocket connections are blocked or unsupported for ${url}.`
      );
    }
  }

  private send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public getClientId(): string | null {
    return this.clientId;
  }

  public createRoom(params: {
    name: string;
    trackId: TrackId;
    laps: number;
    difficulty?: RaceDifficulty;
    engineClass?: EngineClassId;
    fillBots: boolean;
    uid: string;
    racerName: string;
    craft: WatercraftConfig;
  }): void {
    this.send({ type: 'room:create', ...params });
  }

  public joinRoom(params: {
    roomId: string;
    uid: string;
    racerName: string;
    craft: WatercraftConfig;
  }): void {
    this.send({ type: 'room:join', ...params });
  }

  public leaveRoom(): void {
    this.send({ type: 'room:leave' });
    this.events.onRoomUpdated(null);
  }

  public setReady(ready: boolean): void {
    this.send({ type: 'room:ready', ready });
  }

  public updateRoomConfig(config: {
    trackId?: TrackId;
    fillBots?: boolean;
    laps?: number;
    difficulty?: RaceDifficulty;
    engineClass?: EngineClassId;
  }): void {
    this.send({ type: 'room:config', ...config });
  }

  public startRace(): void {
    this.send({ type: 'race:start' });
  }

  public sendPlayerState(state: RemoteRacerPacket): void {
    this.send({ type: 'player:state', state });
  }

  public disconnect(): void {
    this.closedManually = true;
    this.clearTimers();
    this.ws?.close();
    this.ws = null;
  }
}
