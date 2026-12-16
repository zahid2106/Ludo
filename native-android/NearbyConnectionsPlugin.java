package com.royalludo3d.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.text.TextUtils;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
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
            strings = { Manifest.permission.ACCESS_FINE_LOCATION }
        )
    }
)
public class NearbyConnectionsPlugin extends Plugin {
    private static final String TAG = "NearbyLudoPlugin";
    private static final String DEFAULT_SERVICE_ID = "com.royalludo3d.app.NEARBY_LUDO";
    private static final Strategy STRATEGY = Strategy.P2P_STAR;

    private ConnectionsClient connectionsClient;
    private final Set<String> connectedEndpoints = new HashSet<>();
    private final Map<String, String> endpointNames = new HashMap<>();
    private final Map<String, Boolean> endpointIncoming = new HashMap<>();

    @Override
    public void load() {
        super.load();
        connectionsClient = Nearby.getConnectionsClient(getContext());
    }

    @Override
    protected void handleOnDestroy() {
        stopAllInternal();
        super.handleOnDestroy();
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
            if (!isPermGranted(Manifest.permission.ACCESS_FINE_LOCATION)) aliases.add("location");
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (!isPermGranted(Manifest.permission.BLUETOOTH_SCAN)) aliases.add("bluetoothScan");
            if (!isPermGranted(Manifest.permission.BLUETOOTH_ADVERTISE)) aliases.add("bluetoothAdvertise");
            if (!isPermGranted(Manifest.permission.BLUETOOTH_CONNECT)) aliases.add("bluetoothConnect");
            if (!isPermGranted(Manifest.permission.ACCESS_FINE_LOCATION)) aliases.add("location");
        } else {
            if (!isPermGranted(Manifest.permission.ACCESS_FINE_LOCATION)) aliases.add("location");
        }
        return aliases.toArray(new String[0]);
    }

    private boolean isPermGranted(String permission) {
        return ContextCompat.checkSelfPermission(getContext(), permission) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasWifiStatePermission() {
        return isPermGranted(Manifest.permission.ACCESS_WIFI_STATE);
    }

    private List<String> getDeniedLabels() {
        List<String> denied = new ArrayList<>();
        for (String perm : getRequiredPermissionStrings()) {
            if (!isPermGranted(perm)) {
                if (Manifest.permission.NEARBY_WIFI_DEVICES.equals(perm)) denied.add("Nearby Wi-Fi Devices");
                else if (Manifest.permission.BLUETOOTH_SCAN.equals(perm)) denied.add("Bluetooth Scan");
                else if (Manifest.permission.BLUETOOTH_ADVERTISE.equals(perm)) denied.add("Bluetooth Advertise");
                else if (Manifest.permission.BLUETOOTH_CONNECT.equals(perm)) denied.add("Bluetooth Connect");
                else if (Manifest.permission.ACCESS_FINE_LOCATION.equals(perm)) denied.add("Precise Location");
                else denied.add(perm);
            }
        }
        if (!hasWifiStatePermission()) {
            denied.add("Wi-Fi State");
        }
        return denied;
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
                "Permission denied (" + TextUtils.join(", ", denied) + "). Please allow Nearby Devices, Bluetooth, and Location in Android Settings to play offline without internet."
            );
        }
        call.resolve(ret);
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
            } else if (code == 8007 || code == 8010 || code == 8011) {
                return "Turn ON both Wi-Fi and Bluetooth on your phone to discover or host nearby rooms.";
            } else if (code == 8012) {
                return "Connection rejected or room closed by host.";
            } else if (code == 8030 || code == 8031 || code == 8032 || code == 8033 || code == 8034 || code == 8036) {
                return "Required Nearby, Bluetooth, or Location permission was denied. Enable them in Settings.";
            }
        }
        String msg = e.getMessage();
        return (msg != null && !msg.isEmpty()) ? msg : fallback;
    }

    @PluginMethod
    public void startAdvertising(PluginCall call) {
        String endpointName = call.getString("endpointName", "Player");
        String serviceId = call.getString("serviceId", DEFAULT_SERVICE_ID);

        if (!getDeniedLabels().isEmpty()) {
            call.reject("Missing required Nearby permissions.");
            return;
        }

        connectionsClient.stopAdvertising();
        AdvertisingOptions options = new AdvertisingOptions.Builder()
            .setStrategy(STRATEGY)
            .build();

        connectionsClient
            .startAdvertising(endpointName, serviceId, connectionLifecycleCallback, options)
            .addOnSuccessListener(unused -> {
                JSObject ret = new JSObject();
                ret.put("advertising", true);
                call.resolve(ret);
            })
            .addOnFailureListener(e -> {
                Log.e(TAG, "startAdvertising failed", e);
                call.reject(formatNearbyError(e, "Failed to start advertising room."));
            });
    }

    @PluginMethod
    public void stopAdvertising(PluginCall call) {
        connectionsClient.stopAdvertising();
        call.resolve();
    }

    @PluginMethod
    public void startDiscovery(PluginCall call) {
        String serviceId = call.getString("serviceId", DEFAULT_SERVICE_ID);

        if (!getDeniedLabels().isEmpty()) {
            call.reject("Missing required Nearby permissions.");
            return;
        }

        connectionsClient.stopDiscovery();
        DiscoveryOptions options = new DiscoveryOptions.Builder()
            .setStrategy(STRATEGY)
            .build();

        connectionsClient
            .startDiscovery(serviceId, endpointDiscoveryCallback, options)
            .addOnSuccessListener(unused -> {
                JSObject ret = new JSObject();
                ret.put("discovering", true);
                call.resolve(ret);
            })
            .addOnFailureListener(e -> {
                Log.e(TAG, "startDiscovery failed", e);
                call.reject(formatNearbyError(e, "Failed to search for nearby rooms."));
            });
    }

    @PluginMethod
    public void stopDiscovery(PluginCall call) {
        connectionsClient.stopDiscovery();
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

        connectionsClient
            .requestConnection(endpointName, endpointId, connectionLifecycleCallback)
            .addOnSuccessListener(unused -> call.resolve())
            .addOnFailureListener(e -> {
                Log.e(TAG, "requestConnection failed", e);
                call.reject(formatNearbyError(e, "Could not connect to host room."));
            });
    }

    @PluginMethod
    public void disconnectFromEndpoint(PluginCall call) {
        String endpointId = call.getString("endpointId");
        if (endpointId != null && !endpointId.isEmpty()) {
            connectionsClient.disconnectFromEndpoint(endpointId);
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
        connectionsClient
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
        connectionsClient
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
                connectionsClient.stopAdvertising();
                connectionsClient.stopDiscovery();
                connectionsClient.stopAllEndpoints();
            } catch (Exception e) {
                Log.w(TAG, "stopAllInternal error", e);
            }
        }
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
                connectionsClient.acceptConnection(endpointId, payloadCallback);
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
