# Royal Ludo 3D

3D tabletop Ludo game featuring a 15×15 walnut-and-brass board, square-by-square hopping pawns, tumbling 3D dice, colour-oriented cameras, local Wi-Fi/hotspot room synchronization, and a companion **Unity C# (Netcode for GameObjects)** Android project.

## Repository Structure

```text
├── .github/workflows/
│   ├── web-build.yml          # GitHub Actions CI: TypeScript lint + Vite production build
│   └── unity-android.yml      # GitHub Actions CI: Unity 2022.3 LTS Android APK builder
├── src/                       # Three.js WebGL 3D client + React Game Shell
├── server.ts                  # Express + WebSocket authoritative LAN room server (Node 22+)
├── unity/                     # Unity C# (Netcode for GameObjects) Android project files
│   ├── Assets/
│   │   ├── Plugins/Android/AndroidManifest.xml
│   │   └── Scripts/
│   │       ├── Core/LudoBoardConfig.cs
│   │       ├── Editor/AndroidBuildScript.cs
│   │       ├── Gameplay/LudoGameManager.cs
│   │       ├── Networking/LanDiscoveryBeacon.cs
│   │       ├── Networking/LudoNetworkManager.cs
│   │       └── Visuals/{LudoCameraRig,LudoDice3D,LudoPawn3D}.cs
│   ├── Docs/AndroidSetupGuide.md
│   ├── Packages/manifest.json
│   └── ProjectSettings/ProjectVersion.txt
└── package.json
```

## Web App & Local Wi-Fi Server

Requirements: **Node.js 22+**

```bash
npm install
npm run dev        # Development server on http://0.0.0.0:3000
npm run lint       # TypeScript typecheck
npm run build      # Production build into dist/
NODE_ENV=production npm start
```

All phones on the same Wi-Fi network or mobile hotspot can open the host's LAN URL shown in the **Wi-Fi Room** modal (`http://<host-ip>:3000`) and rejoin with their same colour seat if disconnected.

## Unity Android GitHub Build

Unity requires a license secret in GitHub Actions to build an APK (`UNITY_LICENSE` for free Personal accounts, or `UNITY_SERIAL` for Pro/Plus):

1. In GitHub, open **Actions → Acquire Unity Activation File → Run workflow**, then download the `UnityActivationFile` artifact (`Unity_v2022.3.40f1.alf`).
2. Upload that `.alf` file at [https://license.unity3d.com/manual](https://license.unity3d.com/manual) using your Unity account to download `Unity_v2022.3.40f1.ulf`.
3. In your GitHub repo **Settings → Secrets and variables → Actions → New repository secret**, add:
   - `UNITY_LICENSE` — paste the entire text contents of `Unity_v2022.3.40f1.ulf`
   - `UNITY_EMAIL` — your Unity account email
   - `UNITY_PASSWORD` — your Unity account password
4. Run **Actions → Unity Android APK Build → Run workflow** (or push a `v*` tag) to build and download `RoyalLudo3D.apk`.

