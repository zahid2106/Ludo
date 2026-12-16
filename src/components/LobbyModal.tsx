import { Bot, Play, RefreshCw, User, Wifi, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PLAYER_VISUALS } from '../game/ludoEngine.ts';
import type { LudoGameState, PlayerColor, RoomSummary } from '../game/types.ts';

interface LobbyModalProps {
  roomState: LudoGameState | null;
  yourColor: PlayerColor | null;
  isHost: boolean;
  errorMsg: string | null;
  serverHost: string;
  onChangeServerHost: (host: string) => void;
  onCreateRoom: (playerName: string, playerCount: 2 | 3 | 4, fillWithBots: boolean) => void;
  onJoinRoom: (roomCode: string, playerName: string) => void;
  onToggleBot: (color: PlayerColor) => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
  onClose: () => void;
}

function getApiBase(serverHost: string): string {
  const cleaned = serverHost
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^wss?:\/\//i, '')
    .replace(/\/+$/, '');
  return cleaned ? `http://${cleaned}` : '';
}

export function LobbyModal({
  roomState,
  yourColor,
  isHost,
  errorMsg,
  serverHost,
  onChangeServerHost,
  onCreateRoom,
  onJoinRoom,
  onToggleBot,
  onStartMatch,
  onLeaveRoom,
  onClose,
}: LobbyModalProps) {
  const [tab, setTab] = useState<'host' | 'join'>('host');
  const [playerName, setPlayerName] = useState(() => {
    return localStorage.getItem('ludo_player_name') || 'Player';
  });
  const [playerCount, setPlayerCount] = useState<2 | 3 | 4>(4);
  const [fillBots, setFillBots] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [activeRooms, setActiveRooms] = useState<RoomSummary[]>([]);

  const fetchDiscovery = async (hostOverride?: string) => {
    try {
      const base = getApiBase(hostOverride ?? serverHost);
      const [netRes, roomsRes] = await Promise.all([
        fetch(`${base}/api/network-info`),
        fetch(`${base}/api/rooms`),
      ]);
      if (netRes.ok) {
        const netData = (await netRes.json()) as { lanUrls: string[] };
        setLanUrls(netData.lanUrls || []);
      }
      if (roomsRes.ok) {
        const roomsData = (await roomsRes.json()) as { rooms: RoomSummary[] };
        setActiveRooms(roomsData.rooms || []);
      }
    } catch {
      setActiveRooms([]);
    }
  };

  useEffect(() => {
    void fetchDiscovery();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverHost]);

  const persistName = (val: string) => {
    setPlayerName(val);
    localStorage.setItem('ludo_player_name', val);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-lg bg-[#181B20] border border-white/12 rounded-xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Wifi className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display text-lg font-semibold text-stone-100">
                Local Wi-Fi / Hotspot Room
              </h2>
              <p className="text-xs text-stone-400">
                Host-synced multiplayer · Reconnects keep your colour seat
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close multiplayer lobby"
            className="p-2 text-stone-400 hover:text-stone-100 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-lg bg-red-500/15 border border-red-500/35 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {!roomState ? (
            <>
              {/* Host / Join Tabs */}
              <div className="flex items-center gap-1 p-1 bg-[#111317] rounded-lg border border-white/8">
                <button
                  type="button"
                  onClick={() => setTab('host')}
                  className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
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
                    setTab('join');
                    void fetchDiscovery();
                  }}
                  className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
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
              </div>

              {/* Optional Host Server IP:Port for Android APK / Cross-Origin LAN */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-stone-300">
                  Host Server IP:Port (optional for Android APK)
                </label>
                <input
                  type="text"
                  value={serverHost}
                  onChange={(e) => onChangeServerHost(e.target.value)}
                  placeholder="Auto (browser) or e.g. 192.168.43.1:3000"
                  className="w-full px-3.5 py-2 text-xs font-mono-num bg-[#111317] border border-white/12 rounded-lg text-stone-100 focus:outline-none focus:border-amber-400"
                />
                <p className="text-[11px] text-stone-400">
                  Leave blank in a browser. On Android APK, enter the LAN server IP:Port, or play Solo / Pass & Play offline.
                </p>
              </div>

              {tab === 'host' ? (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-stone-300">
                      Players in Match
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {([2, 3, 4] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setPlayerCount(cnt)}
                          className={`py-2.5 text-sm font-medium rounded-lg border transition-colors cursor-pointer ${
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

                  <label className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#111317] border border-white/10 cursor-pointer">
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
                    className="w-full py-3 text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-stone-950 rounded-lg transition-colors cursor-pointer"
                  >
                    Create Wi-Fi Room
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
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
                        className="px-5 py-2.5 text-sm font-semibold bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-stone-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Join Room
                      </button>
                    </div>
                  </div>

                  {/* Active Rooms on Local Server */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-stone-400">
                      <span>Rooms on this Wi-Fi Host</span>
                      <button
                        type="button"
                        onClick={() => void fetchDiscovery()}
                        className="flex items-center gap-1 text-stone-300 hover:text-amber-300 cursor-pointer"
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
                        {activeRooms.map((r) => (
                          <button
                            key={r.roomCode}
                            type="button"
                            onClick={() =>
                              onJoinRoom(
                                r.roomCode,
                                playerName.trim() || 'Player'
                              )
                            }
                            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#111317] border border-white/10 hover:border-amber-400/60 transition-colors cursor-pointer"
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
            <div className="space-y-4">
              <div className="flex items-center justify-between px-4 py-3 rounded-lg bg-[#111317] border border-white/10">
                <div>
                  <div className="text-xs text-stone-400">Room Code</div>
                  <div className="font-mono-num text-2xl font-bold tracking-widest text-amber-400">
                    {roomState.roomCode}
                  </div>
                </div>
                {yourColor && (
                  <div className="text-right">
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

              {lanUrls.length > 0 && (
                <div className="px-3.5 py-2.5 rounded-lg bg-[#111317] border border-white/8 text-xs text-stone-300">
                  <span className="text-stone-400">Same Wi-Fi / Hotspot URL: </span>
                  <span className="font-mono-num text-amber-300 select-all">
                    {lanUrls[0]}
                  </span>
                </div>
              )}

              {/* Seats */}
              <div className="space-y-2">
                {roomState.activeColors.map((color) => {
                  const seat = roomState.seats[color];
                  const vis = PLAYER_VISUALS[color];
                  const canToggleBot =
                    isHost &&
                    roomState.phase === 'lobby' &&
                    !seat.isHost &&
                    seat.playerToken === null;

                  return (
                    <div
                      key={color}
                      className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#111317] border border-white/10"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0"
                          style={{ backgroundColor: vis.hex }}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-stone-100 truncate">
                            {seat.name}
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
                          className="px-2.5 py-1.5 text-xs font-medium bg-white/8 hover:bg-white/14 text-stone-200 rounded-md flex items-center gap-1.5 cursor-pointer shrink-0"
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
                  className="px-4 py-2.5 text-xs font-medium text-stone-300 bg-white/8 hover:bg-white/14 rounded-lg transition-colors cursor-pointer"
                >
                  Leave Room
                </button>
                {isHost && roomState.phase === 'lobby' ? (
                  <button
                    type="button"
                    onClick={onStartMatch}
                    className="flex-1 py-2.5 text-sm font-semibold bg-amber-500 hover:bg-amber-400 text-stone-950 rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    Start Match (Open Seats Become Bots)
                  </button>
                ) : (
                  <div className="text-xs text-stone-400">
                    Waiting for host to start...
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
