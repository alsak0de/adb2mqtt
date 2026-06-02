# adb2mqtt Protocol

All topics use the fixed prefix `home/adb/`.

State topics are retained. Command and event topics are not retained.

## Bridge Topics

- `home/adb/availability`: `online` or `offline`, retained LWT.
- `home/adb/hosts`: JSON array of `{label, host, port, state}`, retained.
- `home/adb/event/raw`: bridge events, not retained.
- `home/adb/event/error`: bridge errors, not retained.

## Host State

- `home/adb/{label}/availability`
- `home/adb/{label}/state`
- `home/adb/{label}/info`
- `home/adb/{label}/screen`
- `home/adb/{label}/awake`
- `home/adb/{label}/foreground-package`
- `home/adb/{label}/foreground-activity`
- `home/adb/{label}/media-session`

`foreground-package` is the package only. `foreground-activity` is the full
activity when known, otherwise `null`.

## Commands

- `home/adb/{label}/cmd/key`
- `home/adb/{label}/cmd/key-batch`
- `home/adb/{label}/cmd/text`
- `home/adb/{label}/cmd/launch`
- `home/adb/{label}/cmd/stop`
- `home/adb/{label}/cmd/clear`
- `home/adb/{label}/cmd/install`
- `home/adb/{label}/cmd/uninstall`
- `home/adb/{label}/cmd/sleep`
- `home/adb/{label}/cmd/reboot`
- `home/adb/{label}/cmd/shell`
- `home/adb/{label}/cmd/get-foreground`
- `home/adb/{label}/cmd/get-media`
- `home/adb/{label}/cmd/get-info`

All request/response commands reply to
`home/adb/{label}/response/{request_id}`.
