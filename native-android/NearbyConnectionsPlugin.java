package com.royalludo3d.app;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioTrack;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.media.audiofx.NoiseSuppressor;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.Log;

import androidx.activity.result.ActivityResult;
import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.core.location.LocationManagerCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.nearby.Nearby;
import com.google.android.gms.nearby.connection.AdvertisingOptions;
import com.google.android.gms.nearby.connection.ConnectionInfo;
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback;
import com.google.android.gms.nearby.connection.ConnectionResolution;
import com.google.android.gms.nearby.connection.ConnectionsClient;
import com.google.android.gms.nearby.connection.ConnectionsStatusCodes;
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo;
import com.google.android.gms.nearby.connection.DiscoveryOptions;
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback;
import com.google.android.gms.nearby.connection.Payload;
import com.google.android.gms.nearby.connection.PayloadCallback;
import com.google.android.gms.nearby.connection.PayloadTransferUpdate;
import com.google.android.gms.nearby.connection.Strategy;

import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "NearbyConnections",
    permissions = {
        @Permission(
            alias = "nearbyWifi",
            strings = { Manifest.permission.NEARBY_WIFI_DEVICES }
        ),
        @Permission(
            alias = "bluetoothScan",
            strings = { Manifest.permission.BLUETOOTH_SCAN }
        ),
        @Permission(
            alias = "bluetoothAdvertise",
            strings = { Manifest.permission.BLUETOOTH_ADVERTISE }
        ),
        @Permission(
            alias = "bluetoothConnect",
            strings = { Manifest.permission.BLUETOOTH_CONNECT }
        ),
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            }
        ),
        @Permission(
            alias = "microphone",
            strings = { Manifest.permission.RECORD_AUDIO }
        )
    }
)
public class NearbyConnectionsPlugin extends Plugin {
    private static final String TAG = "NearbyLudoPlugin";
    private static final String DEFAULT_SERVICE_ID = "com.royalludo3d.app.NEARBY_LUDO";
    private static final Strategy STRATEGY = Strategy.P2P_STAR;

    // Live Voice Chat (16 kHz mono 4-bit IMA-ADPCM, 40ms frames = 326 bytes)
    private static final byte VOICE_MAGIC_0 = 0x56; // 'V'
    private static final byte VOICE_MAGIC_1 = 0x43; // 'C'
    private static final int VOICE_SAMPLE_RATE = 16000;
    private static final int VOICE_FRAME_SAMPLES = 640;

    private static final int[] IMA_INDEX_TABLE = {
        -1, -1, -1, -1, 2, 4, 6, 8,
        -1, -1, -1, -1, 2, 4, 6, 8
    };
    private static final int[] IMA_STEP_TABLE = {
        7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45,
        50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307,
        337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066,
        2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899,
        15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767
    };

    private ConnectionsClient connectionsClient;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Set<String> connectedEndpoints = new HashSet<>();
    private final Map<String, String> endpointNames = new HashMap<>();
    private final Map<String, Boolean> endpointIncoming = new HashMap<>();
    private boolean isAdvertising = false;
    private boolean isDiscovering = false;
    private boolean actingAsHost = false;
    private String pendingAction = null; // "advertise" | "discover"

    private volatile boolean voiceMicEnabled = false;
    private volatile boolean voiceSpeakerEnabled = true;
    private Thread voiceCaptureThread = null;
    private final ExecutorService voicePlayExecutor = Executors.newSingleThreadExecutor();
    private AudioTrack voiceAudioTrack = null;
    private final Object voiceTrackLock = new Object();

    @Override
    public void load() {
        super.load();
        Context ctx = getActivity() != null ? getActivity() : getContext();
        connectionsClient = Nearby.getConnectionsClient(ctx);
    }

    @Override
    protected void handleOnDestroy() {
        stopAllInternal();
        voicePlayExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    private ConnectionsClient getClient() {
        if (connectionsClient == null) {
            Context ctx = getActivity() != null ? getActivity() : getContext();
            connectionsClient = Nearby.getConnectionsClient(ctx);
        }
        return connectionsClient;
    }

    private List<String> getRequiredPermissionStrings() {
        List<String> perms = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            perms.add(Manifest.permission.NEARBY_WIFI_DEVICES);
            perms.add(Manifest.permission.BLUETOOTH_SCAN);
            perms.add(Manifest.permission.BLUETOOTH_ADVERTISE);
            perms.add(Manifest.permission.BLUETOOTH_CONNECT);
            perms.add(Manifest.permission.ACCESS_FINE_LOCATION);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            perms.add(Manifest.permission.BLUETOOTH_SCAN);
            perms.add(Manifest.permission.BLUETOOTH_ADVERTISE);
            perms.add(Manifest.permission.BLUETOOTH_CONNECT);
            perms.add(Manifest.permission.ACCESS_FINE_LOCATION);
        } else {
            perms.add(Manifest.permission.ACCESS_FINE_LOCATION);
        }
        return perms;
    }

