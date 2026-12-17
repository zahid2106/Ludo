import {
  Bot,
  Megaphone,
  Mic,
  MicOff,
  PhoneCall,
  Play,
  Radio,
  RefreshCw,
  Shield,
  User,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import { PLAYER_VISUALS, getTeamNumber } from '../game/ludoEngine.ts';
import type { LudoGameState, PlayerColor, RoomSummary } from '../game/types.ts';
import { formatRoomName, type DiscoveredNearbyRoom } from '../network/nearbyBridge.ts';

interface LobbyModalProps {
  roomState: LudoGameState | null;
  yourColor: PlayerColor | null;
  isHost: boolean;
  errorMsg: string | null;
  isNativeNearby: boolean;
  nearbyRooms: DiscoveredNearbyRoom[];
  isDiscovering: boolean;
  isConnecting: boolean;
  voiceMicOn: boolean;
  voiceSpeakerOn: boolean;
  origin?: { dx: number; dy: number };
  isClosing?: boolean;
  onToggleVoiceMic: () => void;
  onToggleVoiceSpeaker: () => void;
  onStartDiscovery: () => void;
  onStopDiscovery: () => void;
  onCreateRoom: (playerName: string, playerCount: 2 | 3 | 4, fillWithBots: boolean) => void;
  onJoinNearbyRoom: (endpointId: string, playerName: string) => void;
  onJoinRoom: (roomCode: string, playerName: string) => void;
  onToggleBot: (color: PlayerColor) => void;
  onToggleTeamMode: () => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
  onOpenAndroidSettings?: (target: 'wifi' | 'bluetooth' | 'location' | 'app') => void;
  onClearError?: () => void;
  onClose: () => void;
}

export function LobbyModal({
  roomState,
  yourColor,
  isHost,
  errorMsg,
  isNativeNearby,
  nearbyRooms,
  isDiscovering,
  isConnecting,
  voiceMicOn,
  voiceSpeakerOn,
  origin,
  isClosing = false,
  onToggleVoiceMic,
  onToggleVoiceSpeaker,
  onStartDiscovery,
  onStopDiscovery,
  onCreateRoom,
  onJoinNearbyRoom,
  onJoinRoom,
  onToggleBot,
  onToggleTeamMode,
  onStartMatch,
  onLeaveRoom,
  onOpenAndroidSettings,
  onClearError,
  onClose,
}: LobbyModalProps) {
  const [tab, setTab] = useState<'host' | 'join'>('host');
  const [playerName, setPlayerName] = useState(() => {
    return localStorage.getItem('ludo_player_name') || 'Player';
  });
  const [playerCount, setPlayerCount] = useState<2 | 3 | 4>(4);
  const [fillBots, setFillBots] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [activeRooms, setActiveRooms] = useState<RoomSummary[]>([]);

  const fetchWebDiscovery = async () => {
    if (isNativeNearby) return;
    try {
      const roomsRes = await fetch('/api/rooms');
      if (roomsRes.ok) {
        const roomsData = (await roomsRes.json()) as { rooms: RoomSummary[] };
        setActiveRooms(roomsData.rooms || []);
      }
    } catch {
      setActiveRooms([]);
    }
  };

  useEffect(() => {
    if (!isNativeNearby) {
      void fetchWebDiscovery();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNativeNearby]);

  useEffect(() => {
    if (!isNativeNearby || roomState) return;
    if (tab === 'join') {
      onStartDiscovery();
    } else {
      onStopDiscovery();
    }
  }, [isNativeNearby, tab, roomState, onStartDiscovery, onStopDiscovery]);

  const persistName = (val: string) => {
    setPlayerName(val);
    localStorage.setItem('ludo_player_name', val);
  };

  const hostSeat = roomState
    ? roomState.activeColors
        .map((c) => roomState.seats[c])
        .find((s) => s.isHost)
    : undefined;
  const activeRoomTitle = hostSeat ? formatRoomName(hostSeat.name) : 'Nearby Room';

  const modalOriginStyle = {
    '--origin-dx': `${origin?.dx ?? 0}px`,
    '--origin-dy': `${origin?.dy ?? 24}px`,
  } as CSSProperties;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 ${
        isClosing ? 'ui-backdrop-out pointer-events-none' : 'ui-backdrop-in'
      }`}
    >
      <div
        style={modalOriginStyle}
        className={`w-full max-w-lg bg-[#181B20] border border-white/12 rounded-xl overflow-hidden shadow-2xl ${
          isClosing ? 'ui-menu-close' : 'ui-menu-open'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Wifi className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display text-lg font-semibold text-stone-100">
                {isNativeNearby ? 'Nearby Offline Multiplayer' : 'Wi-Fi Multiplayer Room'}
              </h2>
              <p className="text-xs text-stone-400">
                {isNativeNearby
                  ? 'No internet or router needed · Rejoin keeps your colour seat'
                  : 'Host-synced multiplayer · Rejoin keeps your colour seat'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close multiplayer lobby"
            className="ui-press p-2 text-stone-400 hover:text-stone-100 rounded-lg hover:bg-white/5 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {errorMsg && (
            <div className="ui-soft-rise px-3.5 py-2.5 rounded-lg bg-red-500/15 border border-red-500/35 text-xs text-red-200 space-y-2">
              <p>{errorMsg}</p>
              {isNativeNearby && onOpenAndroidSettings && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenAndroidSettings('bluetooth')}
                    style={{ animationDelay: '0ms' }}
                    className="ui-press ui-stagger-item px-2.5 py-1 rounded bg-white/12 hover:bg-white/20 text-[11px] font-medium text-white cursor-pointer"
                  >
                    Turn On Bluetooth
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAndroidSettings('wifi')}
                    style={{ animationDelay: '28ms' }}
                    className="ui-press ui-stagger-item px-2.5 py-1 rounded bg-white/12 hover:bg-white/20 text-[11px] font-medium text-white cursor-pointer"
                  >
                    Wi-Fi Panel
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAndroidSettings('location')}
                    style={{ animationDelay: '56ms' }}
                    className="ui-press ui-stagger-item px-2.5 py-1 rounded bg-white/12 hover:bg-white/20 text-[11px] font-medium text-white cursor-pointer"
                  >
                    Location
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAndroidSettings('app')}
                    style={{ animationDelay: '84ms' }}
                    className="ui-press ui-stagger-item px-2.5 py-1 rounded bg-white/12 hover:bg-white/20 text-[11px] font-medium text-white cursor-pointer"
                  >
                    Permissions
                  </button>
                </div>
              )}
            </div>
          )}

          {!roomState ? (
            <>
              {/* Host / Join Tabs */}
              <div className="flex items-center gap-1 p-1 bg-[#111317] rounded-lg border border-white/8">
                <button
                  type="button"
                  onClick={() => {
                    onClearError?.();
                    setTab('host');
                  }}
                  className={`ui-press flex-1 py-2 text-xs font-medium rounded-md cursor-pointer ${
                    tab === 'host'
                      ? 'bg-white/12 text-stone-100'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  Host New Room
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearError?.();
                    setTab('join');
                    if (!isNativeNearby) {
                      void fetchWebDiscovery();
                    }
                  }}
                  className={`ui-press flex-1 py-2 text-xs font-medium rounded-md cursor-pointer ${
                    tab === 'join'
                      ? 'bg-white/12 text-stone-100'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  Join Existing Room
                </button>
              </div>

              {/* Player Name Input */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-stone-300">
                  Your Display Name
                </label>
                <input
                  type="text"
                  maxLength={18}
                  value={playerName}
                  onChange={(e) => persistName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#111317] border border-white/12 rounded-lg text-stone-100 focus:outline-none focus:border-amber-400"
                />
                {tab === 'host' && (
                  <p className="text-[11px] text-stone-400">
                    Room will advertise as{' '}
                    <span className="text-amber-300 font-medium">
                      {formatRoomName(playerName.trim() || 'Host')}
                    </span>
                  </p>
                )}
              </div>

              {tab === 'host' ? (
                <div key="host-tab" className="ui-soft-rise space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-stone-300">
                      Players in Match
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {([2, 3, 4] as const).map((cnt, idx) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setPlayerCount(cnt)}
                          style={{ animationDelay: `${idx * 28}ms` }}
                          className={`ui-press ui-stagger-item py-2.5 text-sm font-medium rounded-lg border cursor-pointer ${
                            playerCount === cnt
                              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                              : 'bg-[#111317] border-white/10 text-stone-300 hover:border-white/25'
                          }`}
                        >
                          {cnt} Players
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="ui-press flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#111317] border border-white/10 cursor-pointer">
                    <span className="text-xs text-stone-300">
                      Pre-fill extra seats with Bots
                    </span>
                    <input
                      type="checkbox"
                      checked={fillBots}
                      onChange={(e) => setFillBots(e.target.checked)}
                      className="accent-amber-400 w-4 h-4"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      onCreateRoom(
                        playerName.trim() || 'Host',
                        playerCount,
                        fillBots
                      )
                    }
                    className="ui-press w-full py-3 text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-stone-950 rounded-lg cursor-pointer"
                  >
                    Create Wi-Fi Room
                  </button>
                </div>
              ) : isNativeNearby ? (
                <div key="join-nearby-tab" className="ui-soft-rise space-y-3">
                  <div className="flex items-center justify-between text-xs text-stone-300">
                    <span className="flex items-center gap-1.5">
                      <Radio className="w-3.5 h-3.5 text-amber-400" />
                      {isDiscovering ? 'Searching nearby rooms...' : 'Nearby Rooms'}
                    </span>
                    <button
                      type="button"
                      onClick={onStartDiscovery}
                      className="ui-press flex items-center gap-1 text-stone-300 hover:text-amber-300 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Refresh
                    </button>
                  </div>

                  {nearbyRooms.length === 0 ? (
                    <div className="px-4 py-5 rounded-lg bg-[#111317] border border-white/8 text-xs text-stone-400 text-center space-y-1">
                      <p className="font-medium text-stone-300">
                        {isDiscovering ? 'Scanning nearby phones...' : 'No nearby rooms found.'}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        Ask the host to tap Create Wi-Fi Room and keep Wi-Fi &amp; Bluetooth ON.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto modal-scroll">
                      {nearbyRooms.map((r, idx) => (
                        <button
                          key={r.endpointId}
                          type="button"
                          disabled={isConnecting}
                          onClick={() =>
                            onJoinNearbyRoom(
                              r.endpointId,
                              playerName.trim() || 'Player'
                            )
                          }
                          style={{ animationDelay: `${idx * 32}ms` }}
                          className="ui-press ui-stagger-item w-full flex items-center justify-between px-3.5 py-3 rounded-lg bg-[#111317] border border-white/12 hover:border-amber-400/70 disabled:opacity-50 cursor-pointer text-left"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-stone-100 truncate">
                              {r.roomName}
                            </div>
                            <div className="text-xs text-stone-400 truncate">
                              Host: {r.hostName}
                            </div>
                          </div>
                          <span className="px-2.5 py-1 text-xs font-semibold bg-amber-500 text-stone-950 rounded-md shrink-0">
                            {isConnecting ? 'Joining...' : 'Join'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div key="join-web-tab" className="ui-soft-rise space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-stone-300">
                      Room Code (or Rejoin Code)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={6}
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                        placeholder="e.g. K7M2"
                        className="flex-1 px-3.5 py-2.5 text-sm font-mono-num uppercase tracking-wider bg-[#111317] border border-white/12 rounded-lg text-stone-100 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onJoinRoom(
                            joinCode.trim().toUpperCase(),
                            playerName.trim() || 'Player'
                          )
                        }
                        disabled={joinCode.trim().length < 3}
                        className="ui-press px-5 py-2.5 text-sm font-semibold bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-stone-950 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Join Room
                      </button>
                    </div>
                  </div>

                  {/* Active Rooms on Local Server */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-stone-400">
                      <span>Rooms Available</span>
                      <button
                        type="button"
                        onClick={() => void fetchWebDiscovery()}
                        className="ui-press flex items-center gap-1 text-stone-300 hover:text-amber-300 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Refresh
                      </button>
                    </div>
                    {activeRooms.length === 0 ? (
                      <div className="px-3.5 py-4 rounded-lg bg-[#111317] border border-white/8 text-xs text-stone-500 text-center">
                        No active rooms found yet. Ask a friend to Host, or create one.
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-36 overflow-y-auto modal-scroll">
                        {activeRooms.map((r, idx) => (
                          <button
                            key={r.roomCode}
                            type="button"
                            onClick={() =>
                              onJoinRoom(
                                r.roomCode,
                                playerName.trim() || 'Player'
                              )
                            }
                            style={{ animationDelay: `${idx * 32}ms` }}
                            className="ui-press ui-stagger-item w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#111317] border border-white/10 hover:border-amber-400/60 cursor-pointer"
                          >
                            <span className="font-mono-num text-sm font-semibold text-stone-100">
                              {r.roomCode}
                            </span>
                            <span className="text-xs text-stone-400 tabular-nums">
                              {r.playerCount}/{r.maxPlayers} joined ·{' '}
                              {r.started ? 'In Progress (Rejoin)' : 'Lobby'}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Inside Room Lobby */
            (() => {
              const anyBot = roomState.activeColors.some(
                (c) => roomState.seats[c].control === 'bot'
              );
              const allFourPhysical =
                roomState.activeColors.length === 4 &&
                roomState.activeColors.every(
                  (c) =>
                    roomState.seats[c].control === 'human' &&
                    roomState.seats[c].playerToken !== null
                );

              return (
                <div className="space-y-4 max-h-[75vh] overflow-y-auto modal-scroll pr-0.5">
                  <div className="flex items-center justify-between px-4 py-3 rounded-lg bg-[#111317] border border-white/10">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-stone-100 truncate">
                        {activeRoomTitle}
                      </div>
                      <div className="font-mono-num text-base font-bold tracking-widest text-amber-400">
                        Code {roomState.roomCode}
                      </div>
                    </div>
                    {yourColor && (
                      <div className="text-right shrink-0">
                        <div className="text-xs text-stone-400">Your Colour Seat</div>
                        <div className="flex items-center justify-end gap-2 mt-0.5">
                          <span
                            className="w-3 h-3 rounded-full inline-block"
                            style={{ backgroundColor: PLAYER_VISUALS[yourColor].hex }}
                          />
                          <span className="text-sm font-semibold text-stone-100">
                            {PLAYER_VISUALS[yourColor].label}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Live Voice Chat Controls */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onToggleVoiceMic}
                      className={`ui-press flex-1 py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer ${
                        voiceMicOn
                          ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                          : 'bg-[#111317] border-white/12 text-stone-300 hover:border-white/25'
                      }`}
                    >
                      {voiceMicOn ? (
                        <Mic className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <MicOff className="w-3.5 h-3.5 text-stone-400" />
                      )}
                      {voiceMicOn ? 'Mic ON' : 'Mic OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={onToggleVoiceSpeaker}
                      className={`ui-press flex-1 py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer ${
                        voiceSpeakerOn
                          ? 'bg-amber-500/18 border-amber-400/70 text-amber-200'
                          : 'bg-[#111317] border-white/12 text-stone-400 hover:border-white/25'
                      }`}
                    >
                      {voiceSpeakerOn ? (
                        <Megaphone className="w-3.5 h-3.5 text-amber-400" />
                      ) : isNativeNearby ? (
                        <PhoneCall className="w-3.5 h-3.5 text-stone-400" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5 text-stone-500" />
                      )}
                      {voiceSpeakerOn
                        ? 'Loudspeaker ON'
                        : isNativeNearby
                        ? 'Earpiece'
                        : 'Loudspeaker OFF'}
                    </button>
                  </div>

                  {/* Pre-game 2v2 Team Mode (ONLY for 4 physical friends, zero bots) */}
                  {roomState.phase === 'lobby' &&
                    roomState.activeColors.length === 4 &&
                    !anyBot && (
                      <div className="px-3.5 py-3 rounded-lg bg-[#111317] border border-white/12 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <Shield className="w-4 h-4 text-amber-400 shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-stone-100">
                                2v2 Team Mode (Red+Yellow vs Green+Blue)
                              </div>
                              <div className="text-[11px] text-stone-400">
                                {allFourPhysical
                                  ? 'Finished partner shares dice rolls with teammate'
                                  : 'Unlocks when 4 physical friends join (no bots)'}
                              </div>
                            </div>
                          </div>
                          {isHost ? (
                            <button
                              type="button"
                              disabled={!allFourPhysical}
                              onClick={onToggleTeamMode}
                              className={`ui-press px-3 py-1.5 rounded-md text-xs font-semibold border shrink-0 ${
                                !allFourPhysical
                                  ? 'bg-white/5 border-white/10 text-stone-500 cursor-not-allowed'
                                  : roomState.teamMode
                                  ? 'bg-amber-500 border-amber-300 text-stone-950 cursor-pointer'
                                  : 'bg-white/10 border-white/15 text-stone-200 hover:bg-white/15 cursor-pointer'
                              }`}
                            >
                              {roomState.teamMode ? '2v2 ON' : 'Enable 2v2'}
                            </button>
                          ) : (
                            <span
                              className={`px-2.5 py-1 rounded text-[11px] font-semibold shrink-0 ${
                                roomState.teamMode
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-400/50'
                                  : 'bg-white/5 text-stone-400'
                              }`}
                            >
                              {roomState.teamMode ? '2v2 ON' : 'Solo 4P'}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                  {/* Seats */}
                  <div className="space-y-2">
                    {roomState.activeColors.map((color, idx) => {
                      const seat = roomState.seats[color];
                      const vis = PLAYER_VISUALS[color];
                      const teamNum = getTeamNumber(color);
                      const canToggleBot =
                        isHost &&
                        roomState.phase === 'lobby' &&
                        !seat.isHost &&
                        seat.playerToken === null;

                      return (
                        <div
                          key={color}
                          style={{ animationDelay: `${idx * 34}ms` }}
                          className="ui-stagger-item flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#111317] border border-white/10"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="w-3.5 h-3.5 rounded-full shrink-0"
                              style={{ backgroundColor: vis.hex }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-sm font-medium text-stone-100 truncate">
                                  {seat.name}
                                </span>
                                {roomState.teamMode && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                                      teamNum === 1
                                        ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                                        : 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                                    }`}
                                  >
                                    Team {teamNum}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-stone-400">
                                {vis.label}
                                {seat.isHost ? ' · Host' : ''}
                                {seat.control === 'bot'
                                  ? ' · AI Bot'
                                  : seat.connected
                                  ? ' · Connected'
                                  : seat.playerToken
                                  ? ' · Reserved (Rejoinable)'
                                  : ' · Open Seat'}
                              </div>
                            </div>
                          </div>
                          {canToggleBot ? (
                            <button
                              type="button"
                              onClick={() => onToggleBot(color)}
                              className="ui-press px-2.5 py-1.5 text-xs font-medium bg-white/8 hover:bg-white/14 text-stone-200 rounded-md flex items-center gap-1.5 cursor-pointer shrink-0"
                            >
                              {seat.control === 'bot' ? (
                                <>
                                  <Bot className="w-3.5 h-3.5 text-amber-400" />
                                  Bot
                                </>
                              ) : (
                                <>
                                  <User className="w-3.5 h-3.5 text-stone-300" />
                                  Human
                                </>
                              )}
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={onLeaveRoom}
                      className="ui-press px-4 py-2.5 text-xs font-medium text-stone-300 bg-white/8 hover:bg-white/14 rounded-lg cursor-pointer"
                    >
                      Leave Room
                    </button>
                    {isHost && roomState.phase === 'lobby' ? (
                      <button
                        type="button"
                        onClick={onStartMatch}
                        className="ui-press flex-1 py-2.5 text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-stone-950 rounded-lg flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Play className="w-4 h-4" />
                        {roomState.teamMode
                          ? 'Start 2v2 Team Match'
                          : allFourPhysical
                          ? 'Start Match'
                          : 'Start Match (Open Seats Become Bots)'}
                      </button>
                    ) : roomState.phase === 'lobby' ? (
                      <div className="text-xs text-stone-400">
                        Waiting for host to start...
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={onClose}
                        className="ui-press flex-1 py-2.5 text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-stone-950 rounded-lg cursor-pointer"
                      >
                        Back to Board
                      </button>
                    )}
                  </div>
                </div>
              );
            })()
          )}
        </div>
      </div>
    </div>
  );
}
