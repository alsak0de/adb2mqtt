# adb2mqtt Consumer Notes

1. First connect requires an operator to accept the ADB debugging prompt on the
   device. The bridge cannot bypass this.
2. Persist the ADB key directory. Mount `/root/.android` or devices will prompt
   again after every restart.
3. LWT and graceful shutdown are different signals. The bridge publishes both
   bridge and per-host offline beacons on clean shutdown; MQTT LWT only covers
   ungraceful process death.
4. Per-host availability is actively published because MQTT supports only one
   will message per connection.
5. Unauthorized retry backoff is slower than disconnect retry backoff to avoid
   repeatedly interrupting the TV with auth prompts.
6. Media-session metadata may be empty. Consumers must handle package and state
   with null metadata fields.
7. Do enrichment in the consumer. Package-to-service maps, TMDB lookups, and
   title parsing are out of scope for the bridge.
8. Key batches default to 100 ms between events. Slow apps may need a larger
   per-batch `delay_ms`.
9. Navigation keys may no-op on sleeping devices. Consumers can publish
   `cmd/sleep false` first when wake behavior is desired.
10. Power and sleep keys can cascade via HDMI-CEC. Treat that as normal device
    behavior.
11. Shell and app-management commands are opt-in. Enable `ADB_ALLOW_SHELL` or
    `ADB_ALLOW_APP_MGMT` only when needed.
12. Reboot is opt-in. An accidental reboot interrupts the screen and usually
    breaks ADB-over-IP for about 30 seconds.
