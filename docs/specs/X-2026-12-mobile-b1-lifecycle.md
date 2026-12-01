# X-2026-12-mobile-b1-lifecycle: BLE link lifecycle, run cleanup, Back lock and scan bounds (pre-B1 APK)

## Goal
Before the B1 dev-client build, close four confirmed defects in the phone's BLE and run lifecycle: a disconnect or reselect during an in-flight connect leaves the link live after the user released it; a throw inside a charge-log or drive task leaves the run record, the link or the foreground service stuck so the UI stays locked; Back is open during capture, connect and relay; and scans and pickers have no bounds. Test-visible: `dongle-link.test.ts` and `charge-run`-style flows cover the race and throw cases below. Phone-visible: B1 checks listed under Verification. Origin: external audit (Gate 1B), unverified, re-checked against code below; owner approved under ADR-024's unblock exception.

## Non-goals
- No change to capture logic, `runChargeLog`/`runDriveCapture` internals, relay, beta upload content, or `obd-core`.
- No new dependency, no new abstraction beyond one generation counter in `dongleLink` and one cleanup helper (`finishRun`).
- Dropped as unconfirmed: the claim that the cached debug manifest "inherits `neverForLocation` from ble-plx 3.5.1" (see Sources). Not in scope: reconnect-after-silent-GATT and monotonic clock (Gate 3A), redaction (Gate 1C).

## Interfaces
`createDongleLink` keeps its public shape (`current, connecting, connect, reconnect, drop, disconnect, held, subscribe`). Behavior changes only:
- `disconnect()` sets `held = true` and bumps a generation counter synchronously, before any await. `drop()` bumps it too.
- `open()` captures the generation at entry; after `deps.connect()` resolves, a stale generation or `held` closes the new transport, discards it, does not set `connection`/`lastId`/subscription, does not `notify()`, and rejects with `Error("connection cancelled")`.
- `onDisconnected` handler: await `detach()` first, then `notify({ error })`. `open()` awaits any in-flight `detach()` (store its promise) before connecting.
- `reconnect()` rejects when `held` is true.
```ts
// BleTransport.ts, before -> after
scanDevices(manager, onDevice, onError): () => void
scanDevices(manager, onDevice, onError, opts?: { timeoutMs?: number; maxDevices?: number }): () => void // defaults 30000, 200; on timeout stops scan and calls onError(new Error("Scan timed out"))
```
`connectVeepeak`: wrap `discoverAllServicesAndCharacteristics()` and `requestMTU()` in a timeout (`CONNECT_TIMEOUT_MS`); on timeout cancel the connection and throw. `BleTransport.close()`: bound `cancelConnection()` by the same timeout.

## Files
- `apps/mobile/app.json` — modify — `neverForLocation` true, conditional (see Decisions/Risks)
- `apps/mobile/plugins/withChargeLogService.js` — modify — add `"android:exported": "false"` to the service entry
- `apps/mobile/src/ble/dongleLink.ts` — modify — generation token, serialized detach, held-aware reconnect
- `apps/mobile/src/ble/BleTransport.ts` — modify — scan timeout and device cap; discovery/MTU/close timeouts
- `apps/mobile/src/screens/ConsoleScreen.tsx` — modify — run cleanup, Back lock, monitor-error forwarding
- `apps/mobile/src/screens/DonglePicker.tsx` — modify — unmount guard on scan callbacks
- `apps/mobile/test/dongle-link.test.ts` — modify — race cases below
- `apps/mobile/test/BleTransport.test.ts` — modify — scan timeout and cap
- `apps/mobile/src/finishRun.ts` — create — `finishRun({ run, line, stopLink, end, stopService })`: runs the independent cleanup steps, each in its own try/catch; used by charge and drive (two callers)
- `apps/mobile/test/finish-run.test.ts` — create — cleanup-on-throw cases

