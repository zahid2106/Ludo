import express from 'express';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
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
} from './src/game/ludoEngine.ts';
import type { LudoGameState, PlayerColor, RoomSummary } from './src/game/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface ClientConn {
  ws: WebSocket;
  roomCode: string | null;
  playerToken: string | null;
  color: PlayerColor | null;
}

interface RoomInstance {
  state: LudoGameState;
  clients: Set<ClientConn>;
  hostToken: string;
  botTimer: ReturnType<typeof setTimeout> | null;
}

const rooms = new Map<string, RoomInstance>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: RoomInstance, extra?: Record<string, unknown>): void {
  for (const client of room.clients) {
    sendJson(client.ws, {
      type: 'room:state',
      state: room.state,
      yourColor: client.color,
      isHost: client.playerToken === room.hostToken,
      ...extra,
    });
  }
}

function scheduleBotIfNeeded(room: RoomInstance): void {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  if (room.state.phase === 'lobby' || room.state.phase === 'finished') return;

  const currentColor = getCurrentTurnColor(room.state);
  const currentSeat = room.state.seats[currentColor];
  if (!currentSeat || currentSeat.control !== 'bot') return;

  if (room.state.phase === 'waiting_roll') {
    room.botTimer = setTimeout(() => {
      if (room.state.phase !== 'waiting_roll') return;
      const { nextState } = applyDiceRoll(room.state);
      room.state = nextState;
      broadcastRoom(room);
      scheduleBotIfNeeded(room);
    }, 950);
  } else if (room.state.phase === 'selecting_move') {
    room.botTimer = setTimeout(() => {
      if (room.state.phase !== 'selecting_move') return;
      const pawnId = chooseBestBotPawn(room.state, currentColor);
      const res = applyPawnMove(room.state, currentColor, pawnId);
      if (res) {
        room.state = res.nextState;
        broadcastRoom(room);
        scheduleBotIfNeeded(room);
      }
    }, 1100);
  }
}

