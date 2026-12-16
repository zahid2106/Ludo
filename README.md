# Royal Ludo 3D

3D tabletop Ludo game featuring a 15×15 walnut-and-brass board, square-by-square hopping pawns, tumbling 3D dice, colour-oriented cameras, and local Wi-Fi/hotspot room synchronization.

## Android APK Build on GitHub (No Unity License Required)

Every push to `main` (or clicking **Actions → Build Android APK → Run workflow**) builds a ready-to-install **`RoyalLudo3D.apk`** automatically using Capacitor 7 and Android Gradle—no PC, Unity Hub, or license secrets needed:

1. Open **Actions → Build Android APK** in your GitHub repository.
2. Download the **`RoyalLudo3D-Android-APK`** artifact (`RoyalLudo3D.apk`) directly onto your Android phone and install it.

## Web App & Local Wi-Fi Server

Requirements: **Node.js 22+**

```bash
npm install
npm run dev        # Development server on http://0.0.0.0:3000
npm run lint       # TypeScript typecheck
npm run build      # Production build into dist/
NODE_ENV=production npm start
```

All phones on the same Wi-Fi network or mobile hotspot can connect via the host's LAN address (`http://<host-ip>:3000`) and rejoin with their same colour seat if disconnected.
