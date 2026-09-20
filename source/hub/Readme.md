# vTally Hub v1.5.12

Computer-side OBS/vMix/ATEM tally server, React web UI and portable Windows tray launcher.

Canonical flash payloads live in `firmware/`. Do not move them out of the runtime
`firmware/` directory. Hardware sources live in the sibling listener folders.
The header shows `made by SunjooAN` and `V1.5.12`.

## Development and Build

See [current build guide](../../docs/BUILD_v1.5.12.md).
Dependencies and generated `build/`, `dist/`, `portable/`, tray `bin/obj` and caches
are not distributed. Install dependencies before running development commands.

```powershell
npm ci --legacy-peer-deps
npm run build:backend
$env:CI='true'
npm test -- --watchAll=false --runInBand --silent
```

## Stability and Operation

See [OBS/vMix review](../../docs/OBS_STABILITY_REVIEW_v1.5.12.md) and
[listener review](../../docs/LISTENER_STABILITY_REVIEW_v1.5.12.md).
The Hub retains bounded OBS requests, safe collection transitions, reconnect
backoff, scene caching and atomic configuration replacement. OBS assignments use
scene/source hierarchy while following the same source through nested scenes and
groups; vMix assignments follow one input through Main and visible Mix outputs. Old
multi-channel AND/OR configurations remain readable until explicitly replaced.

Listener updates are separate from Windows Hub replacement. Flashing erases
board settings; enter WiFi/Hub/name values first. Legacy settings-only uploads do
not install patched `.lc` files. Firmware operations are restricted to the Hub PC.
Do not expose the management server to the internet.
