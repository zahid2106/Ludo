import {
  Bot,
  ChevronDown,
  ChevronUp,
  Compass,
  Menu,
  Pause,
  RotateCcw,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LobbyModal } from './components/LobbyModal.tsx';
import {
  PLAYER_VISUALS,
  applyDiceRoll,
  applyPawnMove,
  chooseBestBotPawn,
  createInitialGameState,
  getActiveColorsForCount,
  getCurrentTurnColor,
} from './game/ludoEngine.ts';
import type { LudoGameState, PlayerColor } from './game/types.ts';
import {
  NearbyMultiplayerManager,
  isAndroidNearbyAvailable,
  type DiscoveredNearbyRoom,
} from './network/nearbyBridge.ts';
import { LudoViewport } from './three/LudoViewport.tsx';
import { soundEngine } from './three/soundEngine.ts';

type PlayMode = 'solo' | 'pass_and_play' | 'lan_room';
type ScreenState = 'title' | 'playing';

function getOrCreatePlayerToken(): string {
  const existing = localStorage.getItem('ludo_player_token');
  if (existing) return existing;
  const created =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `tok_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  localStorage.setItem('ludo_player_token', created);
  return created;
}

const PIP_MAP: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

function DiceFaceGraphic({ value, size = 40 }: { value: number | null; size?: number }) {
  const face = value && value >= 1 && value <= 6 ? value : 1;
  const pips = PIP_MAP[face] ?? PIP_MAP[1];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
      className="shrink-0 drop-shadow"
    >
      <rect
        x="4"
        y="4"
        width="92"
        height="92"
        rx="20"
        fill="#FAF6EC"
        stroke="#CBBBA0"
        strokeWidth="5"
      />
      {pips.map(([cx, cy], idx) => (
        <circle
          key={idx}
          cx={cx}
          cy={cy}
          r={face === 1 ? 13 : 9.5}
          fill={face === 1 ? '#D62828' : '#1E1B18'}
        />
      ))}
    </svg>
  );
}

export default function App() {
  const [screen, setScreen] = useState<ScreenState>('title');
  const [mode, setMode] = useState<PlayMode>('solo');
  const [playerCount, setPlayerCount] = useState<2 | 3 | 4>(4);

  const [localState, setLocalState] = useState<LudoGameState>(() =>
    createInitialGameState('LOCAL', getActiveColorsForCount(4), 'waiting_roll')
  );

  const isNativeNearby = useMemo(() => isAndroidNearbyAvailable(), []);

  // Multiplayer Room State (Google Nearby P2P_STAR on Android APK, WebSocket on Web)
  const wsRef = useRef<WebSocket | null>(null);
  const nearbyRef = useRef<NearbyMultiplayerManager | null>(null);
  const [lanState, setLanState] = useState<LudoGameState | null>(null);
  const [lanColor, setLanColor] = useState<PlayerColor | null>(null);
  const [lanIsHost, setLanIsHost] = useState(false);
  const [lanError, setLanError] = useState<string | null>(null);
  const [nearbyRooms, setNearbyRooms] = useState<DiscoveredNearbyRoom[]>([]);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);

  // UI overlays & preferences
  const [showLobby, setShowLobby] = useState(false);
  const [showPause, setShowPause] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cameraResetNonce, setCameraResetNonce] = useState(0);
  const [homeToast, setHomeToast] = useState<{ color: PlayerColor; name: string } | null>(null);
  const [showVictoryModal, setShowVictoryModal] = useState(false);
  const lastCelebratedMoveRef = useRef<number>(0);

  const playerToken = useMemo(() => getOrCreatePlayerToken(), []);

  const activeState = mode === 'lan_room' && lanState ? lanState : localState;
  const turnColor = getCurrentTurnColor(activeState);

  // Trigger single-pawn home toast & delayed Victory Modal so Dancing Robot + Dhol Beats are clearly visible
  useEffect(() => {
    const mv = activeState.lastMove;
    if (mv && mv.id !== lastCelebratedMoveRef.current) {
      lastCelebratedMoveRef.current = mv.id;
      if (mv.toProgress === 56 && !mv.allFourHome && activeState.phase !== 'finished') {
        const seatName = activeState.seats[mv.color]?.name ?? PLAYER_VISUALS[mv.color].label;
        setHomeToast({ color: mv.color, name: seatName });
        const t = window.setTimeout(() => setHomeToast(null), 2400);
        return () => window.clearTimeout(t);
      }
    }
  }, [activeState.lastMove, activeState.phase, activeState.seats]);

  useEffect(() => {
    if (screen === 'playing' && activeState.phase === 'finished') {
      setShowVictoryModal(false);
      const timer = window.setTimeout(() => {
        setShowVictoryModal(true);
      }, 4200);
      return () => window.clearTimeout(timer);
    }
    setShowVictoryModal(false);
  }, [screen, activeState.phase]);

  // Determine which colour the camera should face:
  // - Solo: always face Red (player's own colour)
  // - Pass & Play: smoothly rotate to face current turn's colour
  // - Multiplayer Room: face the phone's own assigned colour
  const cameraTargetColor: PlayerColor =
    mode === 'lan_room' && lanColor
      ? lanColor
      : mode === 'pass_and_play'
      ? turnColor
      : activeState.activeColors[0] ?? 'red';

  const canLocalInteract = useMemo(() => {
    if (screen !== 'playing' || showPause || showLobby) {
      return false;
    }
    if (activeState.phase !== 'waiting_roll' && activeState.phase !== 'selecting_move') {
      return false;
    }
    if (mode === 'lan_room') {
      return lanColor !== null && turnColor === lanColor;
    }
    const seat = activeState.seats[turnColor];
    return seat?.control === 'human';
  }, [
    screen,
    showPause,
    showLobby,
    activeState.phase,
    activeState.seats,
    mode,
    lanColor,
    turnColor,
  ]);

  // Initialize Google Nearby Connections P2P_STAR Manager on Android APK
  useEffect(() => {
    if (!isNativeNearby) return;
    const manager = new NearbyMultiplayerManager({
      onStateUpdate: (nextState, yourColor, isHost) => {
        setLanState(nextState);
        setLanColor(yourColor);
        setLanIsHost(isHost);
        setLanError(null);
        setIsConnecting(false);
        setIsDiscovering(false);
        if (nextState.phase !== 'lobby') {
          setMode('lan_room');
          setShowLobby(false);
          setScreen('playing');
        }
      },
      onError: (msg) => {
        setIsConnecting(false);
        setLanError(msg);
      },
      onRoomsDiscovered: (rooms) => {
        setNearbyRooms(rooms);
      },
      onConnectionLost: (msg) => {
        setIsConnecting(false);
        setLanState(null);
        setLanColor(null);
        setLanIsHost(false);
        setLanError(msg);
        setShowLobby(true);
      },
    });
    nearbyRef.current = manager;
    return () => {
      void manager.dispose();
      nearbyRef.current = null;
    };
  }, [isNativeNearby]);

  // Connect WebSocket helper for browser multiplayer (same origin, no manual IP)
  const ensureWebSocket = useCallback((): Promise<WebSocket> => {
    return new Promise((resolve, reject) => {
      const current = wsRef.current;
      if (current && current.readyState === WebSocket.OPEN) {
        resolve(current);
        return;
      }
      if (current) {
        try {
          current.close();
        } catch {
          // ignore
        }
      }
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setLanError(null);
        resolve(ws);
      };
      ws.onerror = () => {
        setLanError('Could not connect to multiplayer room server.');
        reject(new Error('WebSocket error'));
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as {
            type: string;
            state?: LudoGameState;
            yourColor?: PlayerColor;
            isHost?: boolean;
            message?: string;
          };
          if (msg.type === 'room:state' && msg.state) {
            setLanState(msg.state);
            if (msg.yourColor) setLanColor(msg.yourColor);
            if (typeof msg.isHost === 'boolean') setLanIsHost(msg.isHost);
            setLanError(null);
            if (msg.state.phase !== 'lobby') {
              setMode('lan_room');
              setShowLobby(false);
              setScreen('playing');
            }
          } else if (msg.type === 'room:error' && msg.message) {
            setLanError(msg.message);
          }
        } catch {
          // ignore malformed packet
        }
      };
      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
      };
    });
  }, []);

  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);

  // Local Solo / Pass-and-Play start
  const startLocalGame = useCallback(
    (chosenMode: 'solo' | 'pass_and_play', count: 2 | 3 | 4) => {
      soundEngine.unlock();
      soundEngine.stopCelebration();
      const colors = getActiveColorsForCount(count);
      const fresh = createInitialGameState('LOCAL', colors, 'waiting_roll');
      if (chosenMode === 'solo') {
        fresh.seats[colors[0]].name = 'You';
        for (let i = 1; i < colors.length; i++) {
          const c = colors[i];
          fresh.seats[c].control = 'bot';
          fresh.seats[c].name = `${PLAYER_VISUALS[c].label} Bot`;
        }
        fresh.statusBanner = 'Your turn · Roll the dice';
      } else {
        for (const c of colors) {
          fresh.seats[c].control = 'human';
          fresh.seats[c].name = PLAYER_VISUALS[c].label;
        }
      }
      setHomeToast(null);
      setShowVictoryModal(false);
      setMode(chosenMode);
      setLocalState(fresh);
      setShowPause(false);
      setScreen('playing');
      setCameraResetNonce((n) => n + 1);
    },
    []
  );

  // Bot turn automation for Solo mode
  useEffect(() => {
    if (screen !== 'playing' || mode !== 'solo' || showPause) return;
    if (localState.phase === 'finished' || localState.phase === 'lobby') return;

    const currentSeat = localState.seats[turnColor];
    if (!currentSeat || currentSeat.control !== 'bot') return;

    if (localState.phase === 'waiting_roll') {
      const timer = setTimeout(() => {
        setLocalState((prev) => {
          if (prev.phase !== 'waiting_roll') return prev;
          return applyDiceRoll(prev).nextState;
        });
      }, 950);
      return () => clearTimeout(timer);
    }

    if (localState.phase === 'selecting_move') {
      const timer = setTimeout(() => {
        setLocalState((prev) => {
          if (prev.phase !== 'selecting_move') return prev;
          const activeCol = getCurrentTurnColor(prev);
          const pawnId = chooseBestBotPawn(prev, activeCol);
          const res = applyPawnMove(prev, activeCol, pawnId);
          return res ? res.nextState : prev;
        });
      }, 1100);
      return () => clearTimeout(timer);
    }
  }, [screen, mode, showPause, localState, turnColor]);

  // Roll Dice Handler (Local or Nearby/LAN Host-Synced)
  const handleRollDice = useCallback(() => {
    if (!canLocalInteract || activeState.phase !== 'waiting_roll') return;
    soundEngine.unlock();
    if (mode === 'lan_room') {
      if (isNativeNearby) {
        nearbyRef.current?.rollDice();
      } else {
        wsRef.current?.send(JSON.stringify({ type: 'game:roll' }));
      }
    } else {
      setLocalState((prev) => {
        if (prev.phase !== 'waiting_roll') return prev;
        return applyDiceRoll(prev).nextState;
      });
    }
  }, [canLocalInteract, activeState.phase, mode, isNativeNearby]);

  // Select Pawn Handler (Local or Nearby/LAN Host-Synced)
  const handleSelectPawn = useCallback(
    (pawnId: number) => {
      if (!canLocalInteract || activeState.phase !== 'selecting_move') return;
      if (!activeState.legalPawnIds.includes(pawnId)) return;
      soundEngine.unlock();

      if (mode === 'lan_room') {
        if (isNativeNearby) {
          nearbyRef.current?.movePawn(pawnId);
        } else {
          wsRef.current?.send(JSON.stringify({ type: 'game:move', pawnId }));
        }
      } else {
        setLocalState((prev) => {
          if (prev.phase !== 'selecting_move') return prev;
          const c = getCurrentTurnColor(prev);
          const res = applyPawnMove(prev, c, pawnId);
          return res ? res.nextState : prev;
        });
      }
    },
    [canLocalInteract, activeState.phase, activeState.legalPawnIds, mode, isNativeNearby]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showLobby) {
        if (e.key === 'Escape') {
          setShowLobby(false);
        }
        return;
      }

      if (screen === 'title') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          startLocalGame(mode === 'pass_and_play' ? 'pass_and_play' : 'solo', playerCount);
        }
        return;
      }

      if (e.key === 'Escape') {
        setShowPause((p) => !p);
        return;
      }

      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((c) => !c);
        return;
      }

      if (e.key === ' ' || e.key === 'Enter') {
        if (!canLocalInteract) return;
        e.preventDefault();
        if (activeState.phase === 'waiting_roll') {
          handleRollDice();
        } else if (
          activeState.phase === 'selecting_move' &&
          activeState.legalPawnIds.length === 1
        ) {
          handleSelectPawn(activeState.legalPawnIds[0]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    screen,
    mode,
    playerCount,
    showLobby,
    canLocalInteract,
    activeState.phase,
    activeState.legalPawnIds,
    startLocalGame,
    handleRollDice,
    handleSelectPawn,
  ]);

  // Multiplayer Room Actions (Nearby P2P_STAR on Android APK, WebSocket on Web)
  const handleStartDiscovery = useCallback(() => {
    if (!isNativeNearby || !nearbyRef.current) return;
    setLanError(null);
    setIsDiscovering(true);
    void nearbyRef.current.startDiscovery();
  }, [isNativeNearby]);

  const handleStopDiscovery = useCallback(() => {
    if (!isNativeNearby || !nearbyRef.current) return;
    setIsDiscovering(false);
    void nearbyRef.current.stopDiscovery();
  }, [isNativeNearby]);

  const handleCreateRoom = async (
    playerName: string,
    count: 2 | 3 | 4,
    fillWithBots: boolean
  ) => {
    setLanError(null);
    if (isNativeNearby && nearbyRef.current) {
      await nearbyRef.current.createHostRoom({
        playerToken,
        playerName,
        playerCount: count,
        fillWithBots,
      });
      return;
    }
    try {
      const ws = await ensureWebSocket();
      ws.send(
        JSON.stringify({
          type: 'room:create',
          playerToken,
          playerName,
          playerCount: count,
          fillWithBots,
        })
      );
    } catch {
      // error handled in ensureWebSocket
    }
  };

  const handleJoinNearbyRoom = async (endpointId: string, playerName: string) => {
    if (!isNativeNearby || !nearbyRef.current) return;
    setLanError(null);
    setIsConnecting(true);
    setIsDiscovering(false);
    await nearbyRef.current.joinRoom({
      endpointId,
      playerToken,
      playerName,
    });
  };

  const handleJoinRoom = async (roomCode: string, playerName: string) => {
    try {
      const ws = await ensureWebSocket();
      ws.send(
        JSON.stringify({
          type: 'room:join',
          roomCode,
          playerToken,
          playerName,
        })
      );
    } catch {
      // error handled
    }
  };

  const handleToggleBot = (color: PlayerColor) => {
    if (isNativeNearby) {
      nearbyRef.current?.toggleBot(color);
    } else {
      wsRef.current?.send(JSON.stringify({ type: 'room:toggle_bot', color }));
    }
  };

  const handleStartLanMatch = () => {
    if (isNativeNearby) {
      nearbyRef.current?.startMatch();
    } else {
      wsRef.current?.send(JSON.stringify({ type: 'room:start' }));
    }
  };

  const handleLeaveRoom = () => {
    soundEngine.stopCelebration();
    if (isNativeNearby) {
      void nearbyRef.current?.stopAll();
    } else {
      wsRef.current?.close();
      wsRef.current = null;
    }
    setIsDiscovering(false);
    setIsConnecting(false);
    setNearbyRooms([]);
    setLanState(null);
    setLanColor(null);
    setLanIsHost(false);
    setLanError(null);
    setShowVictoryModal(false);
    setMode('solo');
    setScreen('title');
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleRestart = () => {
    soundEngine.unlock();
    soundEngine.stopCelebration();
    setShowVictoryModal(false);
    setHomeToast(null);
    if (mode === 'lan_room') {
      if (lanIsHost) {
        if (isNativeNearby) {
          nearbyRef.current?.restartMatch();
        } else {
          wsRef.current?.send(JSON.stringify({ type: 'game:restart' }));
        }
      }
      setShowPause(false);
    } else {
      startLocalGame(mode === 'pass_and_play' ? 'pass_and_play' : 'solo', playerCount);
    }
  };

  const activeVis = PLAYER_VISUALS[turnColor];
  const bottomColor = cameraTargetColor;
  const bottomSeat = activeState.seats[bottomColor];
  const bottomVis = PLAYER_VISUALS[bottomColor];
  const bottomHomeCount = bottomSeat.pawns.filter((p) => p.progress === 56).length;
  const opponentColors = activeState.activeColors.filter((c) => c !== bottomColor);
  const canRollNow = canLocalInteract && activeState.phase === 'waiting_roll';

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#241638]">
      {/* Isolated Full-Viewport 3D WebGL Canvas */}
      <LudoViewport
        gameState={activeState}
        cameraTargetColor={cameraTargetColor}
        cameraResetNonce={cameraResetNonce}
        isTitleScreen={screen === 'title'}
        canLocalInteract={canLocalInteract}
        onRollDice={handleRollDice}
        onSelectPawn={handleSelectPawn}
      />

      {/* TITLE SCREEN OVERLAY */}
      {screen === 'title' && (
        <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between px-4 pb-5 hud-safe-top hud-safe-bottom md:p-10 bg-gradient-to-t md:bg-gradient-to-r from-[#1A0F2B]/90 via-[#1A0F2B]/45 to-transparent">
          {/* Top Bar minimal utility */}
          <div className="flex items-center justify-between gap-2 pointer-events-auto">
            <div className="text-xs text-stone-300 tracking-wide truncate">
              3D Tabletop · Standard Ludo
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                className="p-2.5 rounded-full bg-[#1C122D]/90 border border-white/15 text-stone-200 hover:text-white transition-colors cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Left/Bottom Hero Lockup leaving live 3D board clearly visible */}
          <div className="w-full max-w-md space-y-4 pointer-events-auto mt-auto md:my-auto">
            {/* Bespoke Inline SVG Crown & Dice Lockup */}
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <svg
                  width="40"
                  height="40"
                  viewBox="0 0 44 44"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-hidden="true"
                  className="shrink-0"
                >
                  <rect
                    x="3"
                    y="3"
                    width="38"
                    height="38"
                    rx="9"
                    fill="#26173E"
                    stroke="#E7BF5A"
                    strokeWidth="2.5"
                  />
                  <path
                    d="M12 28L14 17L22 22L30 17L32 28H12Z"
                    fill="#E7BF5A"
                  />
                  <circle cx="14" cy="14" r="2.2" fill="#E53235" />
                  <circle cx="22" cy="12" r="2.2" fill="#F2B21B" />
                  <circle cx="30" cy="14" r="2.2" fill="#1FA349" />
                </svg>
                <h1 className="font-display text-3xl md:text-5xl font-bold tracking-tight text-[#FBF8F1]">
                  Royal Ludo 3D
                </h1>
              </div>
              <p className="text-xs md:text-sm text-stone-300 leading-relaxed">
                Classic 3D board, square-by-square hopping pawns, rolling 3D dice,
                and local Wi-Fi / hotspot multiplayer.
              </p>
            </div>

            {/* Mode & Player Count Selectors */}
            <div className="space-y-2.5 bg-[#1D132E]/94 border border-white/15 rounded-xl p-3.5 md:p-4 shadow-2xl">
              <div className="flex items-center gap-1 p-1 bg-[#130C20] rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={() => setMode('solo')}
                  className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'solo'
                      ? 'bg-white/14 text-white'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  Solo vs Bots
                </button>
                <button
                  type="button"
                  onClick={() => setMode('pass_and_play')}
                  className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'pass_and_play'
                      ? 'bg-white/14 text-white'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  Pass & Play
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-stone-300">Players</span>
                <div className="flex items-center gap-1.5">
                  {([2, 3, 4] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setPlayerCount(cnt)}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer tabular-nums ${
                        playerCount === cnt
                          ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                          : 'bg-[#130C20] border-white/12 text-stone-300 hover:border-white/25'
                      }`}
                    >
                      {cnt}P
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  startLocalGame(
                    mode === 'pass_and_play' ? 'pass_and_play' : 'solo',
                    playerCount
                  )
                }
                className="w-full py-3 text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-stone-950 rounded-lg transition-colors cursor-pointer"
              >
                Start Match
              </button>

              <button
                type="button"
                onClick={() => setShowLobby(true)}
                className="w-full py-2.5 text-xs font-medium bg-[#130C20] hover:bg-white/10 text-stone-200 border border-white/12 rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Wifi className="w-3.5 h-3.5 text-amber-400" />
                Host or Join Wi-Fi / Hotspot Room
              </button>
            </div>
          </div>

          {/* Single Flat Control-Hint Line (desktop only to keep mobile spacious) */}
          <div className="hidden md:block text-xs text-stone-400 pointer-events-none">
            Click Dice or Space to Roll · Click Highlighted Pawn to Hop · Drag to Orbit · H Hide Dock
          </div>
        </div>
      )}

      {/* PLAYING HUD OVERLAY (Reference-Inspired Mobile Ludo Layout) */}
      {screen === 'playing' && (
        <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between px-3 md:px-5 hud-safe-top hud-safe-bottom">
          {/* TOP ZONE: Circular Menu Controls + Match Status + Opponent Cards Above Board */}
          <div className="space-y-2.5">
            {/* Row 1: Top Controls & Status */}
            <div className="flex items-center justify-between gap-2">
              <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowPause(true)}
                  aria-label="Pause or Menu"
                  className="w-9 h-9 rounded-full bg-[#1C122D]/90 border border-white/20 text-stone-100 hover:border-amber-400/70 flex items-center justify-center transition-colors cursor-pointer shadow"
                >
                  <Menu className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                  className="w-9 h-9 rounded-full bg-[#1C122D]/90 border border-white/20 text-stone-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer shadow"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              </div>

              {/* Compact Status Banner */}
              <div className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#1C122D]/92 border border-white/15 max-w-[70%] shadow">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: activeVis.hex }}
                />
                <span className="text-xs font-medium text-stone-100 truncate">
                  {activeState.statusBanner}
                </span>
                {mode === 'lan_room' && (
                  <span className="font-mono-num text-[11px] font-semibold text-amber-300 shrink-0 pl-1 border-l border-white/15">
                    {activeState.roomCode}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowPause(true)}
                aria-label="Pause"
                className="hidden sm:flex pointer-events-auto w-9 h-9 rounded-full bg-[#1C122D]/90 border border-white/20 text-stone-200 hover:text-white items-center justify-center transition-colors cursor-pointer shadow"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>

            {/* Row 2: Opponent Seat Cards Above Board */}
            <div className="flex items-center justify-center gap-2 flex-wrap">
              {opponentColors.map((c) => {
                const seat = activeState.seats[c];
                const vis = PLAYER_VISUALS[c];
                const homeCount = seat.pawns.filter((p) => p.progress === 56).length;
                const isTurn = c === turnColor && activeState.phase !== 'finished';

                return (
                  <div
                    key={c}
                    className="pointer-events-auto flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#1C122D]/92 border-2 transition-all min-w-0 shadow-md"
                    style={{
                      borderColor: isTurn ? vis.hex : 'rgba(255,255,255,0.14)',
                      boxShadow: isTurn ? `0 0 12px ${vis.hex}55` : undefined,
                    }}
                  >
                    <div
                      className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 text-white"
                      style={{ backgroundColor: vis.hex }}
                    >
                      {seat.control === 'bot' ? (
                        <Bot className="w-4 h-4" />
                      ) : (
                        <User className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0 leading-tight">
                      <div className="text-[11px] font-semibold text-stone-100 truncate max-w-[78px]">
                        {seat.name}
                      </div>
                      <div className="text-[10px] text-stone-300 tabular-nums">
                        {homeCount}/4 home
                      </div>
                    </div>
                    {isTurn && activeState.currentDice && (
                      <DiceFaceGraphic value={activeState.currentDice} size={24} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* BOTTOM ZONE: Player Card + Interactive Dice Box + Quick Controls Below Board */}
          <div className="flex flex-col items-center gap-1.5">
            {dockCollapsed && (
              <button
                type="button"
                onClick={() => setDockCollapsed(false)}
                className="pointer-events-auto px-3.5 py-1.5 text-xs font-medium text-stone-200 bg-[#1C122D]/92 border border-white/15 rounded-lg flex items-center gap-1.5 cursor-pointer shadow-lg"
              >
                <ChevronUp className="w-3.5 h-3.5" />
                Show Controls
              </button>
            )}

            {!dockCollapsed && (
              <div className="pointer-events-auto w-full max-w-lg bg-[#1C122D]/95 border border-white/15 rounded-2xl p-2.5 md:px-4 md:py-3 flex items-center justify-between gap-2.5 shadow-2xl">
                {/* Bottom Player Seat Card (Matches Reference Bottom-Left Card) */}
                <div
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl border-2 min-w-0 shrink"
                  style={{
                    backgroundColor: '#130C20',
                    borderColor:
                      bottomColor === turnColor ? bottomVis.hex : 'rgba(255,255,255,0.16)',
                  }}
                >
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 text-white font-display font-bold text-sm"
                    style={{ backgroundColor: bottomVis.hex }}
                  >
                    {bottomSeat.control === 'bot' ? (
                      <Bot className="w-5 h-5" />
                    ) : (
                      <User className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0 leading-tight">
                    <div className="text-xs font-semibold text-white truncate max-w-[82px]">
                      {bottomSeat.name}
                    </div>
                    <div className="text-[11px] text-stone-300 tabular-nums">
                      {bottomHomeCount}/4 · {bottomVis.label}
                    </div>
                  </div>
                </div>

                {/* Tactile Dice Box + Primary Roll Button */}
                <button
                  type="button"
                  onClick={handleRollDice}
                  disabled={!canRollNow}
                  className={`flex items-center gap-2.5 px-3 py-1.5 rounded-xl border-2 transition-all shrink-0 ${
                    canRollNow
                      ? 'bg-amber-500 hover:bg-amber-400 border-amber-200 text-stone-950 cursor-pointer shadow-lg'
                      : 'bg-[#130C20] border-white/12 text-stone-200 cursor-default'
                  }`}
                >
                  <DiceFaceGraphic
                    value={activeState.currentDice ?? activeState.lastMove?.diceValue ?? 1}
                    size={36}
                  />
                  <div className="text-left leading-tight pr-0.5">
                    <div className="text-xs font-bold whitespace-nowrap">
                      {canRollNow
                        ? 'ROLL'
                        : activeState.phase === 'selecting_move' && canLocalInteract
                        ? 'TAP PAWN'
                        : activeState.currentDice
                        ? `ROLLED ${activeState.currentDice}`
                        : 'WAIT'}
                    </div>
                    <div
                      className={`text-[10px] whitespace-nowrap ${
                        canRollNow ? 'text-stone-900 font-medium' : 'text-stone-400'
                      }`}
                    >
                      {canRollNow
                        ? 'Tap to roll'
                        : activeState.phase === 'selecting_move' && canLocalInteract
                        ? 'Pick glowing'
                        : `${activeVis.label}'s turn`}
                    </div>
                  </div>
                </button>

                {/* Right Utility Stack: Face Colour + Wi-Fi + Collapse */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCameraResetNonce((n) => n + 1)}
                    aria-label={`Face ${bottomVis.label}`}
                    title={`Face ${bottomVis.label}`}
                    className="w-9 h-9 rounded-lg bg-white/8 hover:bg-white/15 text-stone-200 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Compass className="w-4 h-4 text-amber-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLobby(true)}
                    aria-label="Wi-Fi Room"
                    title={mode === 'lan_room' ? `Room ${activeState.roomCode}` : 'Wi-Fi Room'}
                    className="w-9 h-9 rounded-lg bg-white/8 hover:bg-white/15 text-stone-200 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    {mode === 'lan_room' ? (
                      <Users className="w-4 h-4 text-amber-400" />
                    ) : (
                      <Wifi className="w-4 h-4 text-amber-400" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDockCollapsed(true)}
                    aria-label="Hide Controls"
                    title="Hide Controls"
                    className="hidden sm:flex w-9 h-9 rounded-lg bg-white/8 hover:bg-white/15 text-stone-300 items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CELEBRATION BANNER (Single Pawn Home Toast or Grand Robot + Dhol Showcase) */}
      {screen === 'playing' && homeToast && activeState.phase !== 'finished' && (
        <div className="fixed top-28 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
          <div
            className="px-4 py-2 rounded-xl bg-[#1C122D] border-2 shadow-2xl flex items-center gap-2 text-xs font-bold text-white whitespace-nowrap"
            style={{ borderColor: PLAYER_VISUALS[homeToast.color].hex }}
          >
            <Trophy className="w-4 h-4 text-amber-400" />
            <span>{homeToast.name} piece entered Home!</span>
          </div>
        </div>
      )}

      {screen === 'playing' && activeState.phase === 'finished' && !showVictoryModal && (
        <div className="fixed top-28 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
          <div className="px-4 py-2.5 rounded-2xl bg-[#1C122D]/95 border-2 border-amber-400 shadow-2xl flex items-center gap-3">
            <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="text-left leading-tight">
              <div className="text-xs font-bold text-white">
                {activeState.winnerOrder[0]
                  ? `${activeState.seats[activeState.winnerOrder[0]].name} Wins!`
                  : 'Victory!'}
              </div>
              <div className="text-[11px] text-amber-300">
                Robot Dance & Dhol Celebration
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowVictoryModal(true)}
              className="px-3 py-1.5 text-[11px] font-semibold bg-amber-500 hover:bg-amber-400 text-stone-950 rounded-lg cursor-pointer"
            >
              Podium
            </button>
          </div>
        </div>
      )}

      {/* VICTORY MODAL */}
      {screen === 'playing' && activeState.phase === 'finished' && showVictoryModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm bg-[#181B20] border border-white/12 rounded-xl p-6 text-center space-y-5 shadow-2xl">
            <div className="w-12 h-12 mx-auto rounded-full bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
              <Trophy className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold text-stone-100">
                Match Complete
              </h2>
              <p className="text-xs text-stone-400 mt-1">
                Final podium standings
              </p>
            </div>
            <div className="space-y-2 text-left">
              {activeState.winnerOrder.map((c, idx) => (
                <div
                  key={c}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#111317] border border-white/10"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-num text-xs text-amber-400 w-5">
                      #{idx + 1}
                    </span>
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: PLAYER_VISUALS[c].hex }}
                    />
                    <span className="text-sm font-medium text-stone-100">
                      {activeState.seats[c].name}
                    </span>
                  </div>
                  <span className="text-xs text-stone-400">
                    {PLAYER_VISUALS[c].label}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (mode === 'lan_room') handleLeaveRoom();
                  else setScreen('title');
                }}
                className="flex-1 py-2.5 text-xs font-medium bg-white/8 hover:bg-white/14 text-stone-200 rounded-lg transition-colors cursor-pointer"
              >
                Title Screen
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="flex-1 py-2.5 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-stone-950 rounded-lg transition-colors cursor-pointer"
              >
                Play Again
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {showPause && screen === 'playing' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-xs bg-[#181B20] border border-white/12 rounded-xl p-5 space-y-3 shadow-2xl">
            <h2 className="font-display text-lg font-semibold text-stone-100">
              Match Paused
            </h2>
            <button
              type="button"
              onClick={() => setShowPause(false)}
              className="w-full py-2.5 text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-stone-950 rounded-lg transition-colors cursor-pointer"
            >
              Resume Match
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="w-full py-2.5 text-xs font-medium bg-white/8 hover:bg-white/14 text-stone-200 rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restart Match
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.stopCelebration();
                setShowPause(false);
                if (mode === 'lan_room') handleLeaveRoom();
                else setScreen('title');
              }}
              className="w-full py-2.5 text-xs font-medium bg-white/8 hover:bg-white/14 text-stone-300 rounded-lg transition-colors cursor-pointer"
            >
              Exit to Title
            </button>
          </div>
        </div>
      )}

      {/* MULTIPLAYER WI-FI / NEARBY ROOM LOBBY MODAL */}
      {showLobby && (
        <LobbyModal
          roomState={lanState}
          yourColor={lanColor}
          isHost={lanIsHost}
          errorMsg={lanError}
          isNativeNearby={isNativeNearby}
          nearbyRooms={nearbyRooms}
          isDiscovering={isDiscovering}
          isConnecting={isConnecting}
          onStartDiscovery={handleStartDiscovery}
          onStopDiscovery={handleStopDiscovery}
          onCreateRoom={handleCreateRoom}
          onJoinNearbyRoom={handleJoinNearbyRoom}
          onJoinRoom={handleJoinRoom}
          onToggleBot={handleToggleBot}
          onStartMatch={handleStartLanMatch}
          onLeaveRoom={handleLeaveRoom}
          onClose={() => {
            setShowLobby(false);
            if (!lanState) {
              handleStopDiscovery();
            }
          }}
        />
      )}
    </div>
  );
}
