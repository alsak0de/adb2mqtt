## Summary

- 

## Implementation Notes

- Base image:
- Installed ADB package:
- Built image size:

## CI Acceptance

- [ ] A2 disconnect path passes with mocked ADB client.
- [ ] A3 reconnect path passes with mocked ADB client.
- [ ] A5 restart preserves state and suppresses retained commands.
- [ ] A6 graceful shutdown beacon passes.
- [ ] A7 key resolution passes.
- [ ] A8 launch verb routing passes.
- [ ] A11 shell-disabled refusal path passes.
- [ ] A12 shell response shape passes against mock.
- [ ] A13 no-secrets-in-logs check passes.
- [ ] A14 label collision check passes.
- [ ] A15 multi-arch builds pass via QEMU.

## Manual Release Validation

Required before tagging `v1.0.0`. Attach a log or screenshot for each item.

- [ ] A1 real two-device topology confirmed.
  Evidence:
- [ ] A4 real auth-revoke flow confirmed.
  Evidence:
- [ ] A9 real Netflix metadata confirmed.
  Evidence:
- [ ] A10 real Movistar+ metadata-empty case confirmed.
  Evidence:

## Media Fixtures

- [ ] Golden fixtures include Netflix playing, Netflix paused, Amazon Prime,
      Plex with subtitle, and Movistar+ metadata-empty cases.
- [ ] Every fixture has a paired assertion.
