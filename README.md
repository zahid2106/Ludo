# Royal Ludo 3D

3D tabletop Ludo game featuring vivid board markings, Staunton chess-style pieces, tumbling 3D dice, colour-oriented cameras, celebratory dhol & dancing robot finale, and no-IP local multiplayer via Google Nearby Connections (`Strategy.P2P_STAR`).

## Download & Build Android APK on GitHub

Every push to `main` (or clicking **Actions → Build Android APK → Run workflow**) builds **`RoyalLudo3D.apk`** automatically using Capacitor 7 and Android Gradle:

1. **Direct APK download (Recommended on Android):** Open the **Releases** section on your GitHub repository page, tap the latest release, and download **`RoyalLudo3D.apk`** directly to install.
2. **From Actions tab:** Open **Actions → Build Android APK**, tap the latest green workflow run, scroll to **Artifacts**, and download **`RoyalLudo3D-Android-APK`** (zip containing `RoyalLudo3D.apk`).

## Android Offline Multiplayer (No Internet / No IP Needed)

- **Host:** Tap **Create Wi-Fi Room** to advertise `"<Your Name>'s Room"` using Google Nearby Connections (`P2P_STAR`).
- **Join:** Tap **Join Existing Room** to scan nearby rooms and tap a host's room to connect automatically.
- **Permissions:** Grants `NEARBY_WIFI_DEVICES`, `BLUETOOTH_SCAN`, `BLUETOOTH_ADVERTISE`, `BLUETOOTH_CONNECT`, `ACCESS_FINE_LOCATION`, and `ACCESS_WIFI_STATE` with Android version fallbacks.

## Web App Development

Requirements: **Node.js 22+**

```bash
npm install
npm run dev        # Development server on http://0.0.0.0:3000
npm run lint       # TypeScript typecheck
npm run build      # Production build into dist/
NODE_ENV=production npm start
```
