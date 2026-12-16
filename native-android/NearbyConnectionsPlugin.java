package com.royalludo3d.app;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.LocationManager;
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
        )
    }
)
public class NearbyConnectionsPlugin extends Plugin {
    private static final String TAG = "NearbyLudoPlugin";
    private static final String DEFAULT_SERVICE_ID = "com.royalludo3d.app.NEARBY_LUDO";
    private static final Strategy STRATEGY = Strategy.P2P_STAR;

    private ConnectionsClient connectionsClient;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Set<String> connectedEndpoints = new HashSet<>();
    private final Map<String, String> endpointNames = new HashMap<>();
    private final Map<String, Boolean> endpointIncoming = new HashMap<>();
    private boolean isAdvertising = false;
    private boolean isDiscovering = false;
    private String pendingAction = null; // "advertise" | "discover"

    @Override
    public void load() {
        super.load();
        Context ctx = getActivity() != null ? getActivity() : getContext();
        connectionsClient = Nearby.getConnectionsClient(ctx);
    }

    @Override
    protected void handleOnDestroy() {
        stopAllInternal();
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
    public void stopAll(PluginCall call) {
        stopAllInternal();
        call.resolve();
    }

    private void stopAllInternal() {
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
        connectedEndpoints.clear();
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
                    connectedEndpoints.add(endpointId);
                    String peerName = endpointNames.containsKey(endpointId) ? endpointNames.get(endpointId) : "Player";
                    JSObject data = new JSObject();
                    data.put("endpointId", endpointId);
                    data.put("endpointName", peerName);
                    data.put("isIncoming", Boolean.TRUE.equals(endpointIncoming.get(endpointId)));
                    notifyListeners("endpointConnected", data);
                } else {
                    connectedEndpoints.remove(endpointId);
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
                connectedEndpoints.remove(endpointId);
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
                    if (bytes != null) {
                        String json = new String(bytes, StandardCharsets.UTF_8);
                        JSObject data = new JSObject();
                        data.put("endpointId", endpointId);
                        data.put("data", json);
                        notifyListeners("payloadReceived", data);
                    }
                }
            }

            @Override
            public void onPayloadTransferUpdate(@NonNull String endpointId, @NonNull PayloadTransferUpdate update) {
                // Byte payloads arrive in a single chunk
            }
        };
}
