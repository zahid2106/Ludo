export interface UnityScriptFile {
  filename: string;
  folder: string;
  summary: string;
  code: string;
}

export const UNITY_SCRIPT_FILES: UnityScriptFile[] = [
  {
    filename: 'LudoBoardConfig.cs',
    folder: 'Assets/Scripts/Core',
    summary: '15x15 board grid math, 52-square track, 8 safe squares, yard & home coordinates, and colour camera angles.',
    code: `using System.Collections.Generic;
using UnityEngine;

namespace RoyalLudo3D
{
    public enum PlayerColor : byte
    {
        Red = 0,
        Green = 1,
        Yellow = 2,
        Blue = 3
    }

    public static class LudoBoardConfig
    {
        public const float CellSize = 1.0f;

        // Global outer track indices that are immune to capture
        public static readonly HashSet<int> SafeTrackIndices = new HashSet<int>
        {
            0, 8, 13, 21, 26, 34, 39, 47
        };

        public static readonly int[] StartTrackOffsets = { 0, 13, 26, 39 };

        // Camera azimuth (degrees around Y) so each player sees their own corner in foreground
        public static readonly float[] CameraAzimuthDegrees = { -135f, -45f, 45f, 135f };

        public static readonly Color[] UnityColors =
        {
            new Color(0.85f, 0.22f, 0.23f), // Red
            new Color(0.14f, 0.61f, 0.34f), // Green
            new Color(0.90f, 0.66f, 0.10f), // Yellow
            new Color(0.16f, 0.45f, 0.78f), // Blue
        };

        // 52-square clockwise track on a 15x15 grid (row 0..14, col 0..14)
        public static readonly Vector2Int[] OuterTrack = new Vector2Int[52]
        {
            new Vector2Int(6, 1), new Vector2Int(6, 2), new Vector2Int(6, 3), new Vector2Int(6, 4), new Vector2Int(6, 5),
            new Vector2Int(5, 6), new Vector2Int(4, 6), new Vector2Int(3, 6), new Vector2Int(2, 6), new Vector2Int(1, 6), new Vector2Int(0, 6),
            new Vector2Int(0, 7),
            new Vector2Int(0, 8), new Vector2Int(1, 8), new Vector2Int(2, 8), new Vector2Int(3, 8), new Vector2Int(4, 8), new Vector2Int(5, 8),
            new Vector2Int(6, 9), new Vector2Int(6, 10), new Vector2Int(6, 11), new Vector2Int(6, 12), new Vector2Int(6, 13), new Vector2Int(6, 14),
            new Vector2Int(7, 14),
            new Vector2Int(8, 14), new Vector2Int(8, 13), new Vector2Int(8, 12), new Vector2Int(8, 11), new Vector2Int(8, 10), new Vector2Int(8, 9),
            new Vector2Int(9, 8), new Vector2Int(10, 8), new Vector2Int(11, 8), new Vector2Int(12, 8), new Vector2Int(13, 8), new Vector2Int(14, 8),
            new Vector2Int(14, 7),
            new Vector2Int(14, 6), new Vector2Int(13, 6), new Vector2Int(12, 6), new Vector2Int(11, 6), new Vector2Int(10, 6), new Vector2Int(9, 6),
            new Vector2Int(8, 5), new Vector2Int(8, 4), new Vector2Int(8, 3), new Vector2Int(8, 2), new Vector2Int(8, 1), new Vector2Int(8, 0),
            new Vector2Int(7, 0), new Vector2Int(6, 0)
        };

        public static readonly Vector2[,] YardSlots = new Vector2[4, 4]
        {
            { new Vector2(1.5f, 1.5f), new Vector2(1.5f, 3.5f), new Vector2(3.5f, 1.5f), new Vector2(3.5f, 3.5f) },
            { new Vector2(1.5f, 10.5f), new Vector2(1.5f, 12.5f), new Vector2(3.5f, 10.5f), new Vector2(3.5f, 12.5f) },
            { new Vector2(10.5f, 10.5f), new Vector2(10.5f, 12.5f), new Vector2(12.5f, 10.5f), new Vector2(12.5f, 12.5f) },
            { new Vector2(10.5f, 1.5f), new Vector2(10.5f, 3.5f), new Vector2(12.5f, 1.5f), new Vector2(12.5f, 3.5f) }
        };

        public static readonly Vector2Int[,] HomeStretches = new Vector2Int[4, 5]
        {
            { new Vector2Int(7, 1), new Vector2Int(7, 2), new Vector2Int(7, 3), new Vector2Int(7, 4), new Vector2Int(7, 5) },
            { new Vector2Int(1, 7), new Vector2Int(2, 7), new Vector2Int(3, 7), new Vector2Int(4, 7), new Vector2Int(5, 7) },
            { new Vector2Int(7, 13), new Vector2Int(7, 12), new Vector2Int(7, 11), new Vector2Int(7, 10), new Vector2Int(7, 9) },
            { new Vector2Int(13, 7), new Vector2Int(12, 7), new Vector2Int(11, 7), new Vector2Int(10, 7), new Vector2Int(9, 7) }
        };

        public static readonly Vector2[] FinishGoals = new Vector2[4]
        {
            new Vector2(7f, 6.18f),
            new Vector2(6.18f, 7f),
            new Vector2(7f, 7.82f),
            new Vector2(7.82f, 7f)
        };

        public static int GetGlobalTrackIndex(PlayerColor color, int progress)
        {
            if (progress < 0 || progress > 50) return -1;
            return (StartTrackOffsets[(int)color] + progress) % 52;
        }

        public static Vector3 GetWorldPosition(PlayerColor color, int pawnId, int progress, float y = 0f)
        {
            Vector2 gridPos;
            if (progress < 0)
            {
                gridPos = YardSlots[(int)color, pawnId];
            }
            else if (progress <= 50)
            {
                int idx = GetGlobalTrackIndex(color, progress);
                Vector2Int c = OuterTrack[idx];
                gridPos = new Vector2(c.x, c.y);
            }
            else if (progress <= 55)
            {
                Vector2Int c = HomeStretches[(int)color, progress - 51];
                gridPos = new Vector2(c.x, c.y);
            }
            else
            {
                gridPos = FinishGoals[(int)color];
            }

            float worldX = (gridPos.y - 7f) * CellSize;
            float worldZ = (gridPos.x - 7f) * CellSize;
            return new Vector3(worldX, y, worldZ);
        }
    }
}`,
  },
  {
    filename: 'LanDiscoveryBeacon.cs',
    folder: 'Assets/Scripts/Networking',
    summary: 'Zero-internet UDP broadcast LAN discovery for Android phones on the same Wi-Fi or mobile hotspot.',
    code: `using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using UnityEngine;

namespace RoyalLudo3D
{
    [Serializable]
    public struct DiscoveredHost
    {
        public string HostIp;
        public ushort GamePort;
        public string RoomName;
        public int PlayerCount;
        public int MaxPlayers;
        public float LastSeenTime;
    }

    /// <summary>
    /// Broadcasts and listens for LAN hosts on UDP 47777 without any internet connection.
    /// Works on Android Wi-Fi and mobile hotspot tethering.
    /// </summary>
    public class LanDiscoveryBeacon : MonoBehaviour
    {
        public const int DiscoveryPort = 47777;
        private const string MagicPrefix = "ROYALLUDO|";

        private UdpClient _udpSender;
        private UdpClient _udpListener;
        private Thread _listenThread;
        private volatile bool _running;

        private bool _isAdvertising;
        private string _roomName = "Ludo Room";
        private ushort _gamePort = 7777;
        private int _playerCount = 1;
        private int _maxPlayers = 4;
        private float _nextBroadcastTime;

        private readonly ConcurrentQueue<DiscoveredHost> _incomingHosts = new ConcurrentQueue<DiscoveredHost>();
        public readonly Dictionary<string, DiscoveredHost> Hosts = new Dictionary<string, DiscoveredHost>();

        public void StartAdvertising(string roomName, ushort gamePort, int playerCount, int maxPlayers)
        {
            _roomName = roomName.Replace("|", "");
            _gamePort = gamePort;
            _playerCount = playerCount;
            _maxPlayers = maxPlayers;
            _isAdvertising = true;

            if (_udpSender == null)
            {
                _udpSender = new UdpClient { EnableBroadcast = true };
            }
        }

        public void UpdatePlayerCount(int count) => _playerCount = count;

        public void StopAdvertising()
        {
            _isAdvertising = false;
            _udpSender?.Close();
            _udpSender = null;
        }

        public void StartListening()
        {
            if (_running) return;
            _running = true;
            _udpListener = new UdpClient(DiscoveryPort) { EnableBroadcast = true };
            _listenThread = new Thread(ListenLoop) { IsBackground = true };
            _listenThread.Start();
        }

        public void StopListening()
        {
            _running = false;
            _udpListener?.Close();
            _udpListener = null;
        }

        private void Update()
        {
            if (_isAdvertising && Time.unscaledTime >= _nextBroadcastTime)
            {
                _nextBroadcastTime = Time.unscaledTime + 1.0f;
                BroadcastPresence();
            }

            while (_incomingHosts.TryDequeue(out var host))
            {
                host.LastSeenTime = Time.unscaledTime;
                Hosts[host.HostIp] = host;
            }
        }

        private void BroadcastPresence()
        {
            if (_udpSender == null) return;
            try
            {
                string payload = $"{MagicPrefix}{_gamePort}|{_roomName}|{_playerCount}|{_maxPlayers}";
                byte[] bytes = Encoding.UTF8.GetBytes(payload);
                var endpoint = new IPEndPoint(IPAddress.Broadcast, DiscoveryPort);
                _udpSender.Send(bytes, bytes.Length, endpoint);
            }
            catch (Exception e)
            {
                Debug.LogWarning($"[LAN Beacon] Broadcast failed: {e.Message}");
            }
        }

        private void ListenLoop()
        {
            var remoteEp = new IPEndPoint(IPAddress.Any, 0);
            while (_running && _udpListener != null)
            {
                try
                {
                    byte[] data = _udpListener.Receive(ref remoteEp);
                    string msg = Encoding.UTF8.GetString(data);
                    if (!msg.StartsWith(MagicPrefix, StringComparison.Ordinal)) continue;

                    string[] parts = msg.Substring(MagicPrefix.Length).Split('|');
                    if (parts.Length < 4) continue;

                    _incomingHosts.Enqueue(new DiscoveredHost
                    {
                        HostIp = remoteEp.Address.ToString(),
                        GamePort = ushort.TryParse(parts[0], out var p) ? p : (ushort)7777,
                        RoomName = parts[1],
                        PlayerCount = int.TryParse(parts[2], out var c) ? c : 1,
                        MaxPlayers = int.TryParse(parts[3], out var m) ? m : 4
                    });
                }
                catch
                {
                    if (!_running) break;
                }
            }
        }

        private void OnDestroy()
        {
            StopAdvertising();
            StopListening();
        }
    }
}`,
  },
  {
    filename: 'LudoNetworkManager.cs',
    folder: 'Assets/Scripts/Networking',
    summary: 'Host/Client NGO session manager with UnityTransport LAN binding and persistent token reconnection to preserve player colour.',
    code: `using System.Collections.Generic;
using System.Text;
using Unity.Netcode;
using Unity.Netcode.Transports.UTP;
using UnityEngine;

namespace RoyalLudo3D
{
    /// <summary>
    /// Manages Netcode for GameObjects Host/Client sessions over Wi-Fi/Hotspot
    /// and maps persistent device tokens to PlayerColor seats so dropped phones
    /// rejoin with their exact same colour.
    /// </summary>
    public class LudoNetworkManager : MonoBehaviour
    {
        public static LudoNetworkManager Instance { get; private set; }

        [SerializeField] private LanDiscoveryBeacon discoveryBeacon;
        [SerializeField] private ushort listenPort = 7777;

        public string LocalPlayerToken { get; private set; }
        public PlayerColor LocalAssignedColor { get; set; } = PlayerColor.Red;

        // Server-side seat reservation: persistent playerToken -> PlayerColor
        private readonly Dictionary<string, PlayerColor> _tokenToColor = new Dictionary<string, PlayerColor>();
        private readonly Dictionary<ulong, string> _clientToToken = new Dictionary<ulong, string>();
        private readonly List<PlayerColor> _activeSeatOrder = new List<PlayerColor>();

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(gameObject);
                return;
            }
            Instance = this;
            DontDestroyOnLoad(gameObject);

            LocalPlayerToken = PlayerPrefs.GetString("LudoPlayerToken", string.Empty);
            if (string.IsNullOrEmpty(LocalPlayerToken))
            {
                LocalPlayerToken = SystemInfo.deviceUniqueIdentifier;
                PlayerPrefs.SetString("LudoPlayerToken", LocalPlayerToken);
                PlayerPrefs.Save();
            }
        }

        public void StartLanHost(string roomName, int playerCount)
        {
            ConfigureSeatOrder(playerCount);

            var nm = NetworkManager.Singleton;
            var transport = nm.GetComponent<UnityTransport>();
            transport.SetConnectionData("127.0.0.1", listenPort, "0.0.0.0");

            nm.NetworkConfig.ConnectionApproval = true;
            nm.ConnectionApprovalCallback = HandleConnectionApproval;
            nm.OnClientDisconnectCallback += HandleClientDisconnected;

            _tokenToColor.Clear();
            _clientToToken.Clear();

            // Reserve first colour for Host
            _tokenToColor[LocalPlayerToken] = _activeSeatOrder[0];
            LocalAssignedColor = _activeSeatOrder[0];

            nm.StartHost();
            discoveryBeacon.StartAdvertising(roomName, listenPort, 1, playerCount);
        }

        public void JoinLanHost(string hostIp, ushort port = 7777)
        {
            var nm = NetworkManager.Singleton;
            var transport = nm.GetComponent<UnityTransport>();
            transport.SetConnectionData(hostIp, port);

            // Send persistent playerToken in ConnectionData so Host restores our colour
            nm.NetworkConfig.ConnectionData = Encoding.UTF8.GetBytes(LocalPlayerToken);
            nm.StartClient();
        }

        private void ConfigureSeatOrder(int count)
        {
            _activeSeatOrder.Clear();
            if (count == 2)
            {
                _activeSeatOrder.Add(PlayerColor.Red);
                _activeSeatOrder.Add(PlayerColor.Yellow);
            }
            else if (count == 3)
            {
                _activeSeatOrder.Add(PlayerColor.Red);
                _activeSeatOrder.Add(PlayerColor.Green);
                _activeSeatOrder.Add(PlayerColor.Yellow);
            }
            else
            {
                _activeSeatOrder.Add(PlayerColor.Red);
                _activeSeatOrder.Add(PlayerColor.Green);
                _activeSeatOrder.Add(PlayerColor.Yellow);
                _activeSeatOrder.Add(PlayerColor.Blue);
            }
        }

        private void HandleConnectionApproval(
            NetworkManager.ConnectionApprovalRequest request,
            NetworkManager.ConnectionApprovalResponse response)
        {
            string token = request.Payload != null && request.Payload.Length > 0
                ? Encoding.UTF8.GetString(request.Payload)
                : $"guest_{request.ClientNetworkId}";

            // Rejoin check: if token already holds a colour, grant same colour
            if (_tokenToColor.TryGetValue(token, out PlayerColor existingColor))
            {
                _clientToToken[request.ClientNetworkId] = token;
                response.Approved = true;
                response.CreatePlayerObject = false;
                LudoGameManager.Instance?.NotifySeatRejoinedServer(request.ClientNetworkId, existingColor);
                return;
            }

            // Otherwise find first unclaimed seat colour
            foreach (PlayerColor seatColor in _activeSeatOrder)
            {
                bool taken = false;
                foreach (var kvp in _tokenToColor)
                {
                    if (kvp.Value == seatColor) { taken = true; break; }
                }

                if (!taken)
                {
                    _tokenToColor[token] = seatColor;
                    _clientToToken[request.ClientNetworkId] = token;
                    response.Approved = true;
                    response.CreatePlayerObject = false;
                    discoveryBeacon.UpdatePlayerCount(_tokenToColor.Count);
                    LudoGameManager.Instance?.NotifySeatJoinedServer(request.ClientNetworkId, seatColor);
                    return;
                }
            }

            response.Approved = false;
            response.Reason = "Room is full";
        }

        private void HandleClientDisconnected(ulong clientId)
        {
            // Keep _tokenToColor intact so the player can rejoin with the same colour!
            _clientToToken.Remove(clientId);
        }

        public bool TryGetClientColor(ulong clientId, out PlayerColor color)
        {
            color = PlayerColor.Red;
            return _clientToToken.TryGetValue(clientId, out string token) &&
                   _tokenToColor.TryGetValue(token, out color);
        }
    }
}`,
  },
  {
    filename: 'LudoGameManager.cs',
    folder: 'Assets/Scripts/Gameplay',
    summary: 'Host-authoritative Ludo state machine: rolls dice, validates moves, handles safe squares, captures, 3-sixes forfeit, and syncs all phones.',
    code: `using System.Collections.Generic;
using Unity.Netcode;
using UnityEngine;

namespace RoyalLudo3D
{
    public enum TurnPhase : byte
    {
        WaitingRoll = 0,
        SelectingMove = 1,
        Animating = 2,
        Finished = 3
    }

    /// <summary>
    /// Authoritative host game controller synced across all connected Android clients via NGO.
    /// </summary>
    public class LudoGameManager : NetworkBehaviour
    {
        public static LudoGameManager Instance { get; private set; }

        [SerializeField] private LudoDice3D dice3D;
        [SerializeField] private LudoCameraRig cameraRig;
        [SerializeField] private LudoPawn3D[] allPawns; // 16 pawns ordered [color * 4 + id]

        public NetworkVariable<byte> CurrentTurnColor = new NetworkVariable<byte>(0);
        public NetworkVariable<byte> CurrentPhase = new NetworkVariable<byte>((byte)TurnPhase.WaitingRoll);
        public NetworkVariable<int> CurrentDiceValue = new NetworkVariable<int>(0);
        public NetworkVariable<int> ConsecutiveSixes = new NetworkVariable<int>(0);

        private readonly int[,] _pawnProgress = new int[4, 4];
        private readonly List<PlayerColor> _activeColors = new List<PlayerColor>
        {
            PlayerColor.Red, PlayerColor.Green, PlayerColor.Yellow, PlayerColor.Blue
        };

        private void Awake() => Instance = this;

        public override void OnNetworkSpawn()
        {
            if (IsServer)
            {
                for (int c = 0; c < 4; c++)
                    for (int p = 0; p < 4; p++)
                        _pawnProgress[c, p] = -1;
            }

            CurrentTurnColor.OnValueChanged += (_, newVal) =>
            {
                if (LudoNetworkManager.Instance == null) return;
                // Keep each phone's camera facing its own assigned colour
                cameraRig.FocusColor(LudoNetworkManager.Instance.LocalAssignedColor);
            };
        }

        public void NotifySeatJoinedServer(ulong clientId, PlayerColor color)
        {
            AssignColorClientRpc(color, new ClientRpcParams
            {
                Send = new ClientRpcSendParams { TargetClientIds = new[] { clientId } }
            });
            SyncFullBoardToClient(clientId);
        }

        public void NotifySeatRejoinedServer(ulong clientId, PlayerColor color)
        {
            AssignColorClientRpc(color, new ClientRpcParams
            {
                Send = new ClientRpcSendParams { TargetClientIds = new[] { clientId } }
            });
            SyncFullBoardToClient(clientId);
        }

        [ClientRpc]
        private void AssignColorClientRpc(PlayerColor color, ClientRpcParams rpcParams = default)
        {
            LudoNetworkManager.Instance.LocalAssignedColor = color;
            cameraRig.FocusColor(color);
        }

        private void SyncFullBoardToClient(ulong clientId)
        {
            int[] flatProgress = new int[16];
            for (int c = 0; c < 4; c++)
                for (int p = 0; p < 4; p++)
                    flatProgress[c * 4 + p] = _pawnProgress[c, p];

            SyncBoardStateClientRpc(flatProgress, new ClientRpcParams
            {
                Send = new ClientRpcSendParams { TargetClientIds = new[] { clientId } }
            });
        }

        [ClientRpc]
        private void SyncBoardStateClientRpc(int[] flatProgress, ClientRpcParams rpcParams = default)
        {
            for (int i = 0; i < 16 && i < allPawns.Length; i++)
            {
                allPawns[i].SnapToProgress(flatProgress[i]);
            }
        }

        [ServerRpc(RequireOwnership = false)]
        public void RequestRollDiceServerRpc(ServerRpcParams rpcParams = default)
        {
            if ((TurnPhase)CurrentPhase.Value != TurnPhase.WaitingRoll) return;

            ulong sender = rpcParams.Receive.SenderClientId;
            if (!IsSenderTurn(sender)) return;

            int rolled = Random.Range(1, 7);
            CurrentDiceValue.Value = rolled;
            RollDiceVisualClientRpc(rolled);

            int sixStreak = rolled == 6 ? ConsecutiveSixes.Value + 1 : 0;
            if (sixStreak >= 3)
            {
                ConsecutiveSixes.Value = 0;
                AdvanceTurnServer();
                return;
            }

            ConsecutiveSixes.Value = sixStreak;
            PlayerColor activeColor = (PlayerColor)CurrentTurnColor.Value;

            if (HasAnyLegalMove(activeColor, rolled))
            {
                CurrentPhase.Value = (byte)TurnPhase.SelectingMove;
            }
            else
            {
                ConsecutiveSixes.Value = 0;
                AdvanceTurnServer();
            }
        }

        [ServerRpc(RequireOwnership = false)]
        public void RequestMovePawnServerRpc(int pawnId, ServerRpcParams rpcParams = default)
        {
            if ((TurnPhase)CurrentPhase.Value != TurnPhase.SelectingMove) return;
            if (!IsSenderTurn(rpcParams.Receive.SenderClientId)) return;
            if (pawnId < 0 || pawnId > 3) return;

            PlayerColor color = (PlayerColor)CurrentTurnColor.Value;
            int dice = CurrentDiceValue.Value;
            int fromProgress = _pawnProgress[(int)color, pawnId];

            if (!IsMoveLegal(fromProgress, dice)) return;

            int toProgress = fromProgress == -1 ? 0 : fromProgress + dice;
            _pawnProgress[(int)color, pawnId] = toProgress;

            // Check safe squares & captures
            bool capturedOpponent = false;
            int destGlobal = LudoBoardConfig.GetGlobalTrackIndex(color, toProgress);
            if (destGlobal >= 0 && !LudoBoardConfig.SafeTrackIndices.Contains(destGlobal))
            {
                for (int oc = 0; oc < 4; oc++)
                {
                    if (oc == (int)color) continue;
                    for (int op = 0; op < 4; op++)
                    {
                        int oppGlobal = LudoBoardConfig.GetGlobalTrackIndex((PlayerColor)oc, _pawnProgress[oc, op]);
                        if (oppGlobal == destGlobal)
                        {
                            _pawnProgress[oc, op] = -1;
                            capturedOpponent = true;
                            ReturnPawnToYardClientRpc((PlayerColor)oc, op);
                        }
                    }
                }
            }

            HopPawnClientRpc(color, pawnId, fromProgress, toProgress);

            bool bonusRoll = (dice == 6) || capturedOpponent || (toProgress == 56);
            if (!bonusRoll)
            {
                ConsecutiveSixes.Value = 0;
                AdvanceTurnServer();
            }
            else
            {
                CurrentPhase.Value = (byte)TurnPhase.WaitingRoll;
            }
        }

        private bool IsSenderTurn(ulong clientId)
        {
            if (clientId == NetworkManager.ServerClientId)
                return (PlayerColor)CurrentTurnColor.Value == LudoNetworkManager.Instance.LocalAssignedColor;

            return LudoNetworkManager.Instance.TryGetClientColor(clientId, out PlayerColor senderColor)
                && (byte)senderColor == CurrentTurnColor.Value;
        }

        private bool HasAnyLegalMove(PlayerColor color, int dice)
        {
            for (int p = 0; p < 4; p++)
                if (IsMoveLegal(_pawnProgress[(int)color, p], dice)) return true;
            return false;
        }

        private bool IsMoveLegal(int progress, int dice)
        {
            if (progress == 56) return false;
            if (progress == -1) return dice == 6;
            return progress + dice <= 56;
        }

        private void AdvanceTurnServer()
        {
            int idx = _activeColors.IndexOf((PlayerColor)CurrentTurnColor.Value);
            int nextIdx = (idx + 1) % _activeColors.Count;
            CurrentTurnColor.Value = (byte)_activeColors[nextIdx];
            CurrentPhase.Value = (byte)TurnPhase.WaitingRoll;
        }

        [ClientRpc]
        private void RollDiceVisualClientRpc(int rolledValue) => dice3D.PlayRollAnimation(rolledValue);

        [ClientRpc]
        private void HopPawnClientRpc(PlayerColor color, int pawnId, int fromProgress, int toProgress)
        {
            int idx = (int)color * 4 + pawnId;
            if (idx >= 0 && idx < allPawns.Length)
                allPawns[idx].PlayHopPath(fromProgress, toProgress);
        }

        [ClientRpc]
        private void ReturnPawnToYardClientRpc(PlayerColor color, int pawnId)
        {
            int idx = (int)color * 4 + pawnId;
            if (idx >= 0 && idx < allPawns.Length)
                allPawns[idx].PlayReturnToYard();
        }
    }
}`,
  },
  {
    filename: 'LudoDice3D.cs',
    folder: 'Assets/Scripts/Visuals',
    summary: 'Visible 3D dice tumble & bounce animation that lands accurately on the host-rolled face (1-6).',
    code: `using System.Collections;
using UnityEngine;

namespace RoyalLudo3D
{
    public class LudoDice3D : MonoBehaviour
    {
        [SerializeField] private float rollDuration = 0.72f;
        [SerializeField] private float bounceHeight = 2.2f;
        [SerializeField] private float restY = 0.375f;

        private Coroutine _animRoutine;

        public void PlayRollAnimation(int rolledValue)
        {
            if (_animRoutine != null) StopCoroutine(_animRoutine);
            _animRoutine = StartCoroutine(RollRoutine(rolledValue));
        }

        private IEnumerator RollRoutine(int rolledValue)
        {
            Quaternion startRot = transform.rotation;
            Quaternion faceRot = GetTargetRotationForFace(rolledValue);
            Quaternion randomYaw = Quaternion.Euler(0f, Random.Range(0f, 360f), 0f);
            Quaternion targetRot = randomYaw * faceRot;

            Vector3 spinAxis = new Vector3(
                Random.Range(-1f, 1f),
                Random.Range(0.4f, 1.2f),
                Random.Range(-1f, 1f)
            ).normalized;

            float elapsed = 0f;
            while (elapsed < rollDuration)
            {
                elapsed += Time.deltaTime;
                float t = Mathf.Clamp01(elapsed / rollDuration);

                float y = restY + (t < 0.72f
                    ? Mathf.Sin((t / 0.72f) * Mathf.PI) * bounceHeight
                    : Mathf.Sin(((t - 0.72f) / 0.28f) * Mathf.PI) * 0.3f);

                transform.position = new Vector3(0f, y, 0f);

                if (t < 0.68f)
                {
                    float spinAngle = (t / 0.68f) * 1080f;
                    transform.rotation = Quaternion.AngleAxis(spinAngle, spinAxis) * startRot;
                }
                else
                {
                    float settleT = (t - 0.68f) / 0.32f;
                    transform.rotation = Quaternion.Slerp(transform.rotation, targetRot, settleT);
                }

                yield return null;
            }

            transform.position = new Vector3(0f, restY, 0f);
            transform.rotation = targetRot;
        }

        private static Quaternion GetTargetRotationForFace(int value)
        {
            return value switch
            {
                1 => Quaternion.Euler(0f, 0f, 0f),
                6 => Quaternion.Euler(180f, 0f, 0f),
                2 => Quaternion.Euler(-90f, 0f, 0f),
                5 => Quaternion.Euler(90f, 0f, 0f),
                3 => Quaternion.Euler(0f, 0f, 90f),
                _ => Quaternion.Euler(0f, 0f, -90f),
            };
        }
    }
}`,
  },
  {
    filename: 'LudoPawn3D.cs',
    folder: 'Assets/Scripts/Visuals',
    summary: '3D pawn controller that hops square-by-square with parabolic jump arcs and handles touch selection.',
    code: `using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace RoyalLudo3D
{
    public class LudoPawn3D : MonoBehaviour
    {
        [SerializeField] private PlayerColor pawnColor;
        [SerializeField] private int pawnId;
        [SerializeField] private float hopDuration = 0.19f;
        [SerializeField] private float hopHeight = 0.62f;

        private Coroutine _hopRoutine;

        public void SnapToProgress(int progress)
        {
            if (_hopRoutine != null) StopCoroutine(_hopRoutine);
            transform.position = LudoBoardConfig.GetWorldPosition(pawnColor, pawnId, progress, 0f);
        }

        public void PlayHopPath(int fromProgress, int toProgress)
        {
            if (_hopRoutine != null) StopCoroutine(_hopRoutine);

            var steps = new List<Vector3>();
            if (fromProgress == -1)
            {
                steps.Add(LudoBoardConfig.GetWorldPosition(pawnColor, pawnId, toProgress, 0f));
            }
            else
            {
                for (int p = fromProgress + 1; p <= toProgress; p++)
                    steps.Add(LudoBoardConfig.GetWorldPosition(pawnColor, pawnId, p, 0f));
            }

            _hopRoutine = StartCoroutine(HopSequence(steps));
        }

        public void PlayReturnToYard()
        {
            if (_hopRoutine != null) StopCoroutine(_hopRoutine);
            Vector3 yardPos = LudoBoardConfig.GetWorldPosition(pawnColor, pawnId, -1, 0f);
            _hopRoutine = StartCoroutine(HopSingleArc(yardPos, 0.48f, 2.0f));
        }

        private IEnumerator HopSequence(List<Vector3> waypoints)
        {
            foreach (Vector3 target in waypoints)
            {
                yield return HopSingleArc(target, hopDuration, hopHeight);
            }
        }

        private IEnumerator HopSingleArc(Vector3 target, float duration, float arcHeight)
        {
            Vector3 start = transform.position;
            float elapsed = 0f;
            while (elapsed < duration)
            {
                elapsed += Time.deltaTime;
                float t = Mathf.Clamp01(elapsed / duration);
                Vector3 pos = Vector3.Lerp(start, target, t);
                pos.y = Mathf.Sin(t * Mathf.PI) * arcHeight;
                transform.position = pos;
                yield return null;
            }
            transform.position = target;
        }

        private void OnMouseUpAsButton()
        {
            LudoGameManager.Instance?.RequestMovePawnServerRpc(pawnId);
        }
    }
}`,
  },
  {
    filename: 'LudoCameraRig.cs',
    folder: 'Assets/Scripts/Visuals',
    summary: 'Smoothly positions and rotates the camera to face each player’s own colour corner.',
    code: `using UnityEngine;

namespace RoyalLudo3D
{
    public class LudoCameraRig : MonoBehaviour
    {
        [SerializeField] private float distance = 17.5f;
        [SerializeField] private float height = 14.0f;
        [SerializeField] private float smoothSpeed = 6.0f;

        private float _targetAzimuthDeg = -135f;
        private float _currentAzimuthDeg = -135f;

        public void FocusColor(PlayerColor color)
        {
            _targetAzimuthDeg = LudoBoardConfig.CameraAzimuthDegrees[(int)color];
        }

        private void LateUpdate()
        {
            _currentAzimuthDeg = Mathf.LerpAngle(_currentAzimuthDeg, _targetAzimuthDeg, Time.deltaTime * smoothSpeed);
            float rad = _currentAzimuthDeg * Mathf.Deg2Rad;

            Vector3 desiredPos = new Vector3(Mathf.Cos(rad) * distance, height, Mathf.Sin(rad) * distance);
            transform.position = Vector3.Lerp(transform.position, desiredPos, Time.deltaTime * smoothSpeed);
            transform.LookAt(Vector3.zero);
        }
    }
}`,
  },
  {
    filename: 'AndroidSetupGuide.md',
    folder: 'Docs',
    summary: 'Unity Package Manager dependencies, AndroidManifest permissions, and local Wi-Fi/Hotspot test checklist.',
    code: `# Royal Ludo 3D — Unity (C#) & Netcode for GameObjects Setup

## 1. Required Unity Packages
Install via **Window > Package Manager > + > Add package by name**:
- \`com.unity.netcode.gameobjects\` (v1.9+ or v2.x)
- \`com.unity.transport\`

## 2. Scene Hierarchy
1. **NetworkManager** GameObject:
   - Add \`NetworkManager\` + \`UnityTransport\` + \`LudoNetworkManager\` + \`LanDiscoveryBeacon\`.
2. **Board** GameObject:
   - 15×15 board mesh (CellSize = 1.0, centered at \`(0, 0, 0)\`).
   - Place \`LudoDice3D\` at \`(0, 0.375, 0)\`.
   - Place 16 \`LudoPawn3D\` instances (4 per colour) with \`Collider\` components.
3. **LudoGameManager** GameObject:
   - Attach \`NetworkObject\` + \`LudoGameManager\`. Wire \`dice3D\`, \`cameraRig\`, and \`allPawns[16]\`.
4. **Main Camera**:
   - Attach \`LudoCameraRig\` so every phone automatically faces its own colour corner.

## 3. Android Permissions (Assets/Plugins/Android/AndroidManifest.xml)
\`\`\`xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />
<uses-permission android:name="android.permission.CHANGE_WIFI_MULTICAST_STATE" />
\`\`\`

## 4. Playing Over Hotspot / Wi-Fi (Zero Internet)
1. Enable a mobile hotspot on Phone A (or connect all 2–4 phones to the same Wi-Fi router).
2. Phone A taps **Host Match** -> starts NGO Host on UDP \`7777\` + broadcasts presence on UDP \`47777\`.
3. Phones B/C/D tap **Join LAN Match** -> pick the discovered room from \`LanDiscoveryBeacon.Hosts\`.
4. If a phone disconnects, reconnecting sends the saved \`LocalPlayerToken\` in \`ConnectionData\` so the host restores the exact same colour seat.`,
  },
];
