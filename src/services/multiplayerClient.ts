import type {
  MultiplayerRoomSummary,
  RemoteRacerPacket,
  TrackId,
  WatercraftConfig,
} from '../types';

export interface MultiplayerClientEvents {
  onStatusChange: (connected: boolean, clientId: string | null) => void;
  onRoomsList: (rooms: MultiplayerRoomSummary[]) => void;
  onRoomUpdated: (room: MultiplayerRoomSummary | null) => void;
  onRaceStarted: (room: MultiplayerRoomSummary, waveEpochOffsetSec: number) => void;
  onRaceSnapshot: (racers: RemoteRacerPacket[]) => void;
  onError: (message: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private events: MultiplayerClientEvents;
  private clientId: string | null = null;
  private reconnectTimer: number | null = null;
  private closedManually = false;

  constructor(events: MultiplayerClientEvents) {
    this.events = events;
  }

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.closedManually = false;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.events.onStatusChange(true, this.clientId);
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
          this.events.onStatusChange(true, this.clientId);
          if (Array.isArray(msg.rooms)) {
            this.events.onRoomsList(msg.rooms as MultiplayerRoomSummary[]);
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
        } else if (type === 'error' && typeof msg.message === 'string') {
          this.events.onError(msg.message);
        }
      };

      ws.onclose = () => {
        this.events.onStatusChange(false, this.clientId);
        if (!this.closedManually) {
          this.reconnectTimer = window.setTimeout(() => this.connect(), 2500);
        }
      };

      ws.onerror = () => {
        // Error triggers onclose which handles graceful reconnect
      };
    } catch {
      this.events.onStatusChange(false, null);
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

  public updateRoomConfig(config: { trackId?: TrackId; fillBots?: boolean; laps?: number }): void {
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
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}