## Sources
| Claim | Source |
|---|---|
| `neverForLocation: false` | `apps/mobile/app.json:19`; kept false on purpose in `docs/specs/T0.8a-expo-android-development-build.md:65` ("upstream labels it experimental and warns that it can filter scan results") |
| Plugin default is false, so nothing is "inherited" as true | `node_modules/react-native-ble-plx/plugin/build/withBLE.js:16` (`_props.neverForLocation ?? false`); handoff claim DROPPED |
| App needs no location on API 31+ | `apps/mobile/src/app/runtime.ts:37-40` (SCAN+CONNECT only on 31+); `apps/mobile/src/beta/consent.ts:12,42` |
| Service lacks `exported` | `apps/mobile/plugins/withChargeLogService.js:20` |
| Connect race | `dongleLink.ts:30-39` (`open()` assigns `connection` after await with no `held`/generation check); `:54-58` `connect()` clears `held`, `disconnect()` at `:62` only detaches current |
| notify before detach | `dongleLink.ts:35-37` (`void detach(); notify(...)`) |
| No discovery/MTU/close timeout | `BleTransport.ts:62-76` (only `connectToDevice` has `timeout`), `:107-110` |
| Monitor errors only to UI text | `ConsoleScreen.tsx:121`; `BleTransport.ts:92` fans errors to `errorCallbacks` only |
| Run cleanup leaks | `ConsoleScreen.tsx:346-373` (charge: `runChargeLog` outside `try`; inside `try` a throw skips `release()` so `chargeRun.end` never runs), `:409-436` (drive: `runDriveCapture` and `saveDriveReport` outside `try`) |
| Service stop on rejection | `runtime.ts:165-169` (`BackgroundService.stop`); handoff's claim that the library only stops on fulfillment is UNVERIFIED, so stop is made explicit in all paths regardless |
| Back lock gap | `ConsoleScreen.tsx:82` (`onLockChange(diagnosing \|\| chargeLogging)` omits `capturing`, `connecting`, `relaying`); `App.tsx:131-137` honors `locked` |
| Unbounded scan / no unmount guard | `BleTransport.ts:12-29` (no timeout, Map grows), `DonglePicker.tsx:21-28` (callbacks call `setDevices` after cleanup only via `stop()`, which does not stop already-queued callbacks) |

No vehicle PID/AT/DTC content is touched.

## Design
- Link: as in Interfaces. Run-scoped reconnect in `ConsoleScreen` already goes through `dongleLink.reconnect()`; with the `held` rejection a user Disconnect during a run ends the run's reconnect loop.
- Monitor errors: during an active run, `watchErrors` also calls `chargeRun.status("Link error: ...")` so the run line shows it; the run's own timeout/reconnect logic is unchanged.
- Run cleanup: in both `chargeLog` and `testDrive`, wrap the whole task body in one `try { ... } catch (e) { line = failure text } finally { ... }`. Finally runs four independent steps, each in its own `try/catch` so one failing does not skip the next: (1) `dongleLink.disconnect()` if `run.stop`, (2) `chargeRun.end(line)`, (3) `foregroundService.stop()`. The private capture result (`result.file`, `result.saved`) is computed first and is part of `line` even when later optional steps fail. Optional steps (beta queue, summary save, folder-copy, drive report) each catch their own error and append a sentence to `line`, as the trend step already does. `foregroundService.stop()` is skipped if `chargeRun.current() !== run` of this task (an old task cannot stop a newer one).
- Back lock: `onLockChange(diagnosing || chargeLogging || capturing || connecting || relaying)`.
- Picker: a `cancelled` flag set in the effect cleanup; scan callbacks return early when set.

## Verification
- [ ] Isolated tests. Failure list, each covered by one test in `dongle-link.test.ts` using a fake `deps` with controllable promises:
  1. `disconnect()` while `connect()` pending, then connect resolves -> `current()` undefined, `held()` true, new transport closed, no listener notified. Test `disconnect during connect`.
  2. `connect(A)` pending, `connect(B)` issued -> only B ends current; A's transport closed. Test `reselect during connect`.
  3. Native `onDisconnected` for A, then immediate `connect(A)` -> second `deps.connect` starts only after the first `close()` resolved. Test `reconnect waits for detach`.
  4. `reconnect()` after `disconnect()` rejects. Test `no reconnect while held`.
  5. A late `onDisconnected` from a replaced connection does not notify. Test `stale disconnect ignored`.
