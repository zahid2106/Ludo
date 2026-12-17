import {
  ChevronDown,
  ChevronUp,
  Compass,
  Megaphone,
  Menu,
  Mic,
  MicOff,
  Pause,
  PhoneCall,
  RotateCcw,
  Shield,
  SmilePlus,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import royalLudoLogo from './assets/images/royal_ludo_4v4_logo_1797440251832.jpg';
import { LobbyModal } from './components/LobbyModal.tsx';
import {
  PLAYER_VISUALS,
  REACTION_EMOJIS,
  applyDiceRoll,
  applyPawnMove,
  chooseBestBotPawn,
  createInitialGameState,
  getActiveColorsForCount,
  getActivePawnColor,
  getCurrentTurnColor,
  getTeamNumber,
} from './game/ludoEngine.ts';
import type { LudoGameState, PlayerColor } from './game/types.ts';
import {
  NearbyMultiplayerManager,
  isAndroidNearbyAvailable,
  type DiscoveredNearbyRoom,
} from './network/nearbyBridge.ts';
import { WebVoiceChat } from './network/webVoiceChat.ts';
import { LudoViewport } from './three/LudoViewport.tsx';
import { soundEngine } from './three/soundEngine.ts';

type PlayMode = 'solo' | 'pass_and_play' | 'lan_room';
type ScreenState = 'title' | 'playing';

interface ActiveReaction {
  id: number;
  color: PlayerColor;
  senderName: string;
  emoji: string;
}

const INTRO_IMAGE_SRC = '/assets/aistudio/file_00000000b9c08211b2d3be84ccd8ffd6_eb64b198.png';

interface MenuOrigin {
  dx: number;
  dy: number;
}

function getMenuOriginOffset(el: HTMLElement | null | undefined): MenuOrigin {
  if (!el || typeof window === 'undefined') {
    return { dx: 0, dy: 24 };
  }
  const rect = el.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  return {
    dx: Math.round(cx - window.innerWidth / 2),
    dy: Math.round(cy - window.innerHeight / 2),
  };
}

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
        rx="24"
        fill="#F4F2EC"
        stroke="#DAD5CA"
        strokeWidth="3.5"
      />
      {pips.map(([cx, cy], idx) => (
        <circle
          key={idx}
          cx={cx}
          cy={cy}
          r={face === 1 ? 12.5 : 9.8}
          fill="#DF0B16"
          stroke="#96050D"
          strokeWidth="1.2"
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

  // 3-second intro landing page (soft in + soft out)
  const [showIntro, setShowIntro] = useState(true);
  const [introLeaving, setIntroLeaving] = useState(false);

  // UI overlays, motion origins & preferences
  const [passPlayTeamMode, setPassPlayTeamMode] = useState(false);
  const [voiceMicOn, setVoiceMicOn] = useState(false);
  const [voiceSpeakerOn, setVoiceSpeakerOn] = useState(true); // Call-style Loudspeaker ON by default
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const webVoiceRef = useRef<WebVoiceChat | null>(null);
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const [reactionClosing, setReactionClosing] = useState(false);
  const [reactionTrayOrigin, setReactionTrayOrigin] = useState<{
    dx: number;
    originX: number;
  }>({ dx: 48, originX: 82 });
  const [activeReactions, setActiveReactions] = useState<ActiveReaction[]>([]);
  const reactionIdRef = useRef(1);
  const lastReactionSentRef = useRef(0);
  const [showLobby, setShowLobby] = useState(false);
  const [lobbyClosing, setLobbyClosing] = useState(false);
  const [lobbyOrigin, setLobbyOrigin] = useState<MenuOrigin>({ dx: 0, dy: 24 });
  const [showPause, setShowPause] = useState(false);
  const [pauseClosing, setPauseClosing] = useState(false);
  const [pauseOrigin, setPauseOrigin] = useState<MenuOrigin>({ dx: -140, dy: -260 });
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cameraResetNonce, setCameraResetNonce] = useState(0);
  const [homeToast, setHomeToast] = useState<{ color: PlayerColor; name: string } | null>(null);
  const [showVictoryModal, setShowVictoryModal] = useState(false);
  const [victoryOrigin, setVictoryOrigin] = useState<MenuOrigin>({ dx: 0, dy: 0 });
  const lastCelebratedMoveRef = useRef<number>(0);
  const closeTimersRef = useRef<{
    introOut?: number;
    introDone?: number;
    lobby?: number;
    pause?: number;
    reaction?: number;
  }>({});

  const dismissIntroSoftly = useCallback(() => {
    if (!showIntro || introLeaving) return;
    window.clearTimeout(closeTimersRef.current.introOut);
    window.clearTimeout(closeTimersRef.current.introDone);
    setIntroLeaving(true);
    closeTimersRef.current.introDone = window.setTimeout(() => {
      setShowIntro(false);
    }, 300);
  }, [showIntro, introLeaving]);

  useEffect(() => {
    const timers = closeTimersRef.current;
    timers.introOut = window.setTimeout(() => {
      setIntroLeaving(true);
    }, 2700);
    timers.introDone = window.setTimeout(() => {
      setShowIntro(false);
    }, 3000);
    return () => {
      window.clearTimeout(timers.introOut);
      window.clearTimeout(timers.introDone);
      window.clearTimeout(timers.lobby);
      window.clearTimeout(timers.pause);
      window.clearTimeout(timers.reaction);
    };
  }, []);

  const openLobbyFrom = useCallback((el?: HTMLElement | null) => {
    window.clearTimeout(closeTimersRef.current.lobby);
    setLobbyClosing(false);
    if (el) setLobbyOrigin(getMenuOriginOffset(el));
    setLanError(null);
    setShowLobby(true);
  }, []);

  const closeLobbySmooth = useCallback((afterClose?: () => void) => {
    window.clearTimeout(closeTimersRef.current.lobby);
    setLobbyClosing(true);
    closeTimersRef.current.lobby = window.setTimeout(() => {
      setShowLobby(false);
      setLobbyClosing(false);
      afterClose?.();
    }, 190);
  }, []);

  const openPauseFrom = useCallback((el?: HTMLElement | null) => {
    window.clearTimeout(closeTimersRef.current.pause);
    setPauseClosing(false);
    if (el) setPauseOrigin(getMenuOriginOffset(el));
    setShowPause(true);
  }, []);

  const closePauseSmooth = useCallback((afterClose?: () => void) => {
    window.clearTimeout(closeTimersRef.current.pause);
    setPauseClosing(true);
    closeTimersRef.current.pause = window.setTimeout(() => {
      setShowPause(false);
      setPauseClosing(false);
      afterClose?.();
    }, 190);
  }, []);

  const closeReactionPickerSmooth = useCallback(() => {
    if (!showReactionPicker) return;
    window.clearTimeout(closeTimersRef.current.reaction);
    setReactionClosing(true);
    closeTimersRef.current.reaction = window.setTimeout(() => {
      setShowReactionPicker(false);
      setReactionClosing(false);
    }, 170);
  }, [showReactionPicker]);

  const toggleReactionPickerFrom = useCallback(
    (el?: HTMLElement | null) => {
      if (showReactionPicker && !reactionClosing) {
        closeReactionPickerSmooth();
        return;
      }
      window.clearTimeout(closeTimersRef.current.reaction);
      setReactionClosing(false);
      if (el && typeof window !== 'undefined') {
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const dx = Math.round(cx - window.innerWidth / 2);
        const pct = Math.max(12, Math.min(88, Math.round((cx / window.innerWidth) * 100)));
        setReactionTrayOrigin({ dx, originX: pct });
      }
      setShowReactionPicker(true);
    },
    [showReactionPicker, reactionClosing, closeReactionPickerSmooth]
  );

  const playerToken = useMemo(() => getOrCreatePlayerToken(), []);

  const activeState = mode === 'lan_room' && lanState ? lanState : localState;
  const turnColor = getCurrentTurnColor(activeState);
  const pawnColor = getActivePawnColor(activeState);
  const isPartnerSharing = Boolean(activeState.teamMode && pawnColor !== turnColor);

  const pushIncomingReaction = useCallback(
    (reaction: { color: PlayerColor; senderName: string; emoji: string }) => {
      soundEngine.playEmojiPop();
      const id = reactionIdRef.current++;
      setActiveReactions((prev) => [...prev.slice(-3), { id, ...reaction }]);
      window.setTimeout(() => {
        setActiveReactions((prev) => prev.filter((r) => r.id !== id));
      }, 2600);
    },
    []
  );

  // Trigger single-pawn home toast & auto-dismiss strictly after 3 seconds
  useEffect(() => {
    const mv = activeState.lastMove;
    if (mv && mv.id !== lastCelebratedMoveRef.current) {
      lastCelebratedMoveRef.current = mv.id;
      if (mv.toProgress === 56 && !mv.allFourHome && activeState.phase !== 'finished') {
        const seatName = activeState.seats[mv.color]?.name ?? PLAYER_VISUALS[mv.color].label;
        setHomeToast({ color: mv.color, name: seatName });
      }
    }
  }, [activeState.lastMove, activeState.phase, activeState.seats]);

  useEffect(() => {
    if (!homeToast) return;
    const t = window.setTimeout(() => {
      setHomeToast(null);
    }, 3000);
    return () => window.clearTimeout(t);
  }, [homeToast]);

  useEffect(() => {
    if (screen === 'playing' && activeState.phase === 'finished') {
      setShowVictoryModal(false);
      const timer = window.setTimeout(() => {
        setVictoryOrigin({ dx: 0, dy: 0 });
        setShowVictoryModal(true);
      }, 4200);
      return () => window.clearTimeout(timer);
    }
    setShowVictoryModal(false);
  }, [screen, activeState.phase]);

  useEffect(() => {
    if (!voiceError) return;
    const t = window.setTimeout(() => {
      setVoiceError(null);
    }, 4000);
    return () => window.clearTimeout(t);
  }, [voiceError]);

  // Determine which colour the camera should face:
  // - Solo: always face Red (player's own colour)
  // - Pass & Play: smoothly rotate to face current turn's roller (or partner's pawns if sharing)
  // - Multiplayer Room: face the phone's own assigned colour
  const cameraTargetColor: PlayerColor =
    mode === 'lan_room' && lanColor
      ? lanColor
      : mode === 'pass_and_play'
      ? activeState.phase === 'selecting_move'
        ? pawnColor
        : turnColor
      : activeState.activeColors[0] ?? 'red';

  const canLocalInteract = useMemo(() => {
    if (screen !== 'playing' || showPause || showLobby) {
      return false;
    }
    if (activeState.phase !== 'waiting_roll' && activeState.phase !== 'selecting_move') {
      return false;
    }
    if (mode === 'lan_room') {
      if (lanColor === null) return false;
      return activeState.phase === 'selecting_move'
        ? pawnColor === lanColor
        : turnColor === lanColor;
    }
    const interactingColor =
      activeState.phase === 'selecting_move' ? pawnColor : turnColor;
    const seat = activeState.seats[interactingColor];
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
    pawnColor,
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
      onReaction: (reaction) => {
        pushIncomingReaction(reaction);
      },
    });
    nearbyRef.current = manager;
    return () => {
      void manager.dispose();
      nearbyRef.current = null;
    };
  }, [isNativeNearby, pushIncomingReaction]);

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
            data?: string;
            color?: PlayerColor;
            senderName?: string;
            emoji?: string;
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
          } else if (msg.type === 'voice:audio' && msg.data) {
            webVoiceRef.current?.playIncomingBase64(msg.data);
          } else if (msg.type === 'game:reaction' && msg.color && msg.emoji) {
            pushIncomingReaction({
              color: msg.color,
              senderName: msg.senderName || PLAYER_VISUALS[msg.color].label,
              emoji: msg.emoji,
            });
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
  }, [pushIncomingReaction]);

  useEffect(() => {
    return () => {
      webVoiceRef.current?.dispose();
      webVoiceRef.current = null;
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);

  // Ensure WebVoiceChat instance exists when playing in a browser WebSocket room
  useEffect(() => {
    if (isNativeNearby) return;
    if (lanState && !webVoiceRef.current) {
      webVoiceRef.current = new WebVoiceChat((base64Pcm) => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'voice:audio', data: base64Pcm }));
        }
      });
      webVoiceRef.current.setSpeakerEnabled(voiceSpeakerOn);
    }
  }, [isNativeNearby, lanState, voiceSpeakerOn]);

  // Local Solo / Pass-and-Play start
  const startLocalGame = useCallback(
    (chosenMode: 'solo' | 'pass_and_play', count: 2 | 3 | 4) => {
      soundEngine.unlock();
      soundEngine.stopCelebration();
      const colors = getActiveColorsForCount(count);
      const enableTeam =
        chosenMode === 'pass_and_play' && count === 4 && passPlayTeamMode;
      const fresh = createInitialGameState('LOCAL', colors, 'waiting_roll', enableTeam);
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
    [passPlayTeamMode]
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
      }, 850);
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
      }, 1150);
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
          const c = getActivePawnColor(prev);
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
      if (showIntro) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
          e.preventDefault();
          dismissIntroSoftly();
        }
        return;
      }

      if (showLobby) {
        if (e.key === 'Escape') {
          closeLobbySmooth(() => {
            if (!lanState) {
              handleStopDiscovery();
            }
          });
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
        if (showPause) {
          closePauseSmooth();
        } else {
          openPauseFrom();
        }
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
    showIntro,
    dismissIntroSoftly,
    screen,
    mode,
    playerCount,
    showLobby,
    lanState,
    showPause,
    openPauseFrom,
    closePauseSmooth,
    closeLobbySmooth,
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

  const handleToggleTeamMode = () => {
    if (isNativeNearby) {
      nearbyRef.current?.toggleTeamMode();
    } else {
      wsRef.current?.send(JSON.stringify({ type: 'room:toggle_team' }));
    }
  };

  const handleToggleVoiceMic = async () => {
    const next = !voiceMicOn;
    setVoiceError(null);
    if (isNativeNearby) {
      if (!nearbyRef.current) return;
      const res = await nearbyRef.current.setVoiceMicEnabled(next);
      setVoiceMicOn(res.micEnabled);
      if (next && !res.granted) {
        const msg = res.message || 'Microphone permission is required for voice chat.';
        setLanError(msg);
        setVoiceError(msg);
      }
      return;
    }

    if (!webVoiceRef.current) {
      webVoiceRef.current = new WebVoiceChat((base64Pcm) => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'voice:audio', data: base64Pcm }));
        }
      });
      webVoiceRef.current.setSpeakerEnabled(voiceSpeakerOn);
    }
    const res = await webVoiceRef.current.setMicEnabled(next);
    if (res.ok) {
      setVoiceMicOn(next);
    } else {
      setVoiceMicOn(false);
      const msg = res.message || 'Microphone permission denied.';
      setLanError(msg);
      setVoiceError(msg);
    }
  };

  const handleToggleVoiceSpeaker = () => {
    const next = !voiceSpeakerOn;
    setVoiceSpeakerOn(next);
    if (isNativeNearby) {
      void nearbyRef.current?.setVoiceSpeakerEnabled(next);
    } else {
      webVoiceRef.current?.setSpeakerEnabled(next);
    }
  };

  const handleSendReaction = useCallback(
    (emoji: string) => {
      const now = Date.now();
      if (now - lastReactionSentRef.current < 450) return;
      lastReactionSentRef.current = now;

      soundEngine.unlock();
      closeReactionPickerSmooth();

      if (mode === 'lan_room') {
        if (isNativeNearby) {
          nearbyRef.current?.sendReaction(emoji);
        } else {
          wsRef.current?.send(JSON.stringify({ type: 'game:reaction', emoji }));
        }
      } else {
        const senderColor =
          mode === 'pass_and_play'
            ? turnColor
            : activeState.activeColors[0] ?? 'red';
        const senderName =
          activeState.seats[senderColor]?.name ?? PLAYER_VISUALS[senderColor].label;
        pushIncomingReaction({ color: senderColor, senderName, emoji });
      }
    },
    [mode, isNativeNearby, turnColor, activeState.activeColors, activeState.seats, pushIncomingReaction]
  );

  const handleStartLanMatch = () => {
    if (isNativeNearby) {
      nearbyRef.current?.startMatch();
    } else {
      wsRef.current?.send(JSON.stringify({ type: 'room:start' }));
    }
  };

  const handleLeaveRoom = () => {
    soundEngine.stopCelebration();
    webVoiceRef.current?.dispose();
    webVoiceRef.current = null;
    setVoiceMicOn(false);
    setVoiceSpeakerOn(true);
    setVoiceError(null);
    setShowReactionPicker(false);
    setActiveReactions([]);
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
  const activePawnVis = PLAYER_VISUALS[pawnColor];
  const bottomColor = cameraTargetColor;
  const bottomVis = PLAYER_VISUALS[bottomColor];
  const humanOpponentColors = activeState.activeColors.filter(
    (c) => c !== bottomColor && activeState.seats[c].control !== 'bot'
  );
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
                className="ui-press p-2.5 rounded-full bg-[#1C122D]/90 border border-white/15 text-stone-200 hover:text-white cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Left/Bottom Hero Lockup leaving live 3D board clearly visible */}
          <div className="ui-soft-rise w-full max-w-md space-y-4 pointer-events-auto mt-auto md:my-auto">
            {/* Royal Ludo 3D Custom Logo & Title Lockup */}
            <div className="space-y-2">
              <div className="flex items-center gap-3.5">
                <img
                  src={royalLudoLogo}
                  alt="Royal Ludo 3D Logo"
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 md:w-16 md:h-16 rounded-2xl border-2 border-amber-400/75 shadow-2xl object-cover shrink-0"
                />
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
                  className={`ui-press flex-1 py-2 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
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
                  className={`ui-press flex-1 py-2 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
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
                  {([2, 3, 4] as const).map((cnt, idx) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setPlayerCount(cnt)}
                      style={{ animationDelay: `${idx * 30}ms` }}
                      className={`ui-press ui-stagger-item px-3.5 py-1.5 text-xs font-medium rounded-md border cursor-pointer tabular-nums ${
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

              {mode === 'pass_and_play' && playerCount === 4 && (
                <button
                  type="button"
                  onClick={() => setPassPlayTeamMode((v) => !v)}
                  className={`ui-press ui-soft-rise w-full px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 cursor-pointer ${
                    passPlayTeamMode
                      ? 'bg-amber-500/18 border-amber-400/75 text-amber-200'
                      : 'bg-[#130C20] border-white/12 text-stone-300 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Shield className="w-4 h-4 text-amber-400 shrink-0" />
                    <div className="min-w-0 leading-tight">
                      <div className="text-xs font-semibold">
                        2v2 Team Mode (Red+Yellow vs Green+Blue)
                      </div>
                      <div className="text-[10px] text-stone-400">
                        4 friends only · finished friend shares dice numbers
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                      passPlayTeamMode
                        ? 'bg-amber-500 text-stone-950'
                        : 'bg-white/10 text-stone-300'
                    }`}
                  >
                    {passPlayTeamMode ? 'ON' : 'OFF'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  startLocalGame(
                    mode === 'pass_and_play' ? 'pass_and_play' : 'solo',
                    playerCount
                  )
                }
                className="ui-press w-full py-3 text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-stone-950 rounded-lg cursor-pointer"
              >
                Start Match
              </button>

              <button
                type="button"
                onClick={(e) => openLobbyFrom(e.currentTarget)}
                className="ui-press w-full py-2.5 text-xs font-medium bg-[#130C20] hover:bg-white/10 text-stone-200 border border-white/12 rounded-lg flex items-center justify-center gap-2 cursor-pointer"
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
        <div className="ui-soft-rise absolute inset-0 z-10 pointer-events-none flex flex-col justify-between px-3 md:px-5 hud-safe-top hud-safe-bottom">
          {/* TOP ZONE: Circular Menu Controls + Match Status + Opponent Cards Above Board */}
          <div className="space-y-2.5">
            {/* Row 1: Top Controls (Status banner pill removed) */}
            <div className="flex items-center justify-between gap-2">
              <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => openPauseFrom(e.currentTarget)}
                  aria-label="Pause or Menu"
                  className="ui-press w-9 h-9 rounded-full bg-[#1C122D]/90 border border-white/20 text-stone-100 hover:border-amber-400/70 flex items-center justify-center cursor-pointer shadow"
                >
                  <Menu className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                  className="ui-press w-9 h-9 rounded-full bg-[#1C122D]/90 border border-white/20 text-stone-200 hover:text-white flex items-center justify-center cursor-pointer shadow"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                {mode === 'lan_room' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleToggleVoiceMic()}
                      aria-label={voiceMicOn ? 'Turn Mic Off' : 'Turn Mic On'}
                      title={voiceMicOn ? 'Mic ON' : 'Mic OFF'}
                      className={`ui-press w-10 h-10 rounded-full border flex items-center justify-center cursor-pointer shadow ${
                        voiceMicOn
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                          : 'bg-[#1C122D]/90 border-white/20 text-stone-300 hover:text-white'
                      }`}
                    >
                      {voiceMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleVoiceSpeaker}
                      aria-label={
                        voiceSpeakerOn
                          ? 'Loudspeaker ON (Switch to Earpiece)'
                          : isNativeNearby
                          ? 'Earpiece Mode (Switch to Loudspeaker)'
                          : 'Loudspeaker OFF (Turn Loudspeaker On)'
                      }
                      title={
                        voiceSpeakerOn
                          ? 'Loudspeaker ON'
                          : isNativeNearby
                          ? 'Earpiece Mode'
                          : 'Loudspeaker OFF'
                      }
                      className={`ui-press w-10 h-10 rounded-full border flex items-center justify-center cursor-pointer shadow ${
                        voiceSpeakerOn
                          ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                          : 'bg-[#1C122D]/90 border-white/20 text-stone-400 hover:text-white'
                      }`}
                    >
                      {voiceSpeakerOn ? (
                        <Megaphone className="w-4 h-4" />
                      ) : isNativeNearby ? (
                        <PhoneCall className="w-4 h-4" />
                      ) : (
                        <VolumeX className="w-4 h-4" />
                      )}
                    </button>
                  </>
                )}
              </div>

              {mode === 'lan_room' && (
                <div className="pointer-events-auto px-2.5 py-1 rounded-full bg-[#1C122D]/90 border border-white/15 font-mono-num text-[11px] font-semibold text-amber-300 shadow">
                  {activeState.roomCode}
                </div>
              )}

              <button
                type="button"
                onClick={(e) => openPauseFrom(e.currentTarget)}
                aria-label="Pause"
                className="ui-press hidden sm:flex pointer-events-auto w-9 h-9 rounded-full bg-[#1C122D]/90 border border-white/20 text-stone-200 hover:text-white items-center justify-center cursor-pointer shadow"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>

            {/* Row 2: Human Opponent Seat Badges Above Board (Bot bars & token counts hidden) */}
            {humanOpponentColors.length > 0 && (
              <div className="flex items-center justify-center gap-2 flex-wrap">
                {humanOpponentColors.map((c, idx) => {
                  const seat = activeState.seats[c];
                  const vis = PLAYER_VISUALS[c];
                  const isTurn =
                    (c === turnColor ||
                      (activeState.phase === 'selecting_move' && c === pawnColor)) &&
                    activeState.phase !== 'finished';
                  const latestSeatReaction = [...activeReactions]
                    .reverse()
                    .find((r) => r.color === c);

                  return (
                    <div
                      key={c}
                      className="ui-stagger-item relative pointer-events-auto flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#1C122D]/92 border-2 transition-[border-color,box-shadow] duration-200 ease-out min-w-0 shadow-md"
                      style={{
                        animationDelay: `${idx * 35}ms`,
                        borderColor: isTurn ? vis.hex : 'rgba(255,255,255,0.14)',
                        boxShadow: isTurn ? `0 0 12px ${vis.hex}55` : undefined,
                      }}
                    >
                      <div
                        className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 text-white"
                        style={{ backgroundColor: vis.hex }}
                      >
                        <User className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0 leading-tight">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-[11px] font-semibold text-stone-100 truncate max-w-[78px]">
                            {seat.name}
                          </span>
                          {activeState.teamMode && (
                            <span className="text-[9px] font-bold px-1 rounded bg-white/10 text-amber-300 shrink-0">
                              T{getTeamNumber(c)}
                            </span>
                          )}
                        </div>
                      </div>
                      {isTurn && activeState.currentDice && (
                        <DiceFaceGraphic value={activeState.currentDice} size={22} />
                      )}
                      {latestSeatReaction && (
                        <span
                          key={latestSeatReaction.id}
                          className="absolute -bottom-6 left-1/2 -translate-x-1/2 text-xl pointer-events-none drop-shadow-lg animate-reaction-float"
                          aria-hidden="true"
                        >
                          {latestSeatReaction.emoji}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* BOTTOM ZONE: Floating Reactions + Emoji Tray + Large Interactive Dice Button + Quick Controls */}
          <div className="relative flex flex-col items-center gap-2">
            {/* Live Floating Emoji Reaction Bubbles */}
            {activeReactions.length > 0 && (
              <div className="pointer-events-none flex items-center justify-center gap-2 flex-wrap px-2">
                {activeReactions.map((r) => (
                  <div
                    key={r.id}
                    className="animate-reaction-float flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-[#1C122D]/92 border-2 shadow-2xl"
                    style={{ borderColor: PLAYER_VISUALS[r.color].hex }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: PLAYER_VISUALS[r.color].hex }}
                    />
                    <span className="text-xs font-semibold text-stone-100 max-w-[90px] truncate">
                      {r.senderName}
                    </span>
                    <span className="text-2xl leading-none">{r.emoji}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Quick-Tap Emoji Reaction Tray */}
            {showReactionPicker && (
              <div
                style={
                  {
                    '--tray-dx': `${reactionTrayOrigin.dx}px`,
                    '--tray-origin-x': `${reactionTrayOrigin.originX}%`,
                  } as CSSProperties
                }
                className={`${
                  reactionClosing ? 'ui-tray-close pointer-events-none' : 'ui-tray-open pointer-events-auto'
                } max-w-[calc(100vw-24px)] flex items-center justify-center gap-0.5 sm:gap-1 px-2 py-1.5 rounded-2xl bg-[#1C122D]/95 border border-white/15 shadow-2xl backdrop-blur-md`}
                role="toolbar"
                aria-label="Emoji reactions"
              >
                {REACTION_EMOJIS.map((emoji, idx) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleSendReaction(emoji)}
                    aria-label={`Send ${emoji} reaction`}
                    style={{ animationDelay: `${idx * 22}ms` }}
                    className="ui-press ui-stagger-item min-w-[38px] sm:min-w-[42px] min-h-[42px] rounded-xl text-xl flex items-center justify-center hover:bg-white/12 cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            {dockCollapsed && (
              <div className="ui-soft-rise pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => toggleReactionPickerFrom(e.currentTarget)}
                  aria-label="Toggle emoji reactions"
                  className={`ui-press min-h-[40px] px-3 py-1.5 text-xs font-medium border rounded-lg flex items-center gap-1.5 cursor-pointer shadow-lg ${
                    showReactionPicker
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-[#1C122D]/92 border-white/15 text-stone-200'
                  }`}
                >
                  <SmilePlus className="w-4 h-4 text-amber-400" />
                  React
                </button>
                <button
                  type="button"
                  onClick={() => setDockCollapsed(false)}
                  className="ui-press min-h-[40px] px-3.5 py-1.5 text-xs font-medium text-stone-200 bg-[#1C122D]/92 border border-white/15 rounded-lg flex items-center gap-1.5 cursor-pointer shadow-lg"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  Show Controls
                </button>
              </div>
            )}

            {!dockCollapsed && (
              <div className="ui-soft-rise pointer-events-auto w-full max-w-md bg-[#1C122D]/95 border border-white/15 rounded-2xl p-2.5 md:px-4 md:py-3 flex items-center justify-between gap-2.5 shadow-2xl">
                {/* Large Tall Tactile Dice Roll Button (Player card removed) */}
                <button
                  type="button"
                  onClick={handleRollDice}
                  disabled={!canRollNow}
                  className={`ui-press flex-1 min-w-0 min-h-[72px] sm:min-h-[78px] flex items-center justify-center gap-2.5 sm:gap-3.5 px-3 sm:px-5 py-3 rounded-2xl border-2 ${
                    canRollNow
                      ? 'bg-amber-500 hover:bg-amber-400 border-amber-200 text-stone-950 cursor-pointer shadow-[0_6px_22px_rgba(245,158,11,0.45)]'
                      : 'bg-[#130C20] border-white/15 text-stone-200 cursor-default'
                  }`}
                >
                  <DiceFaceGraphic
                    value={activeState.currentDice ?? activeState.lastMove?.diceValue ?? 1}
                    size={48}
                  />
                  <div className="text-left leading-tight">
                    <div className="text-base sm:text-lg font-extrabold tracking-wide whitespace-nowrap">
                      {canRollNow
                        ? 'ROLL'
                        : activeState.phase === 'selecting_move' && canLocalInteract
                        ? 'TAP PAWN'
                        : activeState.currentDice
                        ? `ROLLED ${activeState.currentDice}`
                        : 'WAIT'}
                    </div>
                    <div
                      className={`text-[11px] flex items-center gap-1.5 whitespace-nowrap ${
                        canRollNow ? 'text-stone-900 font-semibold' : 'text-stone-400'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full inline-block shrink-0"
                        style={{
                          backgroundColor: isPartnerSharing
                            ? activePawnVis.hex
                            : activeVis.hex,
                        }}
                      />
                      {canRollNow
                        ? isPartnerSharing
                          ? `Roll for ${activePawnVis.label}`
                          : 'Tap to roll'
                        : activeState.phase === 'selecting_move' && canLocalInteract
                        ? isPartnerSharing
                          ? `${activeVis.label} shared -> Pick`
                          : 'Pick glowing'
                        : isPartnerSharing && activeState.phase === 'selecting_move'
                        ? `${activeVis.label} -> ${activePawnVis.label} moves`
                        : `${activeVis.label}'s turn`}
                    </div>
                  </div>
                </button>

                {/* Right Utility Stack: Emoji React + Face Colour + Wi-Fi + Collapse */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => toggleReactionPickerFrom(e.currentTarget)}
                    aria-label="Emoji Reactions"
                    title="Emoji Reactions"
                    className={`ui-press w-10 h-10 rounded-lg flex items-center justify-center cursor-pointer ${
                      showReactionPicker
                        ? 'bg-amber-500/25 border border-amber-400 text-amber-200'
                        : 'bg-white/8 hover:bg-white/15 text-stone-200'
                    }`}
                  >
                    <SmilePlus className="w-4 h-4 text-amber-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCameraResetNonce((n) => n + 1)}
                    aria-label={`Face ${bottomVis.label}`}
                    title={`Face ${bottomVis.label}`}
                    className="ui-press w-10 h-10 rounded-lg bg-white/8 hover:bg-white/15 text-stone-200 flex items-center justify-center cursor-pointer"
                  >
                    <Compass className="w-4 h-4 text-amber-400" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => openLobbyFrom(e.currentTarget)}
                    aria-label="Wi-Fi Room"
                    title={mode === 'lan_room' ? `Room ${activeState.roomCode}` : 'Wi-Fi Room'}
                    className="ui-press w-10 h-10 rounded-lg bg-white/8 hover:bg-white/15 text-stone-200 flex items-center justify-center cursor-pointer"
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
                    className="ui-press hidden sm:flex w-10 h-10 rounded-lg bg-white/8 hover:bg-white/15 text-stone-300 items-center justify-center cursor-pointer"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CELEBRATION BANNER (Single Pawn Home Toast auto-hides in 3s, or Grand Robot + Dhol Showcase) */}
      {screen === 'playing' && homeToast && activeState.phase !== 'finished' && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
          <div
            className="ui-soft-rise px-4 py-2 rounded-xl bg-[#1C122D] border-2 shadow-2xl flex items-center gap-2 text-xs font-bold text-white whitespace-nowrap"
            style={{ borderColor: PLAYER_VISUALS[homeToast.color].hex }}
          >
            <Trophy className="w-4 h-4 text-amber-400" />
            <span>{homeToast.name} piece entered Home!</span>
          </div>
        </div>
      )}

      {screen === 'playing' && voiceError && !showLobby && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
          <div className="ui-soft-rise px-4 py-2 rounded-xl bg-red-950/95 border border-red-400/60 shadow-2xl text-xs font-medium text-red-100 whitespace-nowrap">
            {voiceError}
          </div>
        </div>
      )}

      {screen === 'playing' && activeState.phase === 'finished' && !showVictoryModal && (
        <div className="fixed top-28 left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
          <div className="ui-soft-rise px-4 py-2.5 rounded-2xl bg-[#1C122D]/95 border-2 border-amber-400 shadow-2xl flex items-center gap-3">
            <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="text-left leading-tight">
              <div className="text-xs font-bold text-white">
                {activeState.teamMode && activeState.winnerOrder.length >= 2
                  ? `Team ${getTeamNumber(activeState.winnerOrder[0])} (${activeState.seats[activeState.winnerOrder[0]].name} & ${activeState.seats[activeState.winnerOrder[1]].name}) Wins!`
                  : activeState.winnerOrder[0]
                  ? `${activeState.seats[activeState.winnerOrder[0]].name} Wins!`
                  : 'Victory!'}
              </div>
              <div className="text-[11px] text-amber-300">
                Robot Dance & Dhol Celebration
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                setVictoryOrigin(getMenuOriginOffset(e.currentTarget));
                setShowVictoryModal(true);
              }}
              className="ui-press px-3 py-1.5 text-[11px] font-semibold bg-amber-500 hover:bg-amber-400 text-stone-950 rounded-lg cursor-pointer"
            >
              Podium
            </button>
          </div>
        </div>
      )}

      {/* VICTORY MODAL */}
      {screen === 'playing' && activeState.phase === 'finished' && showVictoryModal && (
        <div className="ui-backdrop-in fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
          <div
            style={
              {
                '--origin-dx': `${victoryOrigin.dx}px`,
                '--origin-dy': `${victoryOrigin.dy}px`,
              } as CSSProperties
            }
            className="ui-menu-open w-full max-w-sm bg-[#181B20] border border-white/12 rounded-xl p-6 text-center space-y-5 shadow-2xl"
          >
            <div className="w-12 h-12 mx-auto rounded-full bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
              <Trophy className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold text-stone-100">
                {activeState.teamMode ? '2v2 Team Victory' : 'Match Complete'}
              </h2>
              <p className="text-xs text-stone-400 mt-1">
                {activeState.teamMode
                  ? `Team ${getTeamNumber(activeState.winnerOrder[0] ?? 'red')} wins the match`
                  : 'Final podium standings'}
              </p>
            </div>
            <div className="space-y-2 text-left">
              {activeState.winnerOrder.map((c, idx) => {
                const rank = activeState.seats[c]?.finishRank ?? idx + 1;
                return (
                  <div
                    key={c}
                    style={{ animationDelay: `${idx * 40}ms` }}
                    className="ui-stagger-item flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#111317] border border-white/10"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono-num text-xs text-amber-400 w-5">
                        #{rank}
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
                      {activeState.teamMode
                        ? `Team ${getTeamNumber(c)} · ${PLAYER_VISUALS[c].label}`
                        : PLAYER_VISUALS[c].label}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (mode === 'lan_room') handleLeaveRoom();
                  else setScreen('title');
                }}
                className="ui-press flex-1 py-2.5 text-xs font-medium bg-white/8 hover:bg-white/14 text-stone-200 rounded-lg cursor-pointer"
              >
                Title Screen
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="ui-press flex-1 py-2.5 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-stone-950 rounded-lg cursor-pointer"
              >
                Play Again
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAUSE MODAL (Opens & closes from tapped Menu / Pause button) */}
      {showPause && screen === 'playing' && (
        <div
          className={`fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 ${
            pauseClosing ? 'ui-backdrop-out pointer-events-none' : 'ui-backdrop-in'
          }`}
        >
          <div
            style={
              {
                '--origin-dx': `${pauseOrigin.dx}px`,
                '--origin-dy': `${pauseOrigin.dy}px`,
              } as CSSProperties
            }
            className={`w-full max-w-xs bg-[#181B20] border border-white/12 rounded-xl p-5 space-y-3 shadow-2xl ${
              pauseClosing ? 'ui-menu-close' : 'ui-menu-open'
            }`}
          >
            <h2 className="font-display text-lg font-semibold text-stone-100">
              Match Paused
            </h2>
            <button
              type="button"
              onClick={() => closePauseSmooth()}
              style={{ animationDelay: '0ms' }}
              className="ui-press ui-stagger-item w-full py-2.5 text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-stone-950 rounded-lg cursor-pointer"
            >
              Resume Match
            </button>
            <button
              type="button"
              onClick={() => closePauseSmooth(() => handleRestart())}
              style={{ animationDelay: '35ms' }}
              className="ui-press ui-stagger-item w-full py-2.5 text-xs font-medium bg-white/8 hover:bg-white/14 text-stone-200 rounded-lg flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restart Match
            </button>
            <button
              type="button"
              onClick={() =>
                closePauseSmooth(() => {
                  soundEngine.stopCelebration();
                  if (mode === 'lan_room') handleLeaveRoom();
                  else setScreen('title');
                })
              }
              style={{ animationDelay: '70ms' }}
              className="ui-press ui-stagger-item w-full py-2.5 text-xs font-medium bg-white/8 hover:bg-white/14 text-stone-300 rounded-lg cursor-pointer"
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
          voiceMicOn={voiceMicOn}
          voiceSpeakerOn={voiceSpeakerOn}
          origin={lobbyOrigin}
          isClosing={lobbyClosing}
          onToggleVoiceMic={() => void handleToggleVoiceMic()}
          onToggleVoiceSpeaker={handleToggleVoiceSpeaker}
          onStartDiscovery={handleStartDiscovery}
          onStopDiscovery={handleStopDiscovery}
          onCreateRoom={handleCreateRoom}
          onJoinNearbyRoom={handleJoinNearbyRoom}
          onJoinRoom={handleJoinRoom}
          onToggleBot={handleToggleBot}
          onToggleTeamMode={handleToggleTeamMode}
          onStartMatch={handleStartLanMatch}
          onLeaveRoom={handleLeaveRoom}
          onOpenAndroidSettings={(target) => {
            void nearbyRef.current?.openSettings(target);
          }}
          onClearError={() => setLanError(null)}
          onClose={() =>
            closeLobbySmooth(() => {
              if (!lanState) {
                handleStopDiscovery();
              }
            })
          }
        />
      )}

      {/* FIRST 3-SECOND INTRO LANDING PAGE (Soft In & Soft Out) */}
      {showIntro && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ludo Intro Splash"
          onClick={dismissIntroSoftly}
          className={`fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-gradient-to-b from-[#0447D4] via-[#022EA0] to-[#011861] cursor-pointer ${
            introLeaving ? 'intro-soft-out pointer-events-none' : 'intro-soft-in'
          }`}
        >
          <img
            src={INTRO_IMAGE_SRC}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-40 blur-2xl scale-110 pointer-events-none select-none"
          />
          <img
            src={INTRO_IMAGE_SRC}
            alt="LUDO — Play Together, Anytime! Offline with Bluetooth and WiFi"
            referrerPolicy="no-referrer"
            className="relative z-10 w-full h-full object-contain select-none"
          />
        </div>
      )}
    </div>
  );
}
