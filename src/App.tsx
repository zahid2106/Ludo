import {
  ChevronDown,
  ChevronUp,
  Code2,
  Compass,
  Dices,
  Pause,
  RotateCcw,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LobbyModal } from './components/LobbyModal.tsx';
import { UnityExportModal } from './components/UnityExportModal.tsx';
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

function normalizeServerHost(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^wss?:\/\//i, '')
    .replace(/\/+$/, '');
}

export default function App() {
  const [screen, setScreen] = useState<ScreenState>('title');
  const [mode, setMode] = useState<PlayMode>('solo');
  const [playerCount, setPlayerCount] = useState<2 | 3 | 4>(4);

  const [localState, setLocalState] = useState<LudoGameState>(() =>
    createInitialGameState('LOCAL', getActiveColorsForCount(4), 'waiting_roll')
  );

  // LAN WebSocket Room State
  const wsRef = useRef<WebSocket | null>(null);
  const [lanState, setLanState] = useState<LudoGameState | null>(null);
  const [lanColor, setLanColor] = useState<PlayerColor | null>(null);
  const [lanIsHost, setLanIsHost] = useState(false);
  const [lanError, setLanError] = useState<string | null>(null);
  const [serverHost, setServerHost] = useState(() => localStorage.getItem('ludo_server_host') || '');

  // UI overlays & preferences
  const [showLobby, setShowLobby] = useState(false);
  const [showUnityModal, setShowUnityModal] = useState(false);
  const [showPause, setShowPause] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cameraResetNonce, setCameraResetNonce] = useState(0);

  const playerToken = useMemo(() => getOrCreatePlayerToken(), []);

  const activeState = mode === 'lan_room' && lanState ? lanState : localState;
  const turnColor = getCurrentTurnColor(activeState);

  // Determine which colour the camera should face:
  // - Solo: always face Red (player's own colour)
  // - Pass & Play: smoothly rotate to face current turn's colour
  // - LAN Room: face the phone's own assigned colour
  const cameraTargetColor: PlayerColor =
    mode === 'lan_room' && lanColor
      ? lanColor
      : mode === 'pass_and_play'
      ? turnColor
      : activeState.activeColors[0] ?? 'red';

  const canLocalInteract = useMemo(() => {
    if (screen !== 'playing' || showPause || showLobby || showUnityModal) {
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
    showUnityModal,
    activeState.phase,
    activeState.seats,
    mode,
    lanColor,
    turnColor,
  ]);

  const handleChangeServerHost = useCallback((nextHost: string) => {
    setServerHost(nextHost);
    localStorage.setItem('ludo_server_host', nextHost);
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setLanError(null);
  }, []);

  // Connect WebSocket helper for LAN Rooms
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
      const customHost = normalizeServerHost(serverHost);
      const targetHost = customHost || window.location.host;
      const proto = customHost
        ? 'ws:'
        : window.location.protocol === 'https:'
        ? 'wss:'
        : 'ws:';
      const ws = new WebSocket(`${proto}//${targetHost}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setLanError(null);
        resolve(ws);
      };
      ws.onerror = () => {
        setLanError(
          customHost
            ? `Could not connect to Wi-Fi room server at ${customHost}`
            : 'Could not connect to Wi-Fi room server (enter Host IP:Port if playing from APK)'
        );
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
  }, [serverHost]);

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

  // Roll Dice Handler (Local or LAN Host-Synced)
  const handleRollDice = useCallback(() => {
    if (!canLocalInteract || activeState.phase !== 'waiting_roll') return;
    if (mode === 'lan_room') {
      wsRef.current?.send(JSON.stringify({ type: 'game:roll' }));
    } else {
      setLocalState((prev) => {
        if (prev.phase !== 'waiting_roll') return prev;
        return applyDiceRoll(prev).nextState;
      });
    }
  }, [canLocalInteract, activeState.phase, mode]);

  // Select Pawn Handler (Local or LAN Host-Synced)
  const handleSelectPawn = useCallback(
    (pawnId: number) => {
      if (!canLocalInteract || activeState.phase !== 'selecting_move') return;
      if (!activeState.legalPawnIds.includes(pawnId)) return;

      if (mode === 'lan_room') {
        wsRef.current?.send(JSON.stringify({ type: 'game:move', pawnId }));
      } else {
        setLocalState((prev) => {
          if (prev.phase !== 'selecting_move') return prev;
          const c = getCurrentTurnColor(prev);
          const res = applyPawnMove(prev, c, pawnId);
          return res ? res.nextState : prev;
        });
      }
    },
    [canLocalInteract, activeState.phase, activeState.legalPawnIds, mode]
  );

  // Auto-move if only 1 legal pawn exists in Solo mode after brief pause (QoL optional: let user tap or press 1/Enter)
  // Actually let's allow Space/Enter to roll OR move the first legal pawn for smooth keyboard play!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showLobby || showUnityModal) {
        if (e.key === 'Escape') {
          setShowLobby(false);
          setShowUnityModal(false);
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
    showUnityModal,
    canLocalInteract,
    activeState.phase,
    activeState.legalPawnIds,
    startLocalGame,
    handleRollDice,
    handleSelectPawn,
  ]);

  // LAN Room Actions
  const handleCreateRoom = async (
    playerName: string,
    count: 2 | 3 | 4,
    fillWithBots: boolean
  ) => {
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
    wsRef.current?.send(JSON.stringify({ type: 'room:toggle_bot', color }));
  };

  const handleStartLanMatch = () => {
    wsRef.current?.send(JSON.stringify({ type: 'room:start' }));
  };

  const handleLeaveRoom = () => {
    wsRef.current?.close();
    wsRef.current = null;
    setLanState(null);
    setLanColor(null);
    setLanIsHost(false);
    setMode('solo');
    setScreen('title');
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleRestart = () => {
    if (mode === 'lan_room') {
      if (lanIsHost) {
        wsRef.current?.send(JSON.stringify({ type: 'game:restart' }));
      }
      setShowPause(false);
    } else {
      startLocalGame(mode === 'pass_and_play' ? 'pass_and_play' : 'solo', playerCount);
    }
  };

  const activeVis = PLAYER_VISUALS[turnColor];

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#121417]">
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
        <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 md:p-10 bg-gradient-to-r from-[#121417]/88 via-[#121417]/40 to-transparent">
          {/* Top Bar minimal utility */}
          <div className="flex items-center justify-between pointer-events-auto">
            <div className="text-xs text-stone-400 tracking-wide">
              3D Tabletop · Standard Ludo & Safe Squares
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                className="p-2.5 rounded-lg bg-[#181B20]/90 border border-white/10 text-stone-300 hover:text-stone-100 transition-colors cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setShowUnityModal(true)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg bg-[#181B20]/90 border border-white/12 text-stone-200 hover:border-amber-400/60 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Code2 className="w-4 h-4 text-amber-400" />
                Unity C# (NGO) Source
              </button>
            </div>
          </div>

          {/* Left Hero Lockup leaving 60%+ live 3D board visible */}
          <div className="max-w-md space-y-6 pointer-events-auto my-auto">
            {/* Bespoke Inline SVG Crown & Dice Lockup */}
            <div className="space-y-3">
              <div className="flex items-center gap-3.5">
                <svg
                  width="44"
                  height="44"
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
                    fill="#1C2026"
                    stroke="#D4AF5A"
                    strokeWidth="2"
                  />
                  <path
                    d="M12 28L14 17L22 22L30 17L32 28H12Z"
                    fill="#D4AF5A"
                  />
                  <circle cx="14" cy="14" r="2.2" fill="#D9383A" />
                  <circle cx="22" cy="12" r="2.2" fill="#E5A91A" />
                  <circle cx="30" cy="14" r="2.2" fill="#239B56" />
                </svg>
                <h1 className="font-display text-4xl md:text-5xl font-bold tracking-tight text-[#F4F1EA]">
                  Royal Ludo 3D
                </h1>
              </div>
              <p className="text-sm text-stone-300 leading-relaxed">
                Tactile walnut board, square-by-square hopping pawns, physical
                3D dice, colour-locked cameras, and host-synced Wi-Fi rooms.
              </p>
            </div>

            {/* Mode & Player Count Selectors */}
            <div className="space-y-3 bg-[#181B20]/92 border border-white/10 rounded-xl p-4">
              <div className="flex items-center gap-1 p-1 bg-[#111317] rounded-lg border border-white/8">
                <button
                  type="button"
                  onClick={() => setMode('solo')}
                  className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'solo'
                      ? 'bg-white/12 text-stone-100'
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
                      ? 'bg-white/12 text-stone-100'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  Pass & Play
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-stone-400">Players</span>
                <div className="flex items-center gap-1.5">
                  {([2, 3, 4] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setPlayerCount(cnt)}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer tabular-nums ${
                        playerCount === cnt
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-[#111317] border-white/10 text-stone-300 hover:border-white/25'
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
                className="w-full py-2.5 text-xs font-medium bg-[#111317] hover:bg-white/8 text-stone-200 border border-white/12 rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Wifi className="w-3.5 h-3.5 text-amber-400" />
                Host or Join Wi-Fi / Hotspot Room
              </button>
            </div>
          </div>

          {/* Single Flat Control-Hint Line */}
          <div className="text-xs text-stone-400 pointer-events-none">
            Click Dice or Space to Roll · Click Highlighted Pawn to Hop · Drag to Orbit · H Hide Dock
          </div>
        </div>
      )}

      {/* PLAYING HUD OVERLAY */}
      {screen === 'playing' && (
        <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-5">
          {/* Top Row: Compact Turn Readout + Minimal Utility Icons */}
          <div className="flex items-start justify-between gap-4">
            {/* Top-Left Compact Turn & Score Cluster */}
            <div className="pointer-events-auto bg-[#181B20]/92 border border-white/10 rounded-xl px-4 py-2.5 flex flex-col gap-2 max-w-[340px]">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: activeVis.hex }}
                />
                <span className="font-display text-sm font-semibold text-stone-100 truncate">
                  {activeState.seats[turnColor]?.name || activeVis.label}
                </span>
                <span className="text-stone-500">·</span>
                <span className="text-xs text-stone-300 truncate">
                  {activeState.statusBanner}
                </span>
              </div>

              <div className="flex items-center gap-3 text-xs text-stone-400 border-t border-white/8 pt-1.5">
                {activeState.activeColors.map((c) => {
                  const seat = activeState.seats[c];
                  const homeCount = seat.pawns.filter((p) => p.progress === 56).length;
                  const isTurn = c === turnColor;
                  return (
                    <div
                      key={c}
                      className={`flex items-center gap-1.5 tabular-nums ${
                        isTurn ? 'text-stone-100 font-semibold' : 'text-stone-400'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full inline-block"
                        style={{ backgroundColor: PLAYER_VISUALS[c].hex }}
                      />
                      <span>{homeCount}/4</span>
                    </div>
                  );
                })}
                {mode === 'lan_room' && (
                  <>
                    <span className="text-stone-600">·</span>
                    <span className="font-mono-num text-amber-300">
                      {activeState.roomCode}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Top-Right Minimal Affordance Icons */}
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                className="p-2.5 rounded-lg bg-[#181B20]/92 border border-white/10 text-stone-300 hover:text-stone-100 transition-colors cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setShowUnityModal(true)}
                aria-label="View Unity C# Source"
                title="Unity C# (NGO) Source"
                className="p-2.5 rounded-lg bg-[#181B20]/92 border border-white/10 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
              >
                <Code2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowPause(true)}
                aria-label="Pause or Menu"
                className="p-2.5 rounded-lg bg-[#181B20]/92 border border-white/10 text-stone-300 hover:text-stone-100 transition-colors cursor-pointer"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Collapsible Bottom Control Dock */}
          <div className="flex flex-col items-center">
            <div
              className={`pointer-events-auto flex flex-col items-center transition-transform duration-200 ease-out ${
                dockCollapsed ? 'translate-y-[calc(100%+12px)]' : 'translate-y-0'
              }`}
            >
              {/* Collapse / Expand Tab */}
              <button
                type="button"
                onClick={() => setDockCollapsed((c) => !c)}
                className={`px-3 py-1 text-[11px] font-medium text-stone-300 hover:text-stone-100 bg-[#181B20]/92 border border-b-0 border-white/10 rounded-t-lg flex items-center gap-1 cursor-pointer transition-transform ${
                  dockCollapsed ? '-translate-y-10 border-b rounded-b-lg' : ''
                }`}
              >
                {dockCollapsed ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    Show Controls
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    Hide Controls
                  </>
                )}
              </button>

              {/* Main Compact Bottom Dock */}
              <div className="bg-[#181B20]/94 border border-white/12 rounded-xl px-4 py-2.5 flex items-center gap-3 shadow-xl">
                {/* Roll Dice Primary Button */}
                <button
                  type="button"
                  onClick={handleRollDice}
                  disabled={!canLocalInteract || activeState.phase !== 'waiting_roll'}
                  className="px-4 py-2 text-sm font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-default text-stone-950"
                  style={{
                    backgroundColor:
                      canLocalInteract && activeState.phase === 'waiting_roll'
                        ? '#F59E0B'
                        : '#3B3F46',
                    color:
                      canLocalInteract && activeState.phase === 'waiting_roll'
                        ? '#111317'
                        : '#D6D3CD',
                  }}
                >
                  <Dices className="w-4 h-4" />
                  {activeState.phase === 'selecting_move' && activeState.currentDice
                    ? `Rolled ${activeState.currentDice}`
                    : activeState.phase === 'waiting_roll' && canLocalInteract
                    ? 'Roll Dice'
                    : activeState.currentDice
                    ? `Dice ${activeState.currentDice}`
                    : 'Waiting'}
                </button>

                {/* My Colour Camera Reset */}
                <button
                  type="button"
                  onClick={() => setCameraResetNonce((n) => n + 1)}
                  className="px-3 py-2 text-xs font-medium bg-white/8 hover:bg-white/14 text-stone-200 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5 text-amber-400" />
                  Face {PLAYER_VISUALS[cameraTargetColor].label}
                </button>

                {/* LAN / Mode Quick Info */}
                {mode === 'lan_room' ? (
                  <button
                    type="button"
                    onClick={() => setShowLobby(true)}
                    className="px-3 py-2 text-xs font-medium bg-white/8 hover:bg-white/14 text-stone-200 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5 text-amber-400" />
                    Room {activeState.roomCode}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowLobby(true)}
                    className="px-3 py-2 text-xs font-medium bg-white/8 hover:bg-white/14 text-stone-200 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Wifi className="w-3.5 h-3.5 text-amber-400" />
                    Wi-Fi Room
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY MODAL */}
      {screen === 'playing' && activeState.phase === 'finished' && (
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

      {/* MULTIPLAYER WI-FI ROOM LOBBY MODAL */}
      {showLobby && (
        <LobbyModal
          roomState={lanState}
          yourColor={lanColor}
          isHost={lanIsHost}
          errorMsg={lanError}
          serverHost={serverHost}
          onChangeServerHost={handleChangeServerHost}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onToggleBot={handleToggleBot}
          onStartMatch={handleStartLanMatch}
          onLeaveRoom={handleLeaveRoom}
          onClose={() => setShowLobby(false)}
        />
      )}

      {/* UNITY C# (NETCODE FOR GAMEOBJECTS) EXPORT MODAL */}
      {showUnityModal && (
        <UnityExportModal onClose={() => setShowUnityModal(false)} />
      )}
    </div>
  );
}
