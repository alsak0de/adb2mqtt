# adb2mqtt — Requirements & Design Principles

> **Brief for the coder.** Build a generic MQTT bridge for ADB-over-IP devices.
> Same architectural shape as `alsak0de/marantz-denon-mqtt` (which ships
> `telnet2mqtt` and `heos2mqtt`). This document is self-contained — read it
> end-to-end before starting.

---

## 1. Mission

`adb2mqtt` is a **protocol bridge**. It exposes the ADB-over-IP control surface
of one or more Android devices as MQTT topics, and nothing more.

It is not a "Fire TV bridge". It is not a "smart TV monitor". It is not a media
metadata enricher. It is the ADB equivalent of `telnet2mqtt`: a thin, opinionated,
durable transport layer that publishes raw device state to MQTT and translates
MQTT commands back to ADB calls.

A consumer (in our case Node-RED on the asl-mini host) is responsible for the
*semantic* layer: which app-package maps to which streaming service, how to
look up cover art on TMDB, how to disambiguate movie vs. episode, etc. That
work does not belong in this bridge.

### Why the pattern matters

We previously had a single container called `firetv-monitor` that did all of
this in one place — ADB transport + Netflix/Prime/HBO package recognition +
TMDB lookups + Groq title parsing. That smashed three layers together and made
every change a full-stack change. Splitting transport from semantics gives us:

- A bridge that works for any ADB-over-IP device, not just Fire TV (Shield,
  Chromecast with Google TV, generic Android TV, Android tablet in dev mode,
  phone in USB-debug-then-tcpip mode).
- A bridge that other people would actually adopt, because it's protocol-pure.
- A clean blast radius: ADB library bug → patch the bridge; Netflix renames
  its package → patch the consumer; TMDB API changes → patch the consumer.

## 2. Non-goals

**Do not implement any of the following.** They belong in the consumer layer:

- TMDB / IMDb / OMDb / TVDB lookups
- Spotify / cover-art enrichment
- App-package-to-service mapping (`com.netflix.ninja` → "Netflix")
- Title / episode parsing from media-session metadata (Groq or otherwise)
- Movie vs. episode disambiguation
- "What's currently playing" composition across devices
- Anything Fire TV-specific (per-device quirks may exist but the bridge must
  not hard-code them; expose enough raw state that the consumer can deal)

**Also out of scope (do not invent):**

- Auto-discovery of ADB devices via mDNS / Bonjour. Hosts are configured
  explicitly via env var.
- Wakeup-on-LAN.
- A web UI.
- Configurable topic prefixes. Use `home/adb/...`, period — matches
  `home/marantz/...` and `home/heos/...`.
- Authentication on the MQTT command path beyond what the broker provides.

## 3. Architectural principles

### 3.1 Mirror the existing bridges

Treat `telnet2mqtt` and `heos2mqtt` as the reference for behaviour and topic
shape. Same:

- Single docker image, one entrypoint per bridge (`bin/adb2mqtt.mjs`).
- Single persistent connection per protocol target (here: one ADB client per
  configured host).
- State topics retained; command topics not retained.
- `home/{namespace}/availability` LWT.
- `home/{namespace}/event/raw` for protocol-level tracing (NOT retained).
- `home/{namespace}/event/error` for failures (NOT retained).
- Graceful-shutdown beacon: publish `availability=offline` on `SIGTERM` /
  `SIGINT` before closing the MQTT connection (do not rely on LWT for clean
  stops).
- Re-publish full state after any reconnect (broker or device side).

### 3.2 One bridge, many devices

ADB-over-IP supports many target devices simultaneously. The bridge MUST
handle multiple hosts in a single process, each with its own connection
lifecycle, its own polling timers, and its own topic subtree. Adding a
second device must not require a second container.

### 3.3 Friendly aliases

Hosts are addressed in topics by a human-readable label, not by IP. The
operator declares the label in config:

```
ADB_HOSTS=firetv@192.168.86.192:5555,kiosk@192.168.86.193:5555
```

Topics become `home/adb/firetv/*` and `home/adb/kiosk/*`. If no label is
provided, the host:port string is sanitised and used as the label. Labels
must be unique within a deployment.

