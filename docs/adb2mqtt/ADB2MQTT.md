# ADB2MQTT

See [PROTOCOL.md](./PROTOCOL.md) for the MQTT topic contract and
[ADB2MQTT_CONSUMER_NOTES.md](./ADB2MQTT_CONSUMER_NOTES.md) for production
lessons.

## Adding Devices

Configure devices with `ADB_HOSTS`:

```sh
ADB_HOSTS=firetv@192.168.86.192:5555,kiosk@192.168.86.193:5555
```

Each entry is `[label@]host:port`. The label becomes the MQTT subtree:

```text
home/adb/firetv/...
home/adb/kiosk/...
```

Enable ADB debugging on the Android device, make ADB-over-IP reachable, start
the bridge, then accept the first-connect authorization prompt on the device.
Persist `/root/.android` so the device continues trusting the bridge after
container restarts.

## Device Capability Matrix

| Device type | Expected support | Notes |
|---|---|---|
| Fire TV / Fire OS | Keys, text, launch/stop, foreground state, screen state, media-session polling | App metadata quality varies. HDMI-CEC may cascade power/sleep keys. |
| Android TV / Google TV / Shield | Keys, text, launch/stop, foreground state, screen state, media-session polling | Usually uses port `5555`; wireless debugging setup varies by Android version. |
| Phones / tablets | Keys, text, launch/stop, foreground state, screen state, battery, media-session polling | Often needs `adb tcpip 5555` over USB before network ADB works. |
| Kiosks / generic Android | Depends on Android build | Dumpsys formats and available services vary; unsupported fields publish `null` or are omitted where documented optional. |

Gated commands:

- `cmd/shell`: requires `ADB_ALLOW_SHELL=true`.
- `cmd/install`, `cmd/uninstall`, `cmd/clear`: require
  `ADB_ALLOW_APP_MGMT=true`.
- `cmd/reboot`: requires `ADB_ALLOW_REBOOT=true`.

## Real-Device Validation

Before tagging `v1.0.0`, validate with a Fire TV and a second Android device:

- A1: two-device topology publishes independent state.
- A4: revoking authorization produces `state=unauthorized`.
- A9: Netflix publishes non-null title metadata and playing/paused state.
- A10: Movistar+ publishes package/state with null metadata, not `{}`.
