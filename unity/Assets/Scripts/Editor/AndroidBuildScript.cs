using System;
using System.IO;
using System.Linq;
using Unity.Netcode;
using Unity.Netcode.Transports.UTP;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace RoyalLudo3D.Editor
{
    /// <summary>
    /// Batchmode Android APK builder for GitHub Actions (game-ci/unity-builder or CLI).
    /// </summary>
    public static class AndroidBuildScript
    {
        public static void BuildApk()
        {
            EditorUserBuildSettings.SwitchActiveBuildTarget(BuildTargetGroup.Android, BuildTarget.Android);
            PlayerSettings.productName = "Royal Ludo 3D";
            PlayerSettings.SetApplicationIdentifier(BuildTargetGroup.Android, "com.royalludo3d.app");
            PlayerSettings.SetScriptingBackend(BuildTargetGroup.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel24;

            string[] scenes = EditorBuildSettings.scenes
                .Where(s => s.enabled)
                .Select(s => s.path)
                .ToArray();

            if (scenes.Length == 0)
            {
                scenes = new[] { CreateFallbackMainScene() };
            }

            string outputDir = Path.Combine("Builds", "Android");
            Directory.CreateDirectory(outputDir);
            string outputPath = Path.Combine(outputDir, "RoyalLudo3D.apk");

            var options = new BuildPlayerOptions
            {
                scenes = scenes,
                locationPathName = outputPath,
                target = BuildTarget.Android,
                options = BuildOptions.None
            };

            BuildReport report = BuildPipeline.BuildPlayer(options);
            if (report.summary.result != BuildResult.Succeeded)
            {
                throw new Exception($"Android APK build failed: {report.summary.result}");
            }

            Debug.Log($"[AndroidBuildScript] Built APK at {outputPath} ({report.summary.totalSize} bytes)");
        }

        private static string CreateFallbackMainScene()
        {
            const string sceneDir = "Assets/Scenes";
            const string scenePath = sceneDir + "/MainLudo.unity";
            Directory.CreateDirectory(sceneDir);

            var scene = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);

            var mainCam = Camera.main;
            if (mainCam != null)
            {
                mainCam.gameObject.AddComponent<LudoCameraRig>();
            }

            var netObj = new GameObject("NetworkManager");
            netObj.AddComponent<NetworkManager>();
            netObj.AddComponent<UnityTransport>();
            netObj.AddComponent<LanDiscoveryBeacon>();
            netObj.AddComponent<LudoNetworkManager>();

            var gameObj = new GameObject("LudoGameManager");
            gameObj.AddComponent<NetworkObject>();
            gameObj.AddComponent<LudoGameManager>();

            EditorSceneManager.SaveScene(scene, scenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(scenePath, true) };
            return scenePath;
        }
    }
}
