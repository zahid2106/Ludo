using System.Collections;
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
}
