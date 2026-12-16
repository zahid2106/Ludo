using System;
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
}
