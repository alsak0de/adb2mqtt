# Security Policy

## Reporting a vulnerability

Please report security issues privately through GitHub: open the repository's
**Security** tab and choose **Report a vulnerability**. Do not open a public
issue for anything exploitable.

## Supported versions

The `main` branch and the most recent published image tag receive fixes.

## Security model

`adb2mqtt` holds an ADB identity that is trusted by every configured device.
Anyone who can publish to its command topics can act on those devices, so the
threat model is worth stating plainly.

- **The MQTT broker is the authorization boundary.** The bridge does not
  authenticate individual publishers; it executes what arrives on
  `home/adb/{label}/cmd/...`. Use broker authentication and ACLs, and do not
  expose the broker to the internet.
- **Dangerous verbs are opt-in.** `ADB_ALLOW_SHELL`, `ADB_ALLOW_APP_MGMT` and
  `ADB_ALLOW_REBOOT` all default to `false`. Enabling `ADB_ALLOW_SHELL=true`
  grants arbitrary shell execution on every configured device to anyone who can
  publish to the broker. Enable it deliberately, and only on a trusted LAN.
- **Callers must sanitise shell input.** When `ADB_ALLOW_SHELL` is enabled, any
  automation that interpolates user- or network-supplied values (URLs, titles,
  search terms) into a `cmd/shell` command is responsible for validating them
  first. Reject quotes and whitespace unless you have a reason not to.
- **`ADB_KEY_DIR` is a secret.** The contents of `/root/.android` are the
  bridge's identity. Whoever holds those keys can connect to devices that have
  authorized them. Back the volume up as you would a private key, and revoke
  authorizations on the devices (Developer options → Revoke USB debugging
  authorizations) if it leaks.
- **Retained commands are ignored by default.** `MQTT_IGNORE_RETAINED_COMMANDS`
  defaults to `true` so a reconnecting bridge does not replay stale commands.
  Leave it enabled unless you fully control every publisher.
- **Logs.** The bridge is expected not to log credentials; if you find secrets
  in log output, report it as a vulnerability.