    private String[] getMissingAliases() {
        List<String> aliases = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (!isPermGranted(Manifest.permission.NEARBY_WIFI_DEVICES)) aliases.add("nearbyWifi");
            if (!isPermGranted(Manifest.permission.BLUETOOTH_SCAN)) aliases.add("bluetoothScan");
            if (!isPermGranted(Manifest.permission.BLUETOOTH_ADVERTISE)) aliases.add("bluetoothAdvertise");
            if (!isPermGranted(Manifest.permission.BLUETOOTH_CONNECT)) aliases.add("bluetoothConnect");
            if (!isLocationPermGranted()) aliases.add("location");
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (!isPermGranted(Manifest.permission.BLUETOOTH_SCAN)) aliases.add("bluetoothScan");
            if (!isPermGranted(Manifest.permission.BLUETOOTH_ADVERTISE)) aliases.add("bluetoothAdvertise");
            if (!isPermGranted(Manifest.permission.BLUETOOTH_CONNECT)) aliases.add("bluetoothConnect");
            if (!isLocationPermGranted()) aliases.add("location");
        } else {
            if (!isLocationPermGranted()) aliases.add("location");
        }
        return aliases.toArray(new String[0]);
    }

    private boolean isPermGranted(String permission) {
        return ContextCompat.checkSelfPermission(getContext(), permission) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean isLocationPermGranted() {
        return isPermGranted(Manifest.permission.ACCESS_FINE_LOCATION)
            || isPermGranted(Manifest.permission.ACCESS_COARSE_LOCATION);
    }

    private boolean hasWifiStatePermission() {
        return isPermGranted(Manifest.permission.ACCESS_WIFI_STATE);
    }

    private List<String> getDeniedLabels() {
        List<String> denied = new ArrayList<>();
        for (String perm : getRequiredPermissionStrings()) {
            if (Manifest.permission.ACCESS_FINE_LOCATION.equals(perm)) {
                if (!isLocationPermGranted()) {
                    denied.add("Location");
                }
            } else if (!isPermGranted(perm)) {
                if (Manifest.permission.NEARBY_WIFI_DEVICES.equals(perm)) denied.add("Nearby Wi-Fi Devices");
                else if (Manifest.permission.BLUETOOTH_SCAN.equals(perm)) denied.add("Bluetooth Scan");
                else if (Manifest.permission.BLUETOOTH_ADVERTISE.equals(perm)) denied.add("Bluetooth Advertise");
                else if (Manifest.permission.BLUETOOTH_CONNECT.equals(perm)) denied.add("Bluetooth Connect");
                else denied.add(perm);
            }
        }
        if (!hasWifiStatePermission()) {
            denied.add("Wi-Fi State");
        }
        return denied;
    }

    private BluetoothAdapter getBluetoothAdapter() {
        try {
            BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
            if (bm != null && bm.getAdapter() != null) {
                return bm.getAdapter();
            }
        } catch (Exception ignored) {
            // fallback
        }
        return BluetoothAdapter.getDefaultAdapter();
    }

    private boolean isBluetoothEnabled() {
        BluetoothAdapter adapter = getBluetoothAdapter();
        return adapter != null && adapter.isEnabled();
    }

    private boolean isWifiOrHotspotEnabled() {
        try {
            WifiManager wm = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm == null) return true;
            if (wm.isWifiEnabled()) return true;
            Method m = wm.getClass().getDeclaredMethod("isWifiApEnabled");
            m.setAccessible(true);
            Object res = m.invoke(wm);
            return Boolean.TRUE.equals(res);
        } catch (Exception e) {
            return true;
        }
    }

    private boolean isLocationServiceEnabled() {
        try {
            LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
            return lm == null || LocationManagerCompat.isLocationEnabled(lm);
        } catch (Exception e) {
            return true;
        }
    }

    @PluginMethod
    public void checkAndRequestPermissions(PluginCall call) {
        String[] missingAliases = getMissingAliases();
        if (missingAliases.length == 0 && hasWifiStatePermission()) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            ret.put("deniedPermissions", new JSArray());
            call.resolve(ret);
            return;
        }
        if (missingAliases.length == 0) {
            resolvePermissionResult(call);
            return;
        }
        requestPermissionForAliases(missingAliases, call, "permissionsCallback");
    }

    @PermissionCallback
    private void permissionsCallback(PluginCall call) {
        resolvePermissionResult(call);
    }

    private void resolvePermissionResult(PluginCall call) {
        List<String> denied = getDeniedLabels();
        JSArray arr = new JSArray();
        for (String d : denied) {
            arr.put(d);
        }
        JSObject ret = new JSObject();
        boolean granted = denied.isEmpty();
        ret.put("granted", granted);
        ret.put("deniedPermissions", arr);
        if (!granted) {
            ret.put(
                "message",
                "Permission denied (" + TextUtils.join(", ", denied) + "). Please allow Nearby Devices, Bluetooth, and Location in Android Settings."
            );
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void openSettingsPanel(PluginCall call) {
        String target = call.getString("target", "wifi");
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable.");
            return;
        }

        try {
            if ("bluetooth".equals(target)) {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || isPermGranted(Manifest.permission.BLUETOOTH_CONNECT)) {
                    Intent btIntent = new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE);
                    startActivityForResult(call, btIntent, "onSettingsPanelResult");
                    return;
                }
                activity.startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS));
            } else if ("location".equals(target)) {
                activity.startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
            } else if ("app".equals(target)) {
                Intent appIntent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                appIntent.setData(Uri.fromParts("package", activity.getPackageName(), null));
                activity.startActivity(appIntent);
            } else {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    activity.startActivity(new Intent(Settings.Panel.ACTION_WIFI));
                } else {
                    activity.startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS));
                }
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open Android settings.");
        }
    }

    @ActivityCallback
    private void onSettingsPanelResult(PluginCall call, ActivityResult result) {
        if (call != null) {
            call.resolve();
        }
    }

    private String formatNearbyError(Exception e, String fallback) {
        if (e instanceof ApiException) {
            int code = ((ApiException) e).getStatusCode();
            if (code == 8001) { // STATUS_ALREADY_ADVERTISING
                return "Already advertising a room.";
            } else if (code == 8002) { // STATUS_ALREADY_DISCOVERING
                return "Already searching for nearby rooms.";
            } else if (code == 8003) { // STATUS_ALREADY_CONNECTED_TO_ENDPOINT
                return "Already connected to this room.";
            } else if (code == 8007 || code == 8025) {
                boolean btOn = isBluetoothEnabled();
                boolean wifiOn = isWifiOrHotspotEnabled();
                boolean locOn = isLocationServiceEnabled();
                if (!btOn) {
                    return "Bluetooth is OFF. Turn ON Bluetooth to host or join nearby rooms.";
                }
                if (!locOn) {
                    return "Location (GPS) is OFF in Quick Settings. Turn ON Location for Nearby discovery.";
                }
                if (!wifiOn) {
                    return "Wi-Fi is OFF. Turn ON Wi-Fi or Hotspot for Nearby rooms.";
                }
                return "Nearby radio busy (code " + code + "). Please tap Retry once.";
            } else if (code == 8010) {
                return "Nearby payload mode unsupported on this device.";
            } else if (code == 8011) {
                return "Nearby room closed or out of range. Tap Refresh.";
            } else if (code == 8012) {
                return "Connection rejected or room closed by host.";
            } else if (code == 8030 || code == 8031 || code == 8032 || code == 8033 || code == 8034 || code == 8036) {
                if (!isLocationServiceEnabled()) {
                    return "Location (GPS) toggle is OFF. Turn ON Location in Quick Settings.";
                }
                return "Nearby, Bluetooth, or Location permission denied. Check App Permissions in Settings.";
            }
        }
        String msg = e.getMessage();
        return (msg != null && !msg.isEmpty()) ? msg : fallback;
    }

    private String getErrorCodeTag(Exception e) {
        if (!isBluetoothEnabled()) return "NEED_BLUETOOTH";
        if (!isLocationServiceEnabled()) return "NEED_LOCATION";
        if (!isWifiOrHotspotEnabled()) return "NEED_WIFI";
        if (e instanceof ApiException) {
            int c = ((ApiException) e).getStatusCode();
            if (c >= 8030 && c <= 8036) return "NEED_PERMISSIONS";
        }
        return "NEARBY_ERROR";
    }

    private boolean isRetryableNearbyError(Exception e) {
        if (!(e instanceof ApiException)) return false;
        int code = ((ApiException) e).getStatusCode();
        return code == 8007 || code == 8008 || code == 8009 || code == 8001 || code == 8002 || code == 13;
    }

    @PluginMethod
    public void startAdvertising(PluginCall call) {
        if (!getDeniedLabels().isEmpty()) {
            call.reject("Missing required Nearby permissions.", "NEED_PERMISSIONS");
            return;
        }

        if (!isBluetoothEnabled()) {
            try {
                pendingAction = "advertise";
                Intent enableBtIntent = new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE);
                startActivityForResult(call, enableBtIntent, "onBluetoothEnableResult");
                return;
            } catch (Exception e) {
                call.reject("Bluetooth is OFF. Turn ON Bluetooth to host a room.", "NEED_BLUETOOTH");
                return;
            }
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU && !isLocationServiceEnabled()) {
            call.reject("Location (GPS) is OFF in Quick Settings. Turn ON Location to host nearby.", "NEED_LOCATION");
            return;
        }

        executeStartAdvertising(call, true);
    }

    private void executeStartAdvertising(PluginCall call, boolean allowRetry) {
        String endpointName = call.getString("endpointName", "Player");
        String serviceId = call.getString("serviceId", DEFAULT_SERVICE_ID);

        ConnectionsClient client = getClient();
        if (isAdvertising) {
            client.stopAdvertising();
            isAdvertising = false;
        }
        if (isDiscovering) {
            client.stopDiscovery();
            isDiscovering = false;
        }

        AdvertisingOptions options = new AdvertisingOptions.Builder()
            .setStrategy(STRATEGY)
            .build();

        client
            .startAdvertising(endpointName, serviceId, connectionLifecycleCallback, options)
            .addOnSuccessListener(unused -> {
                isAdvertising = true;
                actingAsHost = true;
                JSObject ret = new JSObject();
                ret.put("advertising", true);
                call.resolve(ret);
            })
            .addOnFailureListener(e -> {
                Log.w(TAG, "startAdvertising attempt failed (allowRetry=" + allowRetry + ")", e);
                if (allowRetry && isRetryableNearbyError(e) && isBluetoothEnabled()) {
                    client.stopAdvertising();
                    client.stopDiscovery();
                    client.stopAllEndpoints();
                    isAdvertising = false;
                    isDiscovering = false;
                    mainHandler.postDelayed(() -> executeStartAdvertising(call, false), 240);
                    return;
                }
                call.reject(formatNearbyError(e, "Failed to start advertising room."), getErrorCodeTag(e));
            });
    }

    @PluginMethod
    public void stopAdvertising(PluginCall call) {
        if (isAdvertising) {
            getClient().stopAdvertising();
            isAdvertising = false;
        }
        call.resolve();
    }

    @PluginMethod
    public void startDiscovery(PluginCall call) {
        if (!getDeniedLabels().isEmpty()) {
            call.reject("Missing required Nearby permissions.", "NEED_PERMISSIONS");
            return;
        }

        if (!isBluetoothEnabled()) {
            try {
                pendingAction = "discover";
                Intent enableBtIntent = new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE);
                startActivityForResult(call, enableBtIntent, "onBluetoothEnableResult");
                return;
            } catch (Exception e) {
                call.reject("Bluetooth is OFF. Turn ON Bluetooth to discover nearby rooms.", "NEED_BLUETOOTH");
                return;
            }
        }

        if (!isLocationServiceEnabled()) {
            call.reject("Location (GPS) is OFF in Quick Settings. Turn ON Location to discover nearby rooms.", "NEED_LOCATION");
            return;
        }

        executeStartDiscovery(call, true);
    }

    private void executeStartDiscovery(PluginCall call, boolean allowRetry) {
        String serviceId = call.getString("serviceId", DEFAULT_SERVICE_ID);

        ConnectionsClient client = getClient();
        if (isDiscovering) {
            client.stopDiscovery();
            isDiscovering = false;
        }
        if (isAdvertising) {
            client.stopAdvertising();
            isAdvertising = false;
        }

        DiscoveryOptions options = new DiscoveryOptions.Builder()
            .setStrategy(STRATEGY)
            .build();

        client
            .startDiscovery(serviceId, endpointDiscoveryCallback, options)
            .addOnSuccessListener(unused -> {
                isDiscovering = true;
                actingAsHost = false;
                JSObject ret = new JSObject();
                ret.put("discovering", true);
                call.resolve(ret);
            })
            .addOnFailureListener(e -> {
                Log.w(TAG, "startDiscovery attempt failed (allowRetry=" + allowRetry + ")", e);
                if (allowRetry && isRetryableNearbyError(e) && isBluetoothEnabled()) {
                    client.stopDiscovery();
                    client.stopAdvertising();
                    isDiscovering = false;
                    isAdvertising = false;
                    mainHandler.postDelayed(() -> executeStartDiscovery(call, false), 240);
                    return;
                }
                call.reject(formatNearbyError(e, "Failed to search for nearby rooms."), getErrorCodeTag(e));
            });
    }

    @ActivityCallback
    private void onBluetoothEnableResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        String action = pendingAction;
        pendingAction = null;

        if (!isBluetoothEnabled()) {
            call.reject("Bluetooth must be ON to host or join nearby rooms.", "NEED_BLUETOOTH");
            return;
        }

        if ("advertise".equals(action)) {
            mainHandler.postDelayed(() -> executeStartAdvertising(call, true), 250);
        } else if ("discover".equals(action)) {
            mainHandler.postDelayed(() -> executeStartDiscovery(call, true), 250);
        } else {
            call.resolve();
        }
    }

    @PluginMethod
    public void stopDiscovery(PluginCall call) {
        if (isDiscovering) {
            getClient().stopDiscovery();
            isDiscovering = false;
        }
        call.resolve();
    }

    @PluginMethod
    public void connectToEndpoint(PluginCall call) {
        String endpointId = call.getString("endpointId");
        String endpointName = call.getString("endpointName", "Player");
        if (endpointId == null || endpointId.isEmpty()) {
            call.reject("Missing endpointId.");
            return;
        }

        getClient()
            .requestConnection(endpointName, endpointId, connectionLifecycleCallback)
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(e -> {
                Log.e(TAG, "requestConnection failed", e);
                call.reject(formatNearbyError(e, "Could not connect to host room."), getErrorCodeTag(e));
            });
    }

    @PluginMethod
    public void disconnectFromEndpoint(PluginCall call) {
        String endpointId = call.getString("endpointId");
        if (endpointId != null && !endpointId.isEmpty()) {
            getClient().disconnectFromEndpoint(endpointId);
            connectedEndpoints.remove(endpointId);
            endpointNames.remove(endpointId);
            endpointIncoming.remove(endpointId);
        }
        call.resolve();
    }

    @PluginMethod
    public void sendPayload(PluginCall call) {
        String endpointId = call.getString("endpointId");
        String data = call.getString("data");
        if (endpointId == null || data == null) {
            call.reject("Missing endpointId or data.");
            return;
        }
        Payload payload = Payload.fromBytes(data.getBytes(StandardCharsets.UTF_8));
        getClient()
            .sendPayload(endpointId, payload)
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(e -> call.reject(formatNearbyError(e, "Failed to send message.")));
    }

    @PluginMethod
    public void sendPayloadToAll(PluginCall call) {
        String data = call.getString("data");
        if (data == null) {
            call.reject("Missing data.");
            return;
        }
        if (connectedEndpoints.isEmpty()) {
            call.resolve();
            return;
        }
        List<String> targets = new ArrayList<>(connectedEndpoints);
        Payload payload = Payload.fromBytes(data.getBytes(StandardCharsets.UTF_8));
        getClient()
            .sendPayload(targets, payload)
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(e -> call.reject(formatNearbyError(e, "Failed to sync room state.")));
    }

    @PluginMethod
    public void setVoiceMicEnabled(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        if (!enabled) {
            voiceMicEnabled = false;
            stopVoiceCapture();
            JSObject ret = new JSObject();
            ret.put("micEnabled", false);
            ret.put("speakerEnabled", voiceSpeakerEnabled);
            ret.put("granted", isPermGranted(Manifest.permission.RECORD_AUDIO));
            call.resolve(ret);
            return;
        }

        if (!isPermGranted(Manifest.permission.RECORD_AUDIO)) {
            requestPermissionForAlias("microphone", call, "micPermissionCallback");
            return;
        }

        voiceMicEnabled = true;
        startVoiceCapture();
        JSObject ret = new JSObject();
        ret.put("micEnabled", true);
        ret.put("speakerEnabled", voiceSpeakerEnabled);
        ret.put("granted", true);
        call.resolve(ret);
    }

    @PermissionCallback
    private void micPermissionCallback(PluginCall call) {
        boolean granted = isPermGranted(Manifest.permission.RECORD_AUDIO);
        if (!granted) {
            voiceMicEnabled = false;
            stopVoiceCapture();
            JSObject ret = new JSObject();
            ret.put("micEnabled", false);
            ret.put("speakerEnabled", voiceSpeakerEnabled);
            ret.put("granted", false);
            ret.put("message", "Microphone permission is required to talk with friends.");
            call.resolve(ret);
            return;
        }

        voiceMicEnabled = true;
        startVoiceCapture();
        JSObject ret = new JSObject();
        ret.put("micEnabled", true);
        ret.put("speakerEnabled", voiceSpeakerEnabled);
        ret.put("granted", true);
        call.resolve(ret);
    }

    @SuppressWarnings("deprecation")
    private void applyVoiceAudioRouting(boolean loudspeaker) {
        try {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;
            am.setMode(AudioManager.MODE_IN_COMMUNICATION);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                int targetType = loudspeaker
                    ? AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
                    : AudioDeviceInfo.TYPE_BUILTIN_EARPIECE;
                AudioDeviceInfo chosen = null;
                for (AudioDeviceInfo dev : am.getAvailableCommunicationDevices()) {
                    if (dev.getType() == targetType) {
                        chosen = dev;
                        break;
                    }
                }
                if (chosen != null) {
                    am.setCommunicationDevice(chosen);
                } else if (!loudspeaker) {
                    am.clearCommunicationDevice();
                }
            }
            am.setSpeakerphoneOn(loudspeaker);
        } catch (Exception e) {
            Log.w(TAG, "applyVoiceAudioRouting failed", e);
        }
    }

    @SuppressWarnings("deprecation")
    private void restoreNormalAudioRouting() {
        try {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                am.clearCommunicationDevice();
            }
            am.setSpeakerphoneOn(false);
            am.setMode(AudioManager.MODE_NORMAL);
        } catch (Exception e) {
            Log.w(TAG, "restoreNormalAudioRouting failed", e);
        }
    }

    @PluginMethod
    public void setVoiceSpeakerEnabled(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        voiceSpeakerEnabled = enabled;
        synchronized (connectedEndpoints) {
            if (!connectedEndpoints.isEmpty() || voiceMicEnabled || voiceAudioTrack != null) {
                applyVoiceAudioRouting(enabled);
            }
        }
        JSObject ret = new JSObject();
        ret.put("micEnabled", voiceMicEnabled);
        ret.put("speakerEnabled", voiceSpeakerEnabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void getVoiceState(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("micEnabled", voiceMicEnabled);
        ret.put("speakerEnabled", voiceSpeakerEnabled);
        ret.put("granted", isPermGranted(Manifest.permission.RECORD_AUDIO));
        call.resolve(ret);
    }

    private synchronized void startVoiceCapture() {
        if (voiceCaptureThread != null && voiceCaptureThread.isAlive()) {
            return;
        }
        voiceCaptureThread = new Thread(() -> {
            AudioRecord recorder = null;
            AcousticEchoCanceler aec = null;
            NoiseSuppressor ns = null;
            try {
                int minBuf = AudioRecord.getMinBufferSize(
                    VOICE_SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT
                );
                int recBuf = Math.max(minBuf * 2, VOICE_FRAME_SAMPLES * 4);
                recorder = new AudioRecord(
                    MediaRecorder.AudioSource.VOICE_COMMUNICATION,
                    VOICE_SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    recBuf
                );
                if (recorder.getState() != AudioRecord.STATE_INITIALIZED) {
                    Log.w(TAG, "AudioRecord failed to initialize");
                    return;
                }

                int sessionId = recorder.getAudioSessionId();
                try {
                    if (AcousticEchoCanceler.isAvailable()) {
                        aec = AcousticEchoCanceler.create(sessionId);
                        if (aec != null) aec.setEnabled(true);
                    }
                    if (NoiseSuppressor.isAvailable()) {
                        ns = NoiseSuppressor.create(sessionId);
                        if (ns != null) ns.setEnabled(true);
                    }
                } catch (Exception ignored) {
                    // optional audio effects
                }

                applyVoiceAudioRouting(voiceSpeakerEnabled);
                recorder.startRecording();
                short[] frame = new short[VOICE_FRAME_SAMPLES];
                int[] encoderState = new int[]{ 0, 0 }; // [prevSample, stepIndex]
                int hangoverFrames = 0;

                while (voiceMicEnabled) {
                    int readTotal = 0;
                    while (readTotal < VOICE_FRAME_SAMPLES && voiceMicEnabled) {
                        int n = recorder.read(frame, readTotal, VOICE_FRAME_SAMPLES - readTotal);
                        if (n <= 0) break;
                        readTotal += n;
                    }
                    if (!voiceMicEnabled || readTotal < VOICE_FRAME_SAMPLES) {
                        continue;
                    }
                    List<String> targets;
                    synchronized (connectedEndpoints) {
                        targets = new ArrayList<>(connectedEndpoints);
                    }
                    if (targets.isEmpty()) {
                        continue;
                    }

                    int peak = 0;
                    for (int i = 0; i < VOICE_FRAME_SAMPLES; i++) {
                        int abs = Math.abs(frame[i]);
                        if (abs > peak) peak = abs;
                    }
                    if (peak > 190) {
                        hangoverFrames = 10;
                    } else if (hangoverFrames > 0) {
                        hangoverFrames--;
                    } else {
                        continue; // skip sending dead silence
                    }

                    byte[] packet = encodeVoicePacket(frame, encoderState);
                    getClient().sendPayload(targets, Payload.fromBytes(packet));
                }
            } catch (SecurityException se) {
                Log.w(TAG, "Voice capture permission denied", se);
                voiceMicEnabled = false;
            } catch (Exception e) {
                Log.w(TAG, "Voice capture loop stopped", e);
            } finally {
                if (aec != null) {
                    try { aec.release(); } catch (Exception ignored) {}
                }
                if (ns != null) {
                    try { ns.release(); } catch (Exception ignored) {}
                }
                if (recorder != null) {
                    try { recorder.stop(); } catch (Exception ignored) {}
                    try { recorder.release(); } catch (Exception ignored) {}
                }
            }
        }, "RoyalLudoVoiceMic");
        voiceCaptureThread.start();
    }

    private synchronized void stopVoiceCapture() {
        voiceMicEnabled = false;
        if (voiceCaptureThread != null) {
            voiceCaptureThread.interrupt();
            voiceCaptureThread = null;
        }
    }

    private void releaseVoiceTrack() {
        synchronized (voiceTrackLock) {
            if (voiceAudioTrack != null) {
                try { voiceAudioTrack.pause(); } catch (Exception ignored) {}
                try { voiceAudioTrack.flush(); } catch (Exception ignored) {}
                try { voiceAudioTrack.release(); } catch (Exception ignored) {}
                voiceAudioTrack = null;
            }
        }
    }

    private void playVoicePacket(byte[] packet) {
        if (packet.length < 8) return;
        short[] pcm = decodeVoicePacket(packet);
        if (pcm.length == 0) return;

        if (voiceSpeakerEnabled) {
            for (int i = 0; i < pcm.length; i++) {
                int boosted = (pcm[i] * 3) / 2; // 1.5x loudspeaker clarity gain
                if (boosted > 32767) boosted = 32767;
                else if (boosted < -32768) boosted = -32768;
                pcm[i] = (short) boosted;
            }
        }

        synchronized (voiceTrackLock) {
            try {
                if (voiceAudioTrack == null) {
                    applyVoiceAudioRouting(voiceSpeakerEnabled);
                    int minOut = AudioTrack.getMinBufferSize(
                        VOICE_SAMPLE_RATE,
                        AudioFormat.CHANNEL_OUT_MONO,
                        AudioFormat.ENCODING_PCM_16BIT
                    );
                    int bufSize = Math.max(minOut * 2, VOICE_FRAME_SAMPLES * 6);
                    AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build();
                    AudioFormat fmt = new AudioFormat.Builder()
                        .setSampleRate(VOICE_SAMPLE_RATE)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .build();
                    voiceAudioTrack = new AudioTrack.Builder()
                        .setAudioAttributes(attrs)
                        .setAudioFormat(fmt)
                        .setBufferSizeInBytes(bufSize)
                        .setTransferMode(AudioTrack.MODE_STREAM)
                        .build();
                    voiceAudioTrack.setVolume(AudioTrack.getMaxVolume());
                }
                if (voiceAudioTrack.getPlayState() != AudioTrack.PLAYSTATE_PLAYING) {
                    voiceAudioTrack.play();
                }
                voiceAudioTrack.write(pcm, 0, pcm.length);
            } catch (Exception e) {
                Log.w(TAG, "Voice playback error", e);
                releaseVoiceTrack();
            }
        }
    }

    private static byte[] encodeVoicePacket(short[] pcm, int[] state) {
        int n = pcm.length;
        byte[] out = new byte[6 + (n + 1) / 2];
        int prevSample = state[0];
        int stepIndex = state[1];

        out[0] = VOICE_MAGIC_0;
        out[1] = VOICE_MAGIC_1;
        out[2] = 0;
        out[3] = (byte) (prevSample & 0xFF);
        out[4] = (byte) ((prevSample >> 8) & 0xFF);
        out[5] = (byte) (stepIndex & 0xFF);

        for (int i = 0; i < n; i++) {
            int step = IMA_STEP_TABLE[stepIndex];
            int diff = pcm[i] - prevSample;
            int nibble = 0;
            if (diff < 0) {
                nibble = 8;
                diff = -diff;
            }
            int vpdiff = step >> 3;
            if (diff >= step) {
                nibble |= 4;
                diff -= step;
                vpdiff += step;
            }
            step >>= 1;
            if (diff >= step) {
                nibble |= 2;
                diff -= step;
                vpdiff += step;
            }
            step >>= 1;
            if (diff >= step) {
                nibble |= 1;
                vpdiff += step;
            }

            if ((nibble & 8) != 0) prevSample -= vpdiff;
            else prevSample += vpdiff;
            if (prevSample > 32767) prevSample = 32767;
            else if (prevSample < -32768) prevSample = -32768;

            stepIndex += IMA_INDEX_TABLE[nibble];
            if (stepIndex < 0) stepIndex = 0;
            else if (stepIndex > 88) stepIndex = 88;

            int bytePos = 6 + (i >> 1);
            if ((i & 1) == 0) {
                out[bytePos] = (byte) (nibble & 0x0F);
            } else {
                out[bytePos] |= (byte) ((nibble & 0x0F) << 4);
            }
        }
        state[0] = prevSample;
        state[1] = stepIndex;
        return out;
    }

    private static short[] decodeVoicePacket(byte[] packet) {
        int payloadBytes = packet.length - 6;
        int n = payloadBytes * 2;
        short[] pcm = new short[n];
        int prevSample = (short) ((packet[3] & 0xFF) | ((packet[4] & 0xFF) << 8));
        int stepIndex = packet[5] & 0xFF;
        if (stepIndex < 0) stepIndex = 0;
        else if (stepIndex > 88) stepIndex = 88;

        for (int i = 0; i < n; i++) {
            int b = packet[6 + (i >> 1)] & 0xFF;
            int nibble = (i & 1) == 0 ? (b & 0x0F) : ((b >> 4) & 0x0F);
            int step = IMA_STEP_TABLE[stepIndex];
            int vpdiff = step >> 3;
            if ((nibble & 4) != 0) vpdiff += step;
            if ((nibble & 2) != 0) vpdiff += step >> 1;
            if ((nibble & 1) != 0) vpdiff += step >> 2;

            if ((nibble & 8) != 0) prevSample -= vpdiff;
            else prevSample += vpdiff;
            if (prevSample > 32767) prevSample = 32767;
            else if (prevSample < -32768) prevSample = -32768;

            stepIndex += IMA_INDEX_TABLE[nibble];
            if (stepIndex < 0) stepIndex = 0;
            else if (stepIndex > 88) stepIndex = 88;

            pcm[i] = (short) prevSample;
        }
        return pcm;
    }

    @PluginMethod
    public void stopAll(PluginCall call) {
        stopAllInternal();
        call.resolve();
    }

    private void stopAllInternal() {
        stopVoiceCapture();
        releaseVoiceTrack();
        restoreNormalAudioRouting();
        voiceSpeakerEnabled = true;
        actingAsHost = false;
        if (connectionsClient != null) {
            try {
                if (isAdvertising) connectionsClient.stopAdvertising();
                if (isDiscovering) connectionsClient.stopDiscovery();
                connectionsClient.stopAllEndpoints();
            } catch (Exception e) {
                Log.w(TAG, "stopAllInternal error", e);
            }
        }
        isAdvertising = false;
        isDiscovering = false;
        synchronized (connectedEndpoints) {
            connectedEndpoints.clear();
        }
        endpointNames.clear();
        endpointIncoming.clear();
    }

    private final EndpointDiscoveryCallback endpointDiscoveryCallback =
        new EndpointDiscoveryCallback() {
            @Override
            public void onEndpointFound(@NonNull String endpointId, @NonNull DiscoveredEndpointInfo info) {
                JSObject data = new JSObject();
                data.put("endpointId", endpointId);
                data.put("endpointName", info.getEndpointName());
                data.put("serviceId", info.getServiceId());
                notifyListeners("endpointFound", data);
            }

            @Override
            public void onEndpointLost(@NonNull String endpointId) {
                JSObject data = new JSObject();
                data.put("endpointId", endpointId);
                notifyListeners("endpointLost", data);
            }
        };

    private final ConnectionLifecycleCallback connectionLifecycleCallback =
        new ConnectionLifecycleCallback() {
            @Override
            public void onConnectionInitiated(@NonNull String endpointId, @NonNull ConnectionInfo info) {
                endpointNames.put(endpointId, info.getEndpointName());
                endpointIncoming.put(endpointId, info.isIncomingConnection());
                getClient().acceptConnection(endpointId, payloadCallback);
            }

            @Override
            public void onConnectionResult(@NonNull String endpointId, @NonNull ConnectionResolution result) {
                int statusCode = result.getStatus().getStatusCode();
                if (result.getStatus().isSuccess()) {
                    synchronized (connectedEndpoints) {
                        connectedEndpoints.add(endpointId);
                    }
                    String peerName = endpointNames.containsKey(endpointId) ? endpointNames.get(endpointId) : "Player";
                    JSObject data = new JSObject();
                    data.put("endpointId", endpointId);
                    data.put("endpointName", peerName);
                    data.put("isIncoming", Boolean.TRUE.equals(endpointIncoming.get(endpointId)));
                    notifyListeners("endpointConnected", data);
                } else {
                    synchronized (connectedEndpoints) {
                        connectedEndpoints.remove(endpointId);
                    }
                    String msg = statusCode == ConnectionsStatusCodes.STATUS_CONNECTION_REJECTED
                        ? "Connection rejected by host."
                        : "Failed to connect to nearby device (code " + statusCode + ").";
                    JSObject data = new JSObject();
                    data.put("endpointId", endpointId);
                    data.put("statusCode", statusCode);
                    data.put("message", msg);
                    notifyListeners("connectionFailed", data);
                }
            }

            @Override
            public void onDisconnected(@NonNull String endpointId) {
                synchronized (connectedEndpoints) {
                    connectedEndpoints.remove(endpointId);
                }
                endpointNames.remove(endpointId);
                endpointIncoming.remove(endpointId);
                JSObject data = new JSObject();
                data.put("endpointId", endpointId);
                notifyListeners("endpointDisconnected", data);
            }
        };

    private final PayloadCallback payloadCallback =
        new PayloadCallback() {
            @Override
            public void onPayloadReceived(@NonNull String endpointId, @NonNull Payload payload) {
                if (payload.getType() == Payload.Type.BYTES) {
                    byte[] bytes = payload.asBytes();
                    if (bytes == null) return;

                    // Intercept live voice packets ("VC" magic header) without hitting JS bridge
                    if (bytes.length >= 8 && bytes[0] == VOICE_MAGIC_0 && bytes[1] == VOICE_MAGIC_1) {
                        if (actingAsHost) {
                            List<String> relayTargets = new ArrayList<>();
                            synchronized (connectedEndpoints) {
                                for (String peerId : connectedEndpoints) {
                                    if (!peerId.equals(endpointId)) {
                                        relayTargets.add(peerId);
                                    }
                                }
                            }
                            if (!relayTargets.isEmpty()) {
                                getClient().sendPayload(relayTargets, Payload.fromBytes(bytes));
                            }
                        }
                        final byte[] copy = bytes.clone();
                        voicePlayExecutor.execute(() -> playVoicePacket(copy));
                        return;
                    }

                    String json = new String(bytes, StandardCharsets.UTF_8);
                    JSObject data = new JSObject();
                    data.put("endpointId", endpointId);
                    data.put("data", json);
                    notifyListeners("payloadReceived", data);
                }
            }

            @Override
            public void onPayloadTransferUpdate(@NonNull String endpointId, @NonNull PayloadTransferUpdate update) {
                // Byte payloads arrive in a single chunk
            }
        };
}
