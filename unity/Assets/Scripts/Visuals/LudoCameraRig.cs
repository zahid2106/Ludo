using UnityEngine;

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
}