Allowed label characters after sanitisation are `[a-z0-9-]`. Sanitise by:
lowercase, replace any run of disallowed characters with a single `-`, strip
leading/trailing `-`, then truncate to 32 characters. Refuse to start if any
two configured hosts produce the same post-sanitisation label, even if their
raw inputs differ. The error must name both colliding raw inputs. An empty
label after sanitisation is also a startup error.

### 3.4 Polling, but minimal

ADB does not push events. The bridge polls. Cadence is configurable
per-metric with sane defaults. State topics are published only when the value
actually changes (no broker churn from idle polling).

### 3.5 Don't shell out

Use a real Node.js ADB library for device operations, not
`child_process.exec('adb ...')`. The strongly recommended option is
`@devicefarmer/adbkit` — pure-JS, talks to the local `adb` server, mature, has
TypeScript types, multi-host ready. If you choose differently, justify it in
the PR description.

The image MUST include the official `adb` binary (`apk add android-tools` on
Alpine, or `apt install android-tools-adb` on Debian slim). The bridge owns
the local `adb` server lifecycle: at startup it connects to or spawns a local
server via adbkit; if adbkit's auto-bootstrap is unreliable, launch
`adb start-server` as a monitored child process. Operators must not be
required to run an external `adb` server. The PR must document the chosen base
image and resulting image size.

## 4. Configuration

All configuration is via environment variables. Provide a working
`.env.example` and document each var inline.

