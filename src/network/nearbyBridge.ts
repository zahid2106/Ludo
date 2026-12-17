import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import {
  COLOR_ORDER,
  PLAYER_VISUALS,
  REACTION_EMOJIS,
  applyDiceRoll,
  applyPawnMove,
  canEnableTeamMode,
  chooseBestBotPawn,
  createInitialGameState,
  getActiveColorsForCount,
  getActivePawnColor,
  getCurrentTurnColor,
} from '../game/ludoEngine.ts';
import type { LudoGameState, PlayerColor } from '../game/types.ts';

export const NEARBY_SERVICE_ID = 'com.royalludo3d.app.NEARBY_LUDO';

export interface PermissionCheckResult {
  granted: boolean;
  deniedPermissions: string[];
  message?: string;
}

export interface NearbyConnectionsNative {
  checkAndRequestPermissions(): Promise<PermissionCheckResult>;
  startAdvertising(options: { endpointName: string; serviceId?: string }): Promise<{ advertising: boolean }>;
  stopAdvertising(): Promise<void>;
  startDiscovery(options: { serviceId?: string }): Promise<{ discovering: boolean }>;
  stopDiscovery(): Promise<void>;
  connectToEndpoint(options: { endpointId: string; endpointName: string }): Promise<void>;
  disconnectFromEndpoint(options: { endpointId: string }): Promise<void>;
  sendPayload(options: { endpointId: string; data: string }): Promise<void>;
  sendPayloadToAll(options: { data: string }): Promise<void>;
  stopAll(): Promise<void>;
  openSettingsPanel(options: { target: 'wifi' | 'bluetooth' | 'location' | 'app' }): Promise<void>;
  setVoiceMicEnabled(options: { enabled: boolean }): Promise<{
    micEnabled: boolean;
    speakerEnabled: boolean;
    granted: boolean;
    message?: string;
  }>;
  setVoiceSpeakerEnabled(options: { enabled: boolean }): Promise<{
    micEnabled: boolean;
    speakerEnabled: boolean;
  }>;
  getVoiceState(): Promise<{
    micEnabled: boolean;
    speakerEnabled: boolean;
    granted: boolean;
  }>;
  addListener(
    eventName: 'endpointFound',
    listenerFunc: (info: { endpointId: string; endpointName: string; serviceId: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'endpointLost',
    listenerFunc: (info: { endpointId: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'endpointConnected',
    listenerFunc: (info: { endpointId: string; endpointName: string; isIncoming: boolean }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'endpointDisconnected',
    listenerFunc: (info: { endpointId: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'connectionFailed',
    listenerFunc: (info: { endpointId: string; statusCode: number; message: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'payloadReceived',
    listenerFunc: (info: { endpointId: string; data: string }) => void
  ): Promise<PluginListenerHandle>;
}

export const NearbyConnections =
  registerPlugin<NearbyConnectionsNative>('NearbyConnections');

export function isAndroidNearbyAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export interface DiscoveredNearbyRoom {
  endpointId: string;
  roomName: string;
  hostName: string;
  roomCode: string;
}

export function formatRoomName(hostName: string): string {
  const trimmed = hostName.trim() || 'Host';
  if (/room$/i.test(trimmed)) return trimmed;
  return `${trimmed}'s Room`;
}

export function encodeAdvertisedEndpoint(roomCode: string, hostName: string): string {
  const safeHost = (hostName.trim() || 'Host').replace(/\|/g, ' ').slice(0, 24);
  return `LUDO|${roomCode}|${safeHost}`;
}

export function parseDiscoveredEndpoint(
  endpointId: string,
  endpointName: string
): DiscoveredNearbyRoom {
  if (endpointName.startsWith('LUDO|')) {
    const parts = endpointName.split('|');
    const roomCode = (parts[1] || 'ROOM').slice(0, 6);
    const hostName = (parts[2] || 'Host').trim() || 'Host';
    return {
      endpointId,
      roomCode,
      hostName,
      roomName: formatRoomName(hostName),
    };
  }
  const hostName = endpointName.trim() || 'Host';
  return {
    endpointId,
    roomCode: 'NEAR',
    hostName,
    roomName: formatRoomName(hostName),
  };
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export interface NearbyCallbacks {
  onStateUpdate: (state: LudoGameState, yourColor: PlayerColor, isHost: boolean) => void;
  onError: (message: string) => void;
  onRoomsDiscovered: (rooms: DiscoveredNearbyRoom[]) => void;
  onConnectionLost: (message: string) => void;
  onReaction?: (reaction: {
    color: PlayerColor;
    senderName: string;
    emoji: string;
  }) => void;
}

/**
 * Coordinates Google Nearby Connections (Strategy.P2P_STAR) on Android APK
 * with the Host phone acting as the authoritative Ludo state engine.
 */
export class NearbyMultiplayerManager {
  private callbacks: NearbyCallbacks;
  private listeners: PluginListenerHandle[] = [];
  private role: 'idle' | 'host' | 'client' = 'idle';

  // Host state
  private hostState: LudoGameState | null = null;
  private hostColor: PlayerColor | null = null;
  private endpointToClient = new Map<string, { color: PlayerColor; playerToken: string }>();
  private botTimer: ReturnType<typeof setTimeout> | null = null;

  // Client state
  private discoveredMap = new Map<string, DiscoveredNearbyRoom>();
  private clientHostEndpointId: string | null = null;
  private pendingJoin: { playerToken: string; playerName: string } | null = null;

  constructor(callbacks: NearbyCallbacks) {
    this.callbacks = callbacks;
  }

  private async ensureListeners(): Promise<void> {
    if (this.listeners.length > 0) return;

    this.listeners.push(
      await NearbyConnections.addListener('endpointFound', (info) => {
        if (this.role !== 'client' && this.role !== 'idle') return;
        const parsed = parseDiscoveredEndpoint(info.endpointId, info.endpointName);
        this.discoveredMap.set(info.endpointId, parsed);
        this.callbacks.onRoomsDiscovered(Array.from(this.discoveredMap.values()));
      }),
      await NearbyConnections.addListener('endpointLost', (info) => {
        if (this.discoveredMap.delete(info.endpointId)) {
          this.callbacks.onRoomsDiscovered(Array.from(this.discoveredMap.values()));
        }
      }),
      await NearbyConnections.addListener('endpointConnected', (info) => {
        if (this.role === 'client' && this.pendingJoin) {
          this.clientHostEndpointId = info.endpointId;
          const joinMsg = {
            type: 'room:join',
            playerToken: this.pendingJoin.playerToken,
            playerName: this.pendingJoin.playerName,
          };
          void NearbyConnections.sendPayload({
            endpointId: info.endpointId,
            data: JSON.stringify(joinMsg),
          }).catch((err: unknown) => {
            this.callbacks.onError(this.extractErr(err, 'Failed to send join request.'));
          });
        }
      }),
      await NearbyConnections.addListener('connectionFailed', (info) => {
        if (this.role === 'client') {
          this.pendingJoin = null;
          this.callbacks.onError(info.message || 'Could not connect to host room.');
        }
      }),
      await NearbyConnections.addListener('endpointDisconnected', (info) => {
        if (this.role === 'host') {
          this.handleHostEndpointDisconnected(info.endpointId);
        } else if (this.role === 'client' && info.endpointId === this.clientHostEndpointId) {
          this.clientHostEndpointId = null;
          this.pendingJoin = null;
          this.callbacks.onConnectionLost(
            'Connection to host lost. Tap Join Existing Room to rejoin with your same colour seat.'
          );
        }
      }),
      await NearbyConnections.addListener('payloadReceived', (info) => {
        if (this.role === 'host') {
          this.handleHostPayload(info.endpointId, info.data);
        } else if (this.role === 'client') {
          this.handleClientPayload(info.data);
        }
      })
    );
  }

  private extractErr(err: unknown, fallback: string): string {
    if (err instanceof Error && err.message) return err.message;
    if (typeof err === 'object' && err !== null && 'message' in err) {
      return String((err as { message: unknown }).message || fallback);
    }
    return fallback;
  }

  async openSettings(target: 'wifi' | 'bluetooth' | 'location' | 'app'): Promise<void> {
    if (!isAndroidNearbyAvailable()) return;
    try {
      await NearbyConnections.openSettingsPanel({ target });
    } catch {
      // ignore
    }
  }

  async setVoiceMicEnabled(enabled: boolean): Promise<{
    micEnabled: boolean;
    speakerEnabled: boolean;
    granted: boolean;
    message?: string;
  }> {
    if (!isAndroidNearbyAvailable()) {
      return { micEnabled: false, speakerEnabled: true, granted: false };
    }
    return NearbyConnections.setVoiceMicEnabled({ enabled });
  }

  async setVoiceSpeakerEnabled(enabled: boolean): Promise<{
    micEnabled: boolean;
    speakerEnabled: boolean;
  }> {
    if (!isAndroidNearbyAvailable()) {
      return { micEnabled: false, speakerEnabled: enabled };
    }
    return NearbyConnections.setVoiceSpeakerEnabled({ enabled });
  }

  async ensurePermissions(): Promise<boolean> {
    if (!isAndroidNearbyAvailable()) return false;
    const res = await NearbyConnections.checkAndRequestPermissions();
    if (!res.granted) {
      this.callbacks.onError(
        res.message ||
          'Nearby Devices, Bluetooth, and Location permissions are required for offline multiplayer.'
      );
      return false;
    }
    return true;
  }

  async createHostRoom(params: {
    playerToken: string;
    playerName: string;
    playerCount: 2 | 3 | 4;
    fillWithBots: boolean;
  }): Promise<void> {
    await this.stopAll();
    const ok = await this.ensurePermissions();
    if (!ok) return;

    await this.ensureListeners();
    this.role = 'host';

    const hostName = params.playerName.trim().slice(0, 18) || 'Host';
    const roomCode = generateRoomCode();
    const activeColors = getActiveColorsForCount(params.playerCount);
    const state = createInitialGameState(roomCode, activeColors, 'lobby');

    const hostColor = activeColors[0];
    state.seats[hostColor].name = hostName;
    state.seats[hostColor].playerToken = params.playerToken;
    state.seats[hostColor].connected = true;
    state.seats[hostColor].isHost = true;
    state.seats[hostColor].control = 'human';

    if (params.fillWithBots) {
      for (let i = 1; i < activeColors.length; i++) {
        const c = activeColors[i];
        state.seats[c].control = 'bot';
        state.seats[c].name = `${PLAYER_VISUALS[c].label} Bot`;
        state.seats[c].connected = true;
      }
    }

    state.statusBanner = `${formatRoomName(hostName)} · Waiting for players`;

    this.hostState = state;
    this.hostColor = hostColor;
    this.endpointToClient.clear();

    try {
      await NearbyConnections.startAdvertising({
        endpointName: encodeAdvertisedEndpoint(roomCode, hostName),
        serviceId: NEARBY_SERVICE_ID,
      });
      this.broadcastHostState();
    } catch (err) {
      await this.stopAll();
      this.callbacks.onError(this.extractErr(err, 'Could not start hosting room.'));
    }
  }

  async startDiscovery(): Promise<void> {
    if (this.role === 'host') return;
    const ok = await this.ensurePermissions();
    if (!ok) return;

    await this.ensureListeners();
    this.role = 'client';
    this.discoveredMap.clear();
    this.callbacks.onRoomsDiscovered([]);

    try {
      await NearbyConnections.startDiscovery({ serviceId: NEARBY_SERVICE_ID });
    } catch (err) {
      this.callbacks.onError(this.extractErr(err, 'Could not search for nearby rooms.'));
    }
  }

  async stopDiscovery(): Promise<void> {
    if (!isAndroidNearbyAvailable()) return;
    try {
      await NearbyConnections.stopDiscovery();
    } catch {
      // ignore
    }
  }

  async joinRoom(params: {
    endpointId: string;
    playerToken: string;
    playerName: string;
  }): Promise<void> {
    const ok = await this.ensurePermissions();
    if (!ok) return;

    await this.ensureListeners();
    this.role = 'client';
    this.pendingJoin = {
      playerToken: params.playerToken,
      playerName: params.playerName.trim().slice(0, 18) || 'Player',
    };

    try {
      await NearbyConnections.stopDiscovery();
      await NearbyConnections.connectToEndpoint({
        endpointId: params.endpointId,
        endpointName: this.pendingJoin.playerName,
      });
    } catch (err) {
      this.pendingJoin = null;
      this.callbacks.onError(this.extractErr(err, 'Could not connect to room.'));
    }
  }

  private broadcastHostState(): void {
    if (!this.hostState || !this.hostColor) return;

    // 1. Update local host UI
    this.callbacks.onStateUpdate(this.hostState, this.hostColor, true);

    // 2. Send personalized state to each connected joiner endpoint
    for (const [endpointId, client] of this.endpointToClient.entries()) {
      const payload = JSON.stringify({
        type: 'room:state',
        state: this.hostState,
        yourColor: client.color,
        isHost: false,
      });
      void NearbyConnections.sendPayload({ endpointId, data: payload }).catch(() => {
        // Disconnect listener handles dropped peers
      });
    }
  }

  private scheduleHostBotIfNeeded(): void {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (!this.hostState) return;
    if (this.hostState.phase === 'lobby' || this.hostState.phase === 'finished') return;

    const currentColor = getCurrentTurnColor(this.hostState);
    const currentSeat = this.hostState.seats[currentColor];
    if (!currentSeat || currentSeat.control !== 'bot') return;

    if (this.hostState.phase === 'waiting_roll') {
      this.botTimer = setTimeout(() => {
        if (!this.hostState || this.hostState.phase !== 'waiting_roll') return;
        this.hostState = applyDiceRoll(this.hostState).nextState;
        this.broadcastHostState();
        this.scheduleHostBotIfNeeded();
      }, 850);
    } else if (this.hostState.phase === 'selecting_move') {
      this.botTimer = setTimeout(() => {
        if (!this.hostState || this.hostState.phase !== 'selecting_move') return;
        const pawnId = chooseBestBotPawn(this.hostState, currentColor);
        const res = applyPawnMove(this.hostState, currentColor, pawnId);
        if (res) {
          this.hostState = res.nextState;
          this.broadcastHostState();
          this.scheduleHostBotIfNeeded();
        }
      }, 1150);
    }
  }

  private handleHostEndpointDisconnected(endpointId: string): void {
    const client = this.endpointToClient.get(endpointId);
    if (!client || !this.hostState) return;
    this.endpointToClient.delete(endpointId);
    const seat = this.hostState.seats[client.color];
    if (seat) {
      // Keep playerToken reserved so the player can rejoin with the same colour!
      seat.connected = false;
      this.broadcastHostState();
    }
  }

  private handleHostPayload(endpointId: string, rawData: string): void {
    if (!this.hostState) return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(rawData) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = String(msg.type || '');

    if (type === 'room:join') {
      const playerToken = String(msg.playerToken || '').trim();
      const playerName = String(msg.playerName || 'Player').trim().slice(0, 18) || 'Player';

      // Rejoin check: match existing playerToken to restore exact same colour seat
      let assignedColor: PlayerColor | null = null;
      for (const c of this.hostState.activeColors) {
        if (this.hostState.seats[c].playerToken === playerToken && playerToken !== '') {
          assignedColor = c;
          break;
        }
      }

      // Otherwise assign first open human seat
      if (!assignedColor) {
        for (const c of this.hostState.activeColors) {
          const seat = this.hostState.seats[c];
          if (seat.playerToken === null && seat.control === 'human') {
            assignedColor = c;
            break;
          }
        }
      }

      if (!assignedColor) {
        void NearbyConnections.sendPayload({
          endpointId,
          data: JSON.stringify({
            type: 'room:error',
            message: 'Room is full (all colour seats are taken).',
          }),
        }).then(() => {
          setTimeout(() => {
            void NearbyConnections.disconnectFromEndpoint({ endpointId });
          }, 250);
        });
        return;
      }

      const seat = this.hostState.seats[assignedColor];
      const isRejoin = seat.playerToken !== null && seat.playerToken === playerToken;
      const finalToken = playerToken || `tok_${Date.now()}`;
      seat.playerToken = finalToken;
      seat.name = isRejoin && seat.name ? seat.name : playerName;
      seat.connected = true;

      // Remove stale endpoint mapping for the same colour if rejoining
      for (const [eid, existing] of this.endpointToClient.entries()) {
        if (existing.color === assignedColor) {
          this.endpointToClient.delete(eid);
        }
      }
      this.endpointToClient.set(endpointId, { color: assignedColor, playerToken: finalToken });
      this.broadcastHostState();
      return;
    }

    const sender = this.endpointToClient.get(endpointId);
    if (!sender) return;

    if (type === 'game:roll') {
      if (this.hostState.phase !== 'waiting_roll') return;
      if (sender.color !== getCurrentTurnColor(this.hostState)) return;
      this.hostState = applyDiceRoll(this.hostState).nextState;
      this.broadcastHostState();
      this.scheduleHostBotIfNeeded();
    } else if (type === 'game:move') {
      if (this.hostState.phase !== 'selecting_move') return;
      if (sender.color !== getActivePawnColor(this.hostState)) return;
      const pawnId = Number(msg.pawnId);
      const res = applyPawnMove(this.hostState, sender.color, pawnId);
      if (!res) return;
      this.hostState = res.nextState;
      this.broadcastHostState();
      this.scheduleHostBotIfNeeded();
    } else if (type === 'game:reaction') {
      const emoji = String(msg.emoji || '');
      if (!(REACTION_EMOJIS as readonly string[]).includes(emoji)) return;
      const senderName =
        this.hostState.seats[sender.color]?.name ?? PLAYER_VISUALS[sender.color].label;
      this.callbacks.onReaction?.({
        color: sender.color,
        senderName,
        emoji,
      });
      const payload = JSON.stringify({
        type: 'game:reaction',
        color: sender.color,
        senderName,
        emoji,
      });
      void NearbyConnections.sendPayloadToAll({ data: payload }).catch(() => {
        // ignore dropped peers
      });
    }
  }

  private handleClientPayload(rawData: string): void {
    try {
      const msg = JSON.parse(rawData) as {
        type: string;
        state?: LudoGameState;
        yourColor?: PlayerColor;
        message?: string;
        color?: PlayerColor;
        senderName?: string;
        emoji?: string;
      };
      if (msg.type === 'room:state' && msg.state && msg.yourColor) {
        this.pendingJoin = null;
        this.callbacks.onStateUpdate(msg.state, msg.yourColor, false);
      } else if (msg.type === 'room:error' && msg.message) {
        this.pendingJoin = null;
        this.callbacks.onError(msg.message);
      } else if (msg.type === 'game:reaction' && msg.color && msg.emoji) {
        this.callbacks.onReaction?.({
          color: msg.color,
          senderName: msg.senderName || PLAYER_VISUALS[msg.color].label,
          emoji: msg.emoji,
        });
      }
    } catch {
      // ignore malformed payload
    }
  }

  toggleBot(color: PlayerColor): void {
    if (this.role !== 'host' || !this.hostState || this.hostState.phase !== 'lobby') return;
    if (!this.hostState.activeColors.includes(color)) return;
    const seat = this.hostState.seats[color];
    if (seat.isHost || seat.playerToken !== null) return;
    seat.control = seat.control === 'bot' ? 'human' : 'bot';
    seat.name =
      seat.control === 'bot' ? `${PLAYER_VISUALS[color].label} Bot` : PLAYER_VISUALS[color].label;
    seat.connected = seat.control === 'bot';
    if (seat.control === 'bot') {
      this.hostState.teamMode = false;
    }
    this.broadcastHostState();
  }

  toggleTeamMode(): void {
    if (this.role !== 'host' || !this.hostState || this.hostState.phase !== 'lobby') return;
    if (!canEnableTeamMode(this.hostState, true)) {
      this.hostState.teamMode = false;
      this.callbacks.onError(
        '2v2 Team Mode is only available when 4 physical friends join (no bots).'
      );
      this.broadcastHostState();
      return;
    }
    this.hostState.teamMode = !this.hostState.teamMode;
    this.broadcastHostState();
  }

  startMatch(): void {
    if (this.role !== 'host' || !this.hostState || this.hostState.phase !== 'lobby') return;
    let convertedToBot = false;
    for (const c of this.hostState.activeColors) {
      const seat = this.hostState.seats[c];
      if (seat.control === 'human' && seat.playerToken === null) {
        seat.control = 'bot';
        seat.name = `${PLAYER_VISUALS[c].label} Bot`;
        seat.connected = true;
        convertedToBot = true;
      }
    }
    if (convertedToBot || !canEnableTeamMode(this.hostState, true)) {
      this.hostState.teamMode = false;
    }
    this.hostState.phase = 'waiting_roll';
    this.hostState.turnIndex = 0;
    const firstColor = getCurrentTurnColor(this.hostState);
    this.hostState.statusBanner = `${this.hostState.seats[firstColor].name} to roll`;
    this.broadcastHostState();
    this.scheduleHostBotIfNeeded();
  }

  rollDice(): void {
    if (this.role === 'host') {
      if (!this.hostState || !this.hostColor || this.hostState.phase !== 'waiting_roll') return;
      if (getCurrentTurnColor(this.hostState) !== this.hostColor) return;
      this.hostState = applyDiceRoll(this.hostState).nextState;
      this.broadcastHostState();
      this.scheduleHostBotIfNeeded();
    } else if (this.role === 'client' && this.clientHostEndpointId) {
      void NearbyConnections.sendPayload({
        endpointId: this.clientHostEndpointId,
        data: JSON.stringify({ type: 'game:roll' }),
      });
    }
  }

  movePawn(pawnId: number): void {
    if (this.role === 'host') {
      if (!this.hostState || !this.hostColor || this.hostState.phase !== 'selecting_move') return;
      if (getActivePawnColor(this.hostState) !== this.hostColor) return;
      const res = applyPawnMove(this.hostState, this.hostColor, pawnId);
      if (!res) return;
      this.hostState = res.nextState;
      this.broadcastHostState();
      this.scheduleHostBotIfNeeded();
    } else if (this.role === 'client' && this.clientHostEndpointId) {
      void NearbyConnections.sendPayload({
        endpointId: this.clientHostEndpointId,
        data: JSON.stringify({ type: 'game:move', pawnId }),
      });
    }
  }

  sendReaction(emoji: string): void {
    if (!(REACTION_EMOJIS as readonly string[]).includes(emoji)) return;
    if (this.role === 'host' && this.hostState && this.hostColor) {
      const senderName =
        this.hostState.seats[this.hostColor]?.name ?? PLAYER_VISUALS[this.hostColor].label;
      this.callbacks.onReaction?.({
        color: this.hostColor,
        senderName,
        emoji,
      });
      void NearbyConnections.sendPayloadToAll({
        data: JSON.stringify({
          type: 'game:reaction',
          color: this.hostColor,
          senderName,
          emoji,
        }),
      }).catch(() => {
        // ignore
      });
    } else if (this.role === 'client' && this.clientHostEndpointId) {
      void NearbyConnections.sendPayload({
        endpointId: this.clientHostEndpointId,
        data: JSON.stringify({ type: 'game:reaction', emoji }),
      });
    }
  }

  restartMatch(): void {
    if (this.role !== 'host' || !this.hostState) return;
    const prevSeats = this.hostState.seats;
    const keepTeam = Boolean(
      this.hostState.teamMode && canEnableTeamMode(this.hostState, false)
    );
    const fresh = createInitialGameState(
      this.hostState.roomCode,
      this.hostState.activeColors,
      'waiting_roll',
      keepTeam
    );
    for (const c of COLOR_ORDER) {
      fresh.seats[c].name = prevSeats[c].name;
      fresh.seats[c].control = prevSeats[c].control;
      fresh.seats[c].playerToken = prevSeats[c].playerToken;
      fresh.seats[c].connected = prevSeats[c].connected;
      fresh.seats[c].isHost = prevSeats[c].isHost;
    }
    const firstColor = getCurrentTurnColor(fresh);
    fresh.statusBanner = `${fresh.seats[firstColor].name} to roll`;
    this.hostState = fresh;
    this.broadcastHostState();
    this.scheduleHostBotIfNeeded();
  }

  async stopAll(): Promise<void> {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    this.role = 'idle';
    this.hostState = null;
    this.hostColor = null;
    this.endpointToClient.clear();
    this.discoveredMap.clear();
    this.clientHostEndpointId = null;
    this.pendingJoin = null;
    if (isAndroidNearbyAvailable()) {
      try {
        await NearbyConnections.stopAll();
      } catch {
        // ignore
      }
    }
  }

  async dispose(): Promise<void> {
    await this.stopAll();
    for (const l of this.listeners) {
      try {
        await l.remove();
      } catch {
        // ignore
      }
    }
    this.listeners = [];
  }
}