function getLocalLanUrls(): string[] {
  const nets = os.networkInterfaces();
  const urls: string[] = [];
  for (const name of Object.keys(nets)) {
    const entries = nets[name];
    if (!entries) continue;
    for (const net of entries) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${PORT}`);
      }
    }
  }
  return urls;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    next();
  });

  app.get('/api/network-info', (_req, res) => {
    res.json({
      lanUrls: getLocalLanUrls(),
      port: PORT,
    });
  });

  app.get('/api/rooms', (_req, res) => {
    const list: RoomSummary[] = [];
    for (const room of rooms.values()) {
      const humanCount = room.state.activeColors.filter(
        (c) => room.state.seats[c].playerToken !== null
      ).length;
      list.push({
        roomCode: room.state.roomCode,
        playerCount: humanCount,
        maxPlayers: room.state.activeColors.length,
        started: room.state.phase !== 'lobby',
      });
    }
    res.json({ rooms: list });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const conn: ClientConn = {
      ws,
      roomCode: null,
      playerToken: null,
      color: null,
    };

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'room:create') {
        const playerToken = String(msg.playerToken || '').trim() || `tok_${Date.now()}`;
        const playerName = String(msg.playerName || 'Host').trim().slice(0, 18) || 'Host';
        const countNum = Number(msg.playerCount);
        const playerCount = countNum === 2 || countNum === 3 ? countNum : 4;
        const fillWithBots = Boolean(msg.fillWithBots);

        const roomCode = generateRoomCode();
        const activeColors = getActiveColorsForCount(playerCount);
        const state = createInitialGameState(roomCode, activeColors, 'lobby');

        const hostColor = activeColors[0];
        state.seats[hostColor].name = playerName;
        state.seats[hostColor].playerToken = playerToken;
        state.seats[hostColor].connected = true;
        state.seats[hostColor].isHost = true;
        state.seats[hostColor].control = 'human';

        if (fillWithBots) {
          for (let i = 1; i < activeColors.length; i++) {
            const c = activeColors[i];
            state.seats[c].control = 'bot';
            state.seats[c].name = `${PLAYER_VISUALS[c].label} Bot`;
            state.seats[c].connected = true;
          }
        }

        state.statusBanner = `Room ${roomCode} · Waiting for players`;

        const room: RoomInstance = {
          state,
          clients: new Set([conn]),
          hostToken: playerToken,
          botTimer: null,
        };
        rooms.set(roomCode, room);

        conn.roomCode = roomCode;
        conn.playerToken = playerToken;
        conn.color = hostColor;
        broadcastRoom(room);
        return;
      }

      if (type === 'room:join') {
        const roomCode = String(msg.roomCode || '').trim().toUpperCase();
        const playerToken = String(msg.playerToken || '').trim();
        const playerName = String(msg.playerName || 'Player').trim().slice(0, 18) || 'Player';
        const preferredColor = msg.preferredColor as PlayerColor | undefined;

        const room = rooms.get(roomCode);
        if (!room) {
          sendJson(ws, { type: 'room:error', message: `Room ${roomCode} not found` });
          return;
        }

        // Check if this playerToken already owns a seat (REJOIN WITH SAME COLOUR!)
        let assignedColor: PlayerColor | null = null;
        for (const c of room.state.activeColors) {
          if (room.state.seats[c].playerToken === playerToken && playerToken !== '') {
            assignedColor = c;
            break;
          }
        }

        // Otherwise assign preferred or first unclaimed human seat
        if (!assignedColor) {
          if (
            preferredColor &&
            room.state.activeColors.includes(preferredColor) &&
            room.state.seats[preferredColor].playerToken === null &&
            room.state.seats[preferredColor].control === 'human'
          ) {
            assignedColor = preferredColor;
          } else {
            for (const c of room.state.activeColors) {
              const seat = room.state.seats[c];
              if (seat.playerToken === null && seat.control === 'human') {
                assignedColor = c;
                break;
              }
            }
          }
        }

        if (!assignedColor) {
          sendJson(ws, { type: 'room:error', message: 'Room is full (all colour seats claimed)' });
          return;
        }

        const seat = room.state.seats[assignedColor];
        const isRejoin = seat.playerToken !== null && seat.playerToken === playerToken;
        seat.playerToken = playerToken || `tok_${Date.now()}`;
        seat.name = isRejoin && seat.name ? seat.name : playerName;
        seat.connected = true;

        conn.roomCode = roomCode;
        conn.playerToken = seat.playerToken;
        conn.color = assignedColor;
        room.clients.add(conn);

        broadcastRoom(room);
        return;
      }

      // Remaining actions require valid room membership
      if (!conn.roomCode || !conn.color) return;
      const room = rooms.get(conn.roomCode);
      if (!room) return;

      if (type === 'room:toggle_bot' && conn.playerToken === room.hostToken) {
        if (room.state.phase !== 'lobby') return;
        const targetColor = msg.color as PlayerColor;
        if (!room.state.activeColors.includes(targetColor)) return;
        const seat = room.state.seats[targetColor];
        if (seat.isHost || seat.playerToken !== null) return;
        seat.control = seat.control === 'bot' ? 'human' : 'bot';
        seat.name =
          seat.control === 'bot'
            ? `${PLAYER_VISUALS[targetColor].label} Bot`
            : PLAYER_VISUALS[targetColor].label;
        seat.connected = seat.control === 'bot';
        if (seat.control === 'bot') {
          room.state.teamMode = false;
        }
        broadcastRoom(room);
        return;
      }

      if (type === 'room:toggle_team' && conn.playerToken === room.hostToken) {
        if (room.state.phase !== 'lobby') return;
        if (!canEnableTeamMode(room.state, true)) {
          room.state.teamMode = false;
          sendJson(ws, {
            type: 'room:error',
            message: '2v2 Team Mode is only available when 4 physical friends join (no bots).',
          });
          broadcastRoom(room);
          return;
        }
        room.state.teamMode = !room.state.teamMode;
        broadcastRoom(room);
        return;
      }

      if (type === 'room:start' && conn.playerToken === room.hostToken) {
        if (room.state.phase !== 'lobby') return;
        // Convert any unjoined human seats into bots if fewer joined, or start if >= 2 seats ready
        let convertedToBot = false;
        for (const c of room.state.activeColors) {
          const seat = room.state.seats[c];
          if (seat.control === 'human' && seat.playerToken === null) {
            seat.control = 'bot';
            seat.name = `${PLAYER_VISUALS[c].label} Bot`;
            seat.connected = true;
            convertedToBot = true;
          }
        }
        if (convertedToBot || !canEnableTeamMode(room.state, true)) {
          room.state.teamMode = false;
        }
        room.state.phase = 'waiting_roll';
        room.state.turnIndex = 0;
        const firstColor = getCurrentTurnColor(room.state);
        room.state.statusBanner = `${room.state.seats[firstColor].name} to roll`;
        broadcastRoom(room);
        scheduleBotIfNeeded(room);
        return;
      }

      if (type === 'game:roll') {
        if (room.state.phase !== 'waiting_roll') return;
        const turnColor = getCurrentTurnColor(room.state);
        if (conn.color !== turnColor) return;

        const { nextState } = applyDiceRoll(room.state);
        room.state = nextState;
        broadcastRoom(room);
        scheduleBotIfNeeded(room);
        return;
      }

      if (type === 'game:move') {
        if (room.state.phase !== 'selecting_move') return;
        const pawnColor = getActivePawnColor(room.state);
        if (conn.color !== pawnColor) return;

        const pawnId = Number(msg.pawnId);
        const res = applyPawnMove(room.state, pawnColor, pawnId);
        if (!res) return;

        room.state = res.nextState;
        broadcastRoom(room);
        scheduleBotIfNeeded(room);
        return;
      }

      if (type === 'voice:audio') {
        if (typeof msg.data !== 'string' || msg.data.length === 0 || msg.data.length > 24000) {
          return;
        }
        for (const peer of room.clients) {
          if (peer !== conn) {
            sendJson(peer.ws, {
              type: 'voice:audio',
              fromColor: conn.color,
              data: msg.data,
            });
          }
        }
        return;
      }

      if (type === 'game:reaction') {
        const emoji = String(msg.emoji || '');
        if (!(REACTION_EMOJIS as readonly string[]).includes(emoji)) return;
        const senderName =
          room.state.seats[conn.color]?.name ?? PLAYER_VISUALS[conn.color].label;
        for (const peer of room.clients) {
          sendJson(peer.ws, {
            type: 'game:reaction',
            color: conn.color,
            senderName,
            emoji,
          });
        }
        return;
      }

      if (type === 'game:restart' && conn.playerToken === room.hostToken) {
        const prevSeats = room.state.seats;
        const keepTeam = Boolean(
          room.state.teamMode && canEnableTeamMode(room.state, false)
        );
        const fresh = createInitialGameState(
          room.state.roomCode,
          room.state.activeColors,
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
        room.state = fresh;
        broadcastRoom(room);
        scheduleBotIfNeeded(room);
        return;
      }
    });

    ws.on('close', () => {
      if (!conn.roomCode) return;
      const room = rooms.get(conn.roomCode);
      if (!room) return;
      room.clients.delete(conn);
      if (conn.color && room.state.seats[conn.color]) {
        // Keep playerToken reserved so player can rejoin with the same colour!
        room.state.seats[conn.color].connected = false;
        broadcastRoom(room);
      }
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Royal Ludo 3D server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