| Variable | Default | Description |
|---|---:|---|
| `ADB_HOSTS` | required | Comma-separated list of `[label@]host:port` entries. Example: `firetv@192.168.86.192:5555,kiosk@192.168.86.193:5555`. |
| `ADB_SERVER_HOST` | `127.0.0.1` | Local `adb` server bind/connect host. The bridge owns this server inside the container. |
| `ADB_SERVER_PORT` | `5037` | ADB server port. |
| `ADB_KEY_DIR` | `/root/.android` | Where ADB keys live. **Must be persisted across container restarts** via a volume mount. |
| `MQTT_URL` | `mqtt://localhost:1883` | MQTT broker URL. |
| `MQTT_USERNAME` | (empty) | MQTT username. |
| `MQTT_PASSWORD` | (empty) | MQTT password. |
| `MQTT_PUBLISH_RAW` | `true` | Whether to publish raw ADB exchange events to `home/adb/{label}/event/raw`. |
| `MQTT_IGNORE_RETAINED_COMMANDS` | `true` | Skip retained messages arriving on `cmd/*` at startup (prevents stale commands from re-firing on bridge restart). |
| `ADB_POLL_FOREGROUND_MS` | `5000` | Polling interval for current foreground app / activity. |
| `ADB_POLL_MEDIA_MS` | `5000` | Polling interval for `dumpsys media_session`. |
| `ADB_POLL_SCREEN_MS` | `10000` | Polling interval for screen-on / awake / power state. |
| `ADB_RECONNECT_BACKOFF_MS` | `1000` | Initial reconnect delay. Doubles up to `ADB_RECONNECT_MAX_MS`. |
| `ADB_RECONNECT_MAX_MS` | `60000` | Max reconnect backoff. |
| `ADB_UNAUTHORIZED_BACKOFF_MS` | `30000` | Slow backoff when device reports `unauthorized` (don't spam the auth dialog). |
| `ADB_COMMAND_TIMEOUT_MS` | `5000` | Per-command timeout. |
| `ADB_ALLOW_SHELL` | `false` | Opt-in to the `cmd/shell` escape hatch. Keep off in shared deployments. |
| `ADB_ALLOW_APP_MGMT` | `false` | Opt-in to destructive app-management commands: `cmd/install`, `cmd/uninstall`, and `cmd/clear`. |
| `ADB_ALLOW_REBOOT` | `false` | Opt-in to `cmd/reboot`. Unintentional reboots interrupt the screen and break ADB-over-IP for roughly 30 seconds on most devices. |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error`, `silent`. |

## 5. State topics

All topics under `home/adb/{label}/` unless stated otherwise. Every state
topic is retained. Per the project convention, command topics are NOT
retained.

### 5.1 Per-host state

| Topic | Payload | Meaning |
|---|---|---|
| `home/adb/{label}/availability`     | `online` \| `offline` | Per-host availability. Published actively; flips to `offline` on graceful shutdown and on disconnect. |
| `home/adb/{label}/state`            | `connected` \| `disconnected` \| `unauthorized` \| `offline` | Connection state to that specific device. Distinct from MQTT bridge availability. |
| `home/adb/{label}/info`             | JSON: `{model, manufacturer, android_version, serial, ip, port}` | Static device identification, refreshed on reconnect. |
| `home/adb/{label}/screen`           | `on` \| `off` | Display power state (`dumpsys power | grep mScreenOn`). |
| `home/adb/{label}/awake`            | `true` \| `false` | Wake state (interactive). |
| `home/adb/{label}/foreground-package` | string — package only | Currently focused package. Always present when foreground state is known. |
| `home/adb/{label}/foreground-activity` | string \| `null` | Currently focused activity such as `com.netflix.ninja/.MainActivity`; `null` when unknown. |
| `home/adb/{label}/media-session`    | JSON or `{}` | `dumpsys media_session` output, parsed into a normalised shape (see §5.3). `{}` when no app exposes a session. |
| `home/adb/{label}/network`          | JSON: `{ip, wifi_ssid, ethernet}` | Network state when available. Optional — Android version dependent. |
| `home/adb/{label}/battery`          | JSON: `{level, status, plugged}` | Battery info. Optional — irrelevant for sticks; useful for tablets. |

### 5.2 Bridge-level (not per-host)

| Topic | Payload | Meaning |
|---|---|---|
| `home/adb/availability`             | `online` \| `offline` | **The LWT topic.** Flips to `offline` only if the bridge dies ungracefully. |
| `home/adb/hosts`                    | JSON array of `{label, host, port, state}` | Inventory of configured hosts and their current state. |
| `home/adb/event/raw`                | JSON (not retained) | Bridge-level events not tied to a single host (startup, MQTT reconnect, …). |
| `home/adb/event/error`              | JSON (not retained) | Bridge-level errors. |

### 5.3 Normalised media-session payload

`dumpsys media_session` is verbose and varies by Android version. The bridge
normalises it into a stable shape so consumers don't parse raw dumpsys
output:

```json
{
  "package": "com.netflix.ninja",
  "state":   "playing",                  // "playing" | "paused" | "stopped" | "buffering" | "unknown"
  "position_ms":  142000,                // null if unavailable
  "duration_ms":  5460000,               // null if unavailable
  "metadata": {
    "title":      "Blade Runner 2049",   // raw, no enrichment
    "artist":     null,
    "album":      null,
    "subtitle":   null,                  // when the app exposes it (TV episodes use this)
    "art_uri":    null                   // when the app exposes it
  },
  "actions": ["play","pause","skip_next","skip_prev","seek_to"]
}
```

When no app holds a media session, publish `{}`. When the session exists but
metadata is empty (Movistar+ does this), publish the package and state with
`metadata: {title: null, ...}`. **Never drop the message** — consumers need
to know there *is* a session even if it's metadata-empty.

## 6. Command topics

Per-host commands under `home/adb/{label}/cmd/...`. Not retained.

### 6.1 Key events

| Topic | Payload | Effect |
|---|---|---|
| `home/adb/{label}/cmd/key` | `HOME` \| `BACK` \| `OK` \| `PLAY_PAUSE` \| `NEXT` \| `PREV` \| `UP` \| `DOWN` \| `LEFT` \| `RIGHT` \| `VOLUME_UP` \| `VOLUME_DOWN` \| `MUTE` \| `POWER` \| `SLEEP` \| `WAKEUP` \| any `KEYCODE_*` | Send a single key event via `input keyevent`. |
| `home/adb/{label}/cmd/key-batch` | JSON array of keys, or `{"keys":[...],"delay_ms":250}` | Send keys in order. `delay_ms` is optional per batch and overrides the 100 ms default. |
| `home/adb/{label}/cmd/text` | string | Type text into the focused field via `input text`. |

Accept friendly names AND raw `KEYCODE_*` constants. Map the friendly names
to keycodes internally. Document the full friendly-name map in the README.

### 6.2 App control

| Topic | Payload | Effect |
|---|---|---|
| `home/adb/{label}/cmd/launch` | package or `package/.Activity` | Start an app via `monkey -p <pkg>` or `am start`. |
| `home/adb/{label}/cmd/stop`   | package | Force-stop an app. |
| `home/adb/{label}/cmd/clear`  | package | Clear app data (gated by `ADB_ALLOW_APP_MGMT`). |
| `home/adb/{label}/cmd/install`| URL or path | Install an APK (gated by `ADB_ALLOW_APP_MGMT`). |
| `home/adb/{label}/cmd/uninstall` | package | Uninstall (gated by `ADB_ALLOW_APP_MGMT`). |

### 6.3 Power / display

| Topic | Payload | Effect |
|---|---|---|
| `home/adb/{label}/cmd/sleep`  | `true` \| `false` | Sleep (`KEYCODE_SLEEP`) or wake (`KEYCODE_WAKEUP`) the device. |
| `home/adb/{label}/cmd/reboot` | (empty) \| `bootloader` \| `recovery` | Reboot the device (gated by `ADB_ALLOW_REBOOT`). |

### 6.4 Escape hatch

| Topic | Payload | Effect |
|---|---|---|
| `home/adb/{label}/cmd/shell` | string or `{"request_id":"x","command":"..."}` | Run arbitrary `adb shell` command. **Only enabled when `ADB_ALLOW_SHELL=true`.** Response published to `home/adb/{label}/response/{request_id}` (not retained) with `{request_id, exit_code, stdout, stderr}`. |

If `ADB_ALLOW_SHELL=false` and a shell command arrives, publish a refusal to
`home/adb/{label}/event/error` and log a warning. Do not silently drop.
If a shell command fails, publish both a `response/{request_id}` containing
the non-zero `exit_code` and `stderr`, and an `event/error` entry for
operations visibility.

### 6.5 Request / response for queries

Some operations are request/response (e.g., "what's the current foreground
activity right now?"). Follow the heos2mqtt pattern: client includes
`request_id` in the JSON payload; response is published to
`home/adb/{label}/response/{request_id}` (not retained). If no `request_id`,
the bridge generates one and logs it.

| Topic | Payload | Effect |
|---|---|---|
| `home/adb/{label}/cmd/get-foreground` | `{"request_id":"x"}` | Reply with current foreground package + activity. |
| `home/adb/{label}/cmd/get-media`      | `{"request_id":"x"}` | Reply with full media-session payload. |
| `home/adb/{label}/cmd/get-info`       | `{"request_id":"x"}` | Reply with device info. |

All request/response commands (`cmd/shell`, `cmd/get-foreground`,
`cmd/get-media`, `cmd/get-info`) reply on
`home/adb/{label}/response/{request_id}`. Do not publish alternate
request-specific result topics.

## 7. Behavioural requirements

Each requirement is numbered. PR descriptions should reference these by
number when claiming a behaviour is implemented.

### R1. Graceful shutdown beacon

On `SIGTERM` / `SIGINT`:
1. Publish `home/adb/availability=offline` (retained, QoS 1).
2. Publish `home/adb/{label}/availability=offline` for each configured host.
3. Wait for publish acks (or a 1-second timeout).
4. Disconnect from ADB devices.
5. Disconnect from MQTT.

Rationale: LWT only fires on ungraceful disconnect. Planned restarts and
deploys must still notify consumers.

### R2. LWT on ungraceful disconnect

Configure MQTT LWT for `home/adb/availability` to `offline` (retained).
Per-host LWTs are not possible (MQTT allows only one will message per
connection). Document this trade-off in the producer notes.

### R3. Reconnect with exponential backoff

If an ADB device drops:
1. Mark its state as `disconnected`, publish.
2. Mark its availability as `offline`, publish.
3. Wait `ADB_RECONNECT_BACKOFF_MS`, retry.
4. On failure, double the backoff, capped at `ADB_RECONNECT_MAX_MS`.
5. On success: publish `state=connected`, `availability=online`, immediately
   refresh all polled state, publish.

Reset backoff to the initial value on successful reconnect.

### R4. Unauthorized handling

If `adb connect` succeeds but the device reports `unauthorized` (auth not
accepted on the device side):
1. Publish `state=unauthorized` and `availability=online` (the bridge is up,
   only the device's user-side auth is missing).
2. Publish a clear error event explaining the situation.
3. Use the much slower `ADB_UNAUTHORIZED_BACKOFF_MS` (default 30s) to retry —
   each connect attempt re-shows the auth prompt on the TV, which is bad UX.

### R5. Re-register all polling on reconnect

When a device reconnects, all polling timers must be reset and an immediate
state refresh published. Stale retained state is worse than briefly empty
state.

### R6. Ignore retained commands on startup

When `MQTT_IGNORE_RETAINED_COMMANDS=true` (default), any message arriving on
`cmd/*` with `retain=true` flag at startup is dropped with a logged warning.
Otherwise a misconfigured retained command (someone published with `-r` by
mistake) would re-execute every time the bridge restarts. This is the
heos2mqtt convention; preserve it.

### R7. Publish only on change

Don't republish state topics every poll cycle. Compare new value to last
published value; publish only on change. Exception: after reconnect, publish
the full state once regardless (R5).

### R8. ADB key persistence

The `.android/adbkey` and `adbkey.pub` files MUST be persisted across
container restarts. Otherwise every restart re-pairs with the device,
re-shows the auth dialog, and locks out the bridge until a human accepts.
Document the required volume mount prominently in README and provide a
`compose.yml` example with the mount.

### R9. Multi-host isolation

A failure on one host (disconnect, unauthorized, crash) MUST NOT affect
other hosts. Each host has its own connection, its own polling timers, its
own error path. A failed connect to host A still lets host B publish state.

### R10. Per-command timeout

Every ADB call uses `ADB_COMMAND_TIMEOUT_MS` (default 5s). A hung ADB call
must not block operations indefinitely. If it times out, fail the queue head,
mark the host as `disconnected`, and trigger reconnect (R3).

### R11. Friendly-keycode mapping

The `cmd/key` accepts both friendly names (`HOME`, `PLAY_PAUSE`, `OK`) and
raw `KEYCODE_*` constants. Map friendly names to keycodes in a single
documented table inside the bridge. Unknown keys produce an error event,
not a silent drop.

### R12. Schema-stable media-session output

The normalised media-session shape (§5.3) is the bridge's stable contract.
Internal parsing of `dumpsys media_session` may need to handle multiple
Android versions (Fire OS 7/8, Android 11/12/13/14). Hide that drift from
consumers — if a field is unavailable, emit `null`, not the absence of the
field.

### R13. Don't publish secrets

Never log or publish:
- The contents of `adbkey` / `adbkey.pub`.
- MQTT credentials.
- Any token / API key the user may have set as an env var elsewhere.

Mask MQTT credentials in any error events that include the connection URL.

### R14. Single source of truth for device labels

If any two configured hosts produce the same post-sanitisation label, refuse
to start with a clear error naming both raw inputs. Labels are the public API;
collisions corrupt consumer state.

### R15. Per-host serialized ADB queue

Each configured host gets one FIFO queue. Within a host, commands and polls
share the queue: no concurrent ADB calls are allowed for a single host. Queues
for different hosts run independently. `ADB_COMMAND_TIMEOUT_MS` applies to
the head item in each queue; on timeout, fail that command, advance the queue,
and mark the host disconnected to trigger R3.

## 8. ADB-specific gotchas the bridge MUST handle

These are the ones we've already learned the hard way. Don't ship without
handling them.

### G1. First connect requires user authorisation

When a fresh device first sees the bridge, an "Allow USB debugging?" dialog
appears on screen. The user must accept it. Until then, `adb connect`
succeeds but every subsequent call returns `device unauthorized`. **R4**
handles this; the producer notes must explain the operator workflow.

### G2. `adb connect <host>` is idempotent but slow

Calling `connect` on an already-connected device returns instantly. Calling
it on a dead device blocks for up to ~10 seconds before timing out. Always
use `ADB_COMMAND_TIMEOUT_MS`.

### G3. Devices drop silently when they reboot or deep-sleep

Fire TV sticks in particular will silently break ADB-over-IP after a
firmware update or extended sleep. The bridge sees no event; the next ADB
call returns an error. R3 handles this; ensure the *detection* is robust
(don't wait for a poll cycle to fail — react on any ADB error).

### G4. `dumpsys media_session` schema varies

Same app version produces slightly different output on different Android
versions. Some apps (Movistar+, some Spanish TV apps) refuse to expose
media-session metadata at all. The normalised shape (§5.3) hides this:
emit `null` for missing fields, never crash on unexpected lines.

### G5. Key events are best-effort

Rapid sequences of key events can be dropped by Android. For `cmd/key-batch`,
default the inter-event delay to 100ms; document that very rapid input may
require larger gaps.

### G6. Some keys need the device awake

`KEYCODE_VOLUME_UP/DOWN` and app launches work on a sleeping device.
Navigation keys (`UP`, `DOWN`, `OK`, `BACK`) generally don't. Don't
automatically wake the device — surprising side effects. Document this and
let the consumer issue `cmd/sleep false` first if needed.

### G7. Single-owner adb server

The bridge owns the local `adb` server inside its container. Do not rely on,
share, or require an operator-managed external server. When the bridge starts,
it must ensure its server is running and reachable. If the server crashes, all
device connections die at once — handle as multiple simultaneous R3
reconnects without thundering-herd flooding the restarted server.

### G8. CEC cascades on power keys

`POWER` and `SLEEP` on Fire TV cascade via HDMI-CEC to the connected TV.
This is desired behaviour for our setup. Don't try to suppress it; just
document it in the producer notes so consumers know.

### G9. `am start` vs `monkey` for launching

`monkey -p <pkg>` is more reliable than `am start` for launching arbitrary
apps without knowing the activity. Use `monkey` for the package-only form
of `cmd/launch`; use `am start` for the `package/.Activity` form.

### G10. ADB keys are bridge-identity

If you regenerate the keys, the device re-prompts for auth. Persisting the
key dir (R8) is non-negotiable. Document this loudly.

## 9. Security

### S1. Command channel is unauthenticated at the bridge

Anyone who can publish to MQTT can run any whitelisted command. This is
acceptable because the MQTT broker is on the same trust boundary as the
bridge. **Document this prominently.** The bridge is not the right place
to add per-command auth — that's the broker's job.

### S2. `cmd/shell` is opt-in

Default `ADB_ALLOW_SHELL=false`. When disabled, shell commands are
explicitly refused, not silently dropped. Document the risk: a shell
escape hatch is full root-equivalent on most Android sticks.

### S3. Destructive app management is opt-in

Default `ADB_ALLOW_APP_MGMT=false`. APK install can come from arbitrary URLs,
and install / uninstall / clear all irreversibly mutate app state; treat them
as high-risk.

### S4. `cmd/reboot` is opt-in

Default `ADB_ALLOW_REBOOT=false`. An unintentional reboot interrupts whatever
is on screen and breaks ADB-over-IP for roughly 30 seconds on most devices.

### S5. No secrets in logs or events

Mask passwords / tokens in any error payload. Never include the contents
of `.android/adbkey*` in logs.

### S6. Network exposure

The bridge connects outbound to ADB devices on the LAN. It listens only on
MQTT (which is itself on the LAN). It MUST NOT expose any HTTP / TCP /
debug port.

## 10. Code quality

### Q1. Language and runtime

Node.js 22+, ES modules. Same baseline as the marantz-denon-mqtt repo.

### Q2. Library choice

Use `@devicefarmer/adbkit` (or equivalent mature pure-JS ADB library) for
device operations. Do not shell out to `adb` commands except to own the local
server lifecycle if adbkit cannot bootstrap it reliably. Justify any
alternative in the PR.

### Q3. Tests

Unit tests for:
- Topic routing (cmd → ADB call mapping)
- Keycode friendly-name resolution
- Media-session payload normalisation with golden fixtures
- Reconnect state machine (mocked ADB client)
- Multi-host isolation (one host fails, others continue)

Document how to run real-device validation locally with a Fire TV stick and a
second Android device.

The test suite ships captured `dumpsys media_session` golden fixtures from at
least Netflix playing, Netflix paused, Amazon Prime, Plex with a TV-episode
subtitle field, and Movistar+ metadata-empty output. Tests assert the
normaliser produces the exact §5.3 shape for each fixture. New device or app
support requires a new fixture plus a paired assertion before merge. CI fails
if a fixture file is added without a paired assertion.

### Q4. Repository layout

Mirror `alsak0de/marantz-denon-mqtt`:

```
bin/adb2mqtt.mjs
src/adb2mqtt/{config,protocol,service}.mjs
test/adb2mqtt/...
docs/adb2mqtt/{PROTOCOL,ADB2MQTT,ADB2MQTT_CONSUMER_NOTES,ADB2MQTT_COMMAND_BACKLOG}.md
Dockerfile
docker-compose.yml          ← reference for adopters
.env.example
```

If both the AVR bridges and `adb2mqtt` end up in the same repo, that's
fine — same image, multiple `bin/` entrypoints. Otherwise a sibling repo
`alsak0de/adb2mqtt` is also fine. Document which choice you took and why.

### Q5. Naming conventions

- Topic prefix: `home/adb/` (not configurable).
- Bridge name in logs: `adb2mqtt`.
- Container name in compose example: `adb2mqtt`.
- Env var prefix: `ADB_` for bridge-specific, `MQTT_` for broker.

### Q6. Error events

Every error event is JSON with a stable shape:

```json
{
  "t": "2026-06-02T10:14:33.001Z",
  "scope": "host" | "bridge",
  "host":  "firetv",        // present when scope=host
  "code":  "unauthorized" | "timeout" | "disconnected" | "shell_disabled" | ...,
  "message": "human readable",
  "context": { ... }        // optional structured context
}
```

Use the same shape in the producer notes' acceptance tests.

## 11. CI / release

Mirror the marantz-denon-mqtt setup:

- `ci.yml`: lint + tests on every PR and push to main; required to pass
  before any image is published.
- `release.yml`: on push to main and on git tags `v*.*.*`, build multi-arch
  (linux/amd64, linux/arm64) and push to GHCR.
- Tag policy:
  - `main` → `:latest` and `:main-<short-sha>`
  - `v1.2.3` → `:v1.2.3`, `:1.2`, `:1`, `:latest`
- Use `GITHUB_TOKEN` with `packages: write`.
- Build provenance + SBOM via `docker/build-push-action`.
- GHCR package visibility: public.
- README: include `image:` snippet for compose adopters.

## 12. Producer notes deliverable

Ship `docs/adb2mqtt/ADB2MQTT_CONSUMER_NOTES.md` modelled on the heos2mqtt
consumer notes. Each item is one production-use lesson, written
firmware-generally where possible, with rationale and a "required behaviour"
clause. Mandatory items:

1. **First-connect auth flow** — operator must accept the dialog on the
   device; bridge cannot bypass.
2. **Persistent key dir is mandatory** — volume mount example.
3. **LWT vs graceful-shutdown beacon** — both required, different roles.
4. **Per-host vs bridge availability** — explain the LWT trade-off (R2).
5. **Unauthorized backoff** — why it's slower than disconnect backoff (G1).
6. **Media-session metadata may be empty** — consumers must handle the
   no-metadata case; the bridge will still publish package + state (§5.3).
7. **Don't publish enrichment** — consumers must do TMDB / package-mapping
   themselves. The bridge stays generic.
8. **Key delay for batches** — 100ms default, may need more on slow apps
   (G5).
9. **Awake-required keys** — navigation keys may no-op on sleeping devices
   (G6).
10. **CEC cascades on Power/Sleep** — desired behaviour, document it (G8).
11. **Shell / app-management opt-in** — security defaults are conservative
    (S2, S3); document how to enable when really needed.
12. **Reboot opt-in** — unintentional reboots interrupt whatever is on screen
    and break ADB-over-IP for roughly 30 seconds on most devices (S4).

## 13. Acceptance test checklist

Each item must be demonstrably passing before tagging `v1.0.0`. PR
description should list each with a one-line verification.

### 13.1 CI acceptance (mocked ADB client)

- [ ] **A2.** A mocked disconnect from the second device flips its
      `state=disconnected` and `availability=offline` within
      `ADB_COMMAND_TIMEOUT_MS + ADB_RECONNECT_BACKOFF_MS`. Firetv state
      untouched.
- [ ] **A3.** A mocked reconnect for the second device publishes
      `availability=online`
      and refreshes all state topics within one polling cycle.
- [ ] **A5.** Restarting the bridge restores all retained state correctly.
      No retained command from before the restart is re-executed.
- [ ] **A6.** `docker compose stop` produces `availability=offline` on the
      bridge-level topic AND each per-host topic within 2 s. `docker kill`
      produces only the bridge-level offline via LWT.
- [ ] **A7.** Sending `home/adb/firetv/cmd/key HOME` resolves to the same
      mocked ADB key event as `KEYCODE_HOME`.
- [ ] **A8.** Sending `home/adb/firetv/cmd/launch com.netflix.ninja`
      routes through package launch. Sending
      `cmd/launch com.netflix.ninja/.MainActivity` routes through activity
      launch.
- [ ] **A11.** With `ADB_ALLOW_SHELL=false`, sending `cmd/shell` produces
      an error event on `event/error` with `code: "shell_disabled"` and no
      side-effect on the device.
- [ ] **A12.** With `ADB_ALLOW_SHELL=true`, sending `cmd/shell` with a
      `request_id` produces a `response/{request_id}` with `exit_code`,
      `stdout`, `stderr`.
- [ ] **A13.** No secret value (adbkey content, MQTT password) appears in
      any published event or container log at `LOG_LEVEL=debug`.
- [ ] **A14.** Same-label collision in `ADB_HOSTS` causes the bridge to
      refuse to start with a clear error message.
- [ ] **A15.** Multi-arch image builds for `linux/amd64` and `linux/arm64`
      pass in CI via QEMU.

### 13.2 Manual release validation (real devices)

The PR template must require operator confirmation plus a log or screenshot
attachment for each manual item before tagging `v1.0.0`.

- [ ] **A1.** Two hosts configured (Fire TV stick + a second Android device,
      can be a phone in `adb tcpip` mode). Both produce independent state
      under `home/adb/firetv/*` and `home/adb/{other}/*`.
- [ ] **A4.** Revoking ADB authorisation on the Fire TV (Settings → My Fire
      TV → Developer → Revoke ADB debugging) flips `state=unauthorized`.
      Reconnect retries are spaced at `ADB_UNAUTHORIZED_BACKOFF_MS`, not the
      fast backoff.
- [ ] **A9.** Playing content in Netflix populates
      `home/adb/firetv/media-session` with package=netflix, state=playing,
      title=non-null. Pausing flips state=paused.
- [ ] **A10.** Playing content in Movistar+ (which exposes no metadata)
      produces `media-session` with package=movistar, state=playing,
      metadata.title=null. **Not** an empty `{}`.

## 14. Hand-off to consumer

When this bridge is live, the existing `firetv-monitor` container on the
asl-mini host will be retired in favour of:

- `adb2mqtt` container, owning the ADB transport.
- A small consumer in Node-RED (HomeStation tab) that subscribes
  `home/adb/firetv/+`, applies the existing package→service map + TMDB
  lookup + Groq title parsing, and produces `home/firetv/*` (the topic
  contract Waldo consumes today — see `homestation_use.md`).

The consumer-side rewire is not part of this brief, but knowing it gives
context for the design choices above (especially the normalised
media-session shape — designed so the consumer can do its enrichment
without reparsing dumpsys).

---

## Reference: existing project context

- Reference repo and CI patterns: `https://github.com/alsak0de/marantz-denon-mqtt`
- Reference consumer notes shape: that repo's
  `docs/heos/HEOS2MQTT_CONSUMER_NOTES.md`
- Reference home automation contract this will feed:
  `homestation_use.md` (operator's manual for the household AI agent
  "Waldo") — read §3.2, §3.3, §4.3 to understand what `home/firetv/*` is
  expected to look like once the consumer layer composes it.

Keep the bridge boring and predictable. The interesting stuff happens
elsewhere.
