using System.Collections.Generic;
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
}
