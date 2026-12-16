using System.Collections;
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
}
