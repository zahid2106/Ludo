# Royal Ludo 3D — Unity (C#) & Netcode for GameObjects Setup

## 1. Required Unity Packages
Install via **Window > Package Manager > + > Add package by name**:
- `com.unity.netcode.gameobjects` (v1.9+ or v2.x)
- `com.unity.transport`

## 2. Scene Hierarchy
1. **NetworkManager** GameObject:
   - Add `NetworkManager` + `UnityTransport` + `LudoNetworkManager` + `LanDiscoveryBeacon`.
2. **Board** GameObject:
   - 15×15 board mesh (CellSize = 1.0, centered at `(0, 0, 0)`).
   - Place `LudoDice3D` at `(0, 0.375, 0)`.
   - Place 16 `LudoPawn3D` instances (4 per colour) with `Collider` components.
3. **LudoGameManager** GameObject:
   - Attach `NetworkObject` + `LudoGameManager`. Wire `dice3D`, `cameraRig`, and `allPawns[16]`.
4. **Main Camera**:
   - Attach `LudoCameraRig` so every phone automatically faces its own colour corner.

## 3. Android Permissions (Assets/Plugins/Android/AndroidManifest.xml)
```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />
<uses-permission android:name="android.permission.CHANGE_WIFI_MULTICAST_STATE" />
```

## 4. Playing Over Hotspot / Wi-Fi (Zero Internet)
1. Enable a mobile hotspot on Phone A (or connect all 2–4 phones to the same Wi-Fi router).
2. Phone A taps **Host Match** -> starts NGO Host on UDP `7777` + broadcasts presence on UDP `47777`.
3. Phones B/C/D tap **Join LAN Match** -> pick the discovered room from `LanDiscoveryBeacon.Hosts`.
4. If a phone disconnects, reconnecting sends the saved `LocalPlayerToken` in `ConnectionData` so the host restores the exact same colour seat.
