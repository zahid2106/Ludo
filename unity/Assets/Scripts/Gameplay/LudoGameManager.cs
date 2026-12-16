using System.Collections.Generic;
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
}