- [ ] `BleTransport.test.ts`: scan stops and reports an error after `timeoutMs` (fake timers); device callbacks stop at `maxDevices`; `connectVeepeak` cancels and throws when discovery never resolves.
- [ ] `finish-run.test.ts`, one case per failing step: `stopLink` throws, `end` throws, `stopService` throws -> the other two still ran exactly once. Throws inside `runChargeLog`, `runDriveCapture`, folder copy, report build, beta queue and summary save live in `ConsoleScreen` (no component harness exists); they are NOT RUN on the desk and covered by B1 item 6 plus the visual pass (sim car, force a failure by denying the capture folder).
- [ ] No test for the Back lock beyond the existing `redesign-navigation.test.ts` passing; `onLockChange` is one expression.
- [ ] `pnpm -F mobile test` (scoped per the `fast-checks` skill), then `pnpm check` green on main by the integrator.
- [ ] Merged-manifest check, desk: after `npx expo prebuild --platform android --no-install` (ALLOW_TOOLCHAIN not needed, output is gitignored; confirm), the generated `AndroidManifest.xml` shows the `RNBackgroundActionsTask` service with `android:exported="false"` and `foregroundServiceType="connectedDevice"`, and BLUETOOTH_SCAN with `usesPermissionFlags="neverForLocation"`. Report the lines. NOT RUN if prebuild is unavailable.
- [ ] Hardware-only, for OWNER-QUEUE B1 (phone, then car for the last item). Each PASS/FAIL/NOT RUN with a note, no recording needed except the last:
  1. Packaged-APK permissions and service type match the manifest check above (`aapt dump badging` or `adb shell dumpsys package com.ev.obd`).
  2. Nearby devices: grant -> picker finds the Veepeak dongle in the list (this decides `neverForLocation`, see Risks); deny -> clear message, no crash.
  3. Notification permission denied -> a charge log still starts or fails with a readable line, and the UI unlocks.
  4. Tap Disconnect, or leave the screen, mid-connect and mid-setup -> ends Disconnected, no phantom Connected after 20 s.
  5. Remount (background and foreground, rotate) during connect and during a run -> single link, run line preserved.
  6. Disconnect then Connect on the same dongle, and unplug the dongle during a run -> run ends or reconnects, UI unlocks, private file kept.
  7. Back during capture, connect, relay, charge log: blocked. Idle: works.

## Risks / open questions
- `neverForLocation: true` conflicts with T0.8a:65. Owner chose "as written". It stays true only if verification item 2 finds the Veepeak dongle in a fresh scan on the B1 build. If it does not appear, revert `app.json` to `false` and add a note in the task record; do not ship the build on a failed scan. Recommendation: do the dongle scan before any other B1 phone item, since it can force a rebuild.
- With `neverForLocation` true, check the merged manifest still declares `ACCESS_FINE_LOCATION` only up to API 30 (plugin `addLocationPermissionToManifest`); if it drops it, API 30 and below phones cannot scan. Beta testers on Android 11 or lower are the only affected group; recommendation: accept, the B1 phone is API 31+.
- The `foregroundService.stop()` ownership guard is by run identity, not by library state; if `react-native-background-actions` also stops on fulfillment the explicit stop is a harmless second call.
- Scan defaults (30 s, 200 devices) are chosen without a source; they only bound the picker. Owner may change them.

## Decisions
- Owner approved the audit's Gate 1B "as written" (2026-12-01), including `neverForLocation: true` and `android:exported="false"`; the `neverForLocation` change is conditional on the B1 dongle scan, fallback `false`.
- Owner, 2026-12-01: accepted all four open-question recommendations: conditional `neverForLocation` with the dongle scan first on B1; accept losing scan on API 30 and below; keep the 30 s / 200-device scan bounds; no ConsoleScreen harness, its throw paths are NOT RUN on the desk and go to B1 phone checks.
