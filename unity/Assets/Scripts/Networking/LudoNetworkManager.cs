using System.Collections.Generic;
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
}
