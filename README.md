# adb2mqtt

`adb2mqtt` is a generic MQTT bridge for ADB-over-IP devices. It publishes raw
Android device state under `home/adb/{label}/...` and translates MQTT commands
back into ADB calls.

The bridge owns a local `adb` server inside the container. The Docker image is
based on `node:22-alpine` and installs Alpine `android-tools`, which provides
the official `adb` binary. The current local `adb2mqtt:local` build is
238,578,701 bytes, about 227.5 MiB; release PRs must record the image size
they build.

## Quick Start

Image:

```text
ghcr.io/alsak0de/adb2mqtt:latest
```

Run with Docker:

```sh
docker volume create adb2mqtt-keys

docker run -d \
  --name adb2mqtt \
  --restart unless-stopped \
  -e ADB_HOSTS='firetv@192.168.86.192:5555' \
  -e MQTT_URL='mqtt://192.168.86.10:1883' \
  -v adb2mqtt-keys:/root/.android \
  ghcr.io/alsak0de/adb2mqtt:latest
```

Run with Compose:

```yaml
services:
  adb2mqtt:
    image: ghcr.io/alsak0de/adb2mqtt:latest
    container_name: adb2mqtt
    restart: unless-stopped
    environment:
      ADB_HOSTS: firetv@192.168.86.192:5555
      MQTT_URL: mqtt://mqtt:1883
    volumes:
      - adb2mqtt-keys:/root/.android

volumes:
  adb2mqtt-keys:
```

Persist `/root/.android`. Those keys are the bridge identity; changing them
forces every Android device to show the ADB authorization prompt again.

## Adding A Device

1. Enable ADB debugging on the device.
2. Put the device on the same LAN as the bridge.
3. Enable ADB over TCP/IP.
4. Add it to `ADB_HOSTS`.
5. Start or restart `adb2mqtt`.
6. Accept the "Allow USB debugging?" prompt on the device the first time it
   connects.

`ADB_HOSTS` is a comma-separated list:

```sh
ADB_HOSTS=firetv@192.168.86.192:5555,kiosk@192.168.86.193:5555
```

The part before `@` is the MQTT label. The examples above publish under:

```text
home/adb/firetv/...
home/adb/kiosk/...
```

If no label is provided, the `host:port` string is sanitized into one. Labels
are lowercased, limited to `[a-z0-9-]`, and truncated to 32 characters. The
bridge refuses to start if two configured devices produce the same label.

### Fire TV / Fire OS

On most Fire TV devices:

1. Enable developer options.
2. Enable ADB debugging.
3. Enable network debugging if available.
4. Use port `5555`.

Example:

```sh
ADB_HOSTS=firetv@192.168.86.192:5555
```

Fire TV supports the normal bridge feature set: key events, launches,
foreground package/activity, screen state, and media-session polling. Some
apps expose rich media metadata, some expose only package/state, and some
expose nothing.

### Android TV / Google TV / Shield

These devices usually work like Fire TV once network debugging is enabled.
Use `host:5555` unless the device shows a different port.

Expected support: key events, app launch/stop, foreground state, screen state,
and media-session metadata when the current app exposes it.

### Phones And Tablets

Phones and tablets often require a USB step before TCP/IP ADB is reachable:

```sh
adb tcpip 5555
adb connect DEVICE_IP:5555
```

After that, add the device to `ADB_HOSTS`. If the device reboots or disables
wireless debugging, you may need to repeat the USB setup. Battery topics are
more useful on these devices than on TV sticks.

### Kiosks And Generic Android Devices

Any Android device reachable by ADB over IP can be configured. Capabilities
depend on the Android build:

- `cmd/key`, `cmd/text`, `cmd/launch`, `cmd/stop`: broadly supported.
- `foreground-package` / `foreground-activity`: depends on dumpsys output.
- `media-session`: depends on app and OS media-session support.
- `network` / `battery`: optional and Android-version dependent.
- `cmd/install`, `cmd/uninstall`, `cmd/clear`: available only when
  `ADB_ALLOW_APP_MGMT=true`.
- `cmd/shell`: available only when `ADB_ALLOW_SHELL=true`.
- `cmd/reboot`: available only when `ADB_ALLOW_REBOOT=true`.

## What You Can Do

Commands are published under `home/adb/{label}/cmd/...`.

Common examples:

```sh
mosquitto_pub -t home/adb/firetv/cmd/key -m HOME
mosquitto_pub -t home/adb/firetv/cmd/key -m KEYCODE_HOME
mosquitto_pub -t home/adb/firetv/cmd/key-batch -m '{"keys":["HOME","DOWN","OK"],"delay_ms":250}'
mosquitto_pub -t home/adb/firetv/cmd/launch -m com.netflix.ninja
mosquitto_pub -t home/adb/firetv/cmd/sleep -m false
```

Request/response commands include a `request_id` and reply on
`home/adb/{label}/response/{request_id}`:

```sh
mosquitto_pub -t home/adb/firetv/cmd/get-info -m '{"request_id":"info-1"}'
mosquitto_sub -t home/adb/firetv/response/info-1
```

State topics are retained, so subscribers can read the last known value:

```text
home/adb/{label}/availability
home/adb/{label}/state
home/adb/{label}/info
home/adb/{label}/screen
home/adb/{label}/awake
home/adb/{label}/foreground-package
home/adb/{label}/foreground-activity
home/adb/{label}/media-session
```

## Key Names

Friendly names accepted by `cmd/key`: `HOME`, `BACK`, `OK`, `PLAY_PAUSE`,
`NEXT`, `PREV`, `UP`, `DOWN`, `LEFT`, `RIGHT`, `VOLUME_UP`, `VOLUME_DOWN`,
`MUTE`, `POWER`, `SLEEP`, `WAKEUP`. Raw `KEYCODE_*` constants are accepted too.

## Security Defaults

`ADB_ALLOW_SHELL=false`, `ADB_ALLOW_APP_MGMT=false`, and
`ADB_ALLOW_REBOOT=false` by default. MQTT broker ACLs are the authorization
boundary for command topics.

See [SECURITY.md](SECURITY.md) for the full threat model and how to report a
vulnerability.

## Development

```sh
npm install
npm test
npm run lint
```

## License

MIT — see [LICENSE](LICENSE).
