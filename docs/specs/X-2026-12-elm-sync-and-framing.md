# X-2026-12-elm-sync-and-framing: ELM sync and init hardening (stage A)

Origin: external audit handoff, Gate 1A, checked against the code on 2026-12-01; approved as a pre-Trip-1 fix under ADR-024. The audit was unverified. Every claim below was re-read in the code; claims with no repro by reading are dropped. This spec is stage A. Stage B is listed at the end and gets its own spec.

## Goal

`Elm327Session` no longer believes the ELM is synced, reset, or initialised on evidence that does not show it. Four holes close. (1) A bare `>`, an echo, or any non-error reply to `ATZ`/`ATI` no longer ends the "state unknown" lock or clears the custom header. (2) `STOPPED` and `LV RESET` win over any other error line in the same reply, take effect when they arrive (also unsolicited, during a retry delay or a resync), and block the next write. (3) `init()` counts only a real `41 00` supported-PID answer to `0100` as success. (4) The charge logger counts every non-answer to the first `0100` (`UNABLE TO CONNECT`, `NO DATA`, negative reply, wrong reply) as "the car did not answer", so the P14 car-off check stops with a reason after 3 tries instead of looping as "Lost the ELM327". Responses of kind `error` carry no frames, so no caller can read data out of a failed exchange.

## Non-goals

- Stage B items (below). No shared console/broker transition, no dirty-context tracking, no ISO-TP changes, no new inline error tokens, no `ElmLineReader` bound.
- `scanMode22Profile` keeps its setup and does not reset headers in a `finally` (`driveCapture.ts:129` continues on module 17). Mode 04 stays on-phone only. No change to `allowedCommand`.
- `UNABLE TO CONNECT` stays a protocol result, never a BLE-link failure. A silent `0100` (timeout) keeps today's reconnect path.
- No new retry rules. No change to `RESYNC_MS`, timeouts, or `CAN ERROR`/`DATA ERROR` retry-once.

## Interfaces

No public signature changes. Behavior changes:

```ts
// reader.ts: parseElmResponse error choice. Before: first error line. After: first line of kind
// "stopped", else "lv-reset"/"err-code" (see Q1), else first error line.
// session.ts: ElmResponse of kind "error" now has frames: [] (raw and lines unchanged; dropped kept).
// session.ts: init() fails with ElmSessionError("init", "ATZ" | "ATI" | "0100", response) unless
//   ATZ and ATI each return an identity line, and 0100 returns a 41 00 frame (see Design 3).
```

## Design

1. **Probe identity.** `ATZ` and `ATI` clear `unknown` only when the reply is `kind: "data"` with a printable line matching `/^ELM327 v\d+\.\d+$/` (the reset preamble `ü`, echo and blank lines are already filtered or ignored; `toResponse` filters non-printable). Bare `>`, echo-only, `OK`, `NO DATA`, `SEARCHING...`, and unrelated text leave `unknown` set. An unidentified `ATZ` reply leaves `headerState` unchanged (same rule as an errored `ATZ`, ELM327.md §Write safety). `runInit` throws `init` on `ATZ` or `ATI` without identity.
2. **Status events.** In `onData`, before any waiter is resolved, parse each prompt-delimited segment; on `stopped` set `unknown` and `drain`; on `lv-reset` set `unknown` and `headerState = UNKNOWN_STATE`. This covers unsolicited segments while idle, during `delay()` and during `resync()`. `attempt()` rechecks `unknown` (probes excepted) immediately before each write, so a retry cannot escape after an event. A timed-out or write-failed `ATZ` sets `headerState = UNKNOWN_STATE`, because the reset may have happened. `retryAfter` already ignores `stopped`/`lv-reset`; the new error priority makes a `CAN ERROR` + `LV RESET` reply non-retried.
3. **`0100` answer.** `answered()` requires a frame with `data.length === 6`, `data[0] === 0x41`, `data[1] === 0x00` (positive response and 4-byte bitmap, ELM327.md §J1979 conventions). `idBits` comes from that frame's header length, not `frames[0]`. A `7F` frame, another PID, a short bitmap, `NO DATA`, and errors all fail `answered`, so the existing `ATSP0` fallback and final `init` throw apply unchanged.
4. **Start failure count.** `chargeLogger.ts:226`: while not yet initialised, an `init` failure on command `0100` counts as a start failure for any `response` (error, nodata, data that is not a `41 00` bitmap). The status reply text is `error.line` for errors, else `NO DATA` or `unexpected reply`. `timeout` and `closed` failures keep their current path.
5. **Error responses carry no frames.** `toResponse` sets `frames: []` when `status.kind === "error"`. This closes `report.ts:245` (the `2AF1` temperature read has no `kind` check), `chargeLogger.ts:64,69`, `batteryScan.ts:42` and `codes.ts:167` at one point instead of five.
6. Update `docs/ELM327.md`: §Responses (`LV RESET` resets header/protocol belief, `STOPPED` priority), §Write safety (identity rule; replace the "Residual" sentence for `Elm327Session`, keep it for the console until stage B), §J1979 (init accepts `41 00` only).

## Files

- `packages/obd-core/src/elm/reader.ts` — edit — error priority in `parseElmResponse`
- `packages/obd-core/src/elm/session.ts` — edit — identity check, `onData` events, pre-write recheck, `answered`, empty frames on error
- `apps/mobile/src/chargeLogger.ts` — edit — start-failure condition at line 226
- `docs/ELM327.md` — edit — Design 6
- `packages/obd-core/test/elm-sync.test.ts` — create — scripted-transport E2E through `Elm327Session` (cases below)
- `apps/mobile/test/charge-logger.test.ts` — edit — P14 start-failure cases through the charge logger

## Sources

| Constant / behavior | Source |
|---|---|
| Identity line `ELM327 v1.5` after `ATZ`/`ATI` | `fixtures/recordings/chevrolet-equinox-ev-2024/2026-09-22-spike.redacted.jsonl` lines 4–8 (Veepeak; only recorded adapter) |
| Positive `41 00`, 4-byte bitmap | docs/ELM327.md §J1979 conventions (spike line 32) |
| `STOPPED` meaning and unknown-state rule | docs/ELM327.md §Responses, §Write safety |
| `LV RESET` means re-init | docs/ELM327.md §Responses |
| `UNABLE TO CONNECT` after `SEARCHING...`, split mid-token | `fixtures/recordings/chevrolet-equinox-ev-2024/2026-09-28-charge-log-2.redacted.jsonl` lines 25–35 (`UNABLE TO CONNEC` + `T\r\r>`, 5.5 s after `0100`) |
| `ERR94`, `NO DATA` on `0100` while car off | `ERR94`: ELM327.md §Responses says "surface" only (Q1). `NO DATA` on `0100`: not recorded; labeled synthetic case |

## Verification

E2E through `Elm327Session` and the charge logger. `ReplayTransport` declares `startsIdle`, so unknown-state cases use a small inline scripted `Transport` in the test (chunks, delays, and a write log). Artifact: the test prints each case's outgoing writes and final `unknown`/`headerState`/result kind; the reviewer reads that table.

- [ ] Failure list, each one test case (written before code):
  1. Bare `>` as the `ATZ` reply leaves `unknown` set and a queued `0100` is blocked at dispatch, no byte written.
  2. Echo-only, `OK`, `NO DATA`, and unrelated text as the `ATI` reply do the same; a genuine `ATZ` reply copied from spike lines 4–8 clears it.
  3. A late stale `>` while `ATZ` is pending followed by the real reply does not flip a later command.
  4. `STOPPED` as the second error line is the reported error; `LV RESET` after `CAN ERROR` is not retried (write log shows one write).
  5. Unsolicited `LV RESET>` (a) while idle, (b) during the `CAN ERROR` retry delay, (c) as a second prompt in one chunk: zero writes afterwards until `ATZ`/`ATI` identity; `headerState` is unknown after (a)–(c).
  6. Timed-out `ATZ` then late `>`: custom-header and protocol-7 belief is cleared; a later header command is blocked until `ATSP7` is acknowledged.
  7. `0100` as positive `41 00` passes; `7F 01 12`, `41 05 ..`, short bitmap, `NO DATA`, silent timeout fail `init` with the matching response; `idBits` comes from the `41 00` frame when another ECU's frame comes first.
  8. `UNABLE TO CONNECT` split across chunks (replay `2026-09-28-charge-log-2.redacted.jsonl` through a scripted transport with the recorded chunking) fails `init` as an adapter reply, not a timeout.
  9. An `error` response with reassembled frames in `raw` has `frames: []`.
- [ ] Charge logger (P14): `0100` answered `UNABLE TO CONNECT`, `NO DATA` (synthetic), or `7F` three times stops with "the car did not answer (<reply>)" and 2 waits; a silent `0100` does not take this path; a successful init resets the counter as today.
- [ ] `pnpm -F obd-core test`, `pnpm -F mobile test` (fast-checks scope), and the existing Equinox report/replay tests stay green. Check the rendered battery report from the committed redacted recordings still has the same temperature and module values (no frames were read from error responses before; if a value disappears, that is a finding to report, not to hide).
- [ ] Hardware-only (NOT RUN until the car): P14 in `docs/OWNER-QUEUE.md` with the car off, then on; the saved charge-log recording shows the message and the 3 attempts. Producing the recording is the owner's Trip-1 step, not this task.

## Stage B (next spec, `X-2026-12-elm-sync-and-framing-b`)

Console and relay broker use the shared transition with their narrower allowlists (Mode 04 on-phone stays); exact `OK` on `ATCRA`, `ATFCSH`, `ATFCSD`, `ATFCSM` and acknowledged flow-control state; dirty-context tracking with one owner, so a half-finished `scanMode22Profile` setup blocks generic reads until re-init while `driveCapture.ts:129` continuation keeps working; `ElmLineReader` buffer bound; inline `<DATA ERROR`, `BUS BUSY`, `BUS ERROR`, `FB ERROR`, `RX ERROR`; ISO-TP: width passed in, header case normalized, `FF` length 0 and under 8, 1-byte `CF`, `SF` interrupting an open `FF`, short non-final `CF`. These need sourced rules first (Q3).

## Claims confirmed or dropped (all read in code, 2026-12-01)

- Confirmed, in stage A: `run()` clears `unknown` on any non-error probe (`session.ts:224`); `afterReply` clears the custom header on any non-error `ATZ` (`guard.ts:169`); first error wins over `STOPPED` (`reader.ts:103`); `LV RESET` does not reset state (`session.ts:221`); unsolicited segments only clear `stale` (`session.ts:131`); a timed-out `ATZ` leaves protocol-7 belief (`session.ts:214`, no catch); `runInit` accepts any frame (`session.ts:248,257`); `chargeLogger.ts:226` counts only `response.kind === "error"`; `report.ts:245` has no `kind` check.
- Confirmed, deferred to stage B: three divergent guards (`console.ts:62-111`, `broker.ts:85`, `guard.ts`); `ATCRA` plain and `ATFCSM1` accepted without acknowledgement (`guard.ts:132-133`); `scanMode22Profile` not atomic (`scan.ts:156-172`); unbounded reader buffer (`reader.ts:56`); inline error tokens missing (`errors.ts:29-38`); ISO-TP: `FF` length 0 emits an empty frame (`isotp.ts:95-97`), 1-byte `CF` advances the sequence (`isotp.ts:107-108`), `SF` leaves an open `FF` (`isotp.ts:77-85`), header case not normalized in the `open` map (`isotp.ts:75`), width guessed from parity (`isotp.ts:38`).
- Narrowed: "`ATFCSM1` doesn't require acknowledged FC header/data": true only in the sense that `scan.ts` throws on a non-`OK` reply but the guard has no sequence rule; handled in stage B.
- Not reproducible by reading: none dropped outright. Not accepted without a source: ISO 15765-2 extended-length escape and `FF < 8` (Q3), inline error tokens (Q3), and `ERR94` reset semantics (Q1).

## Risks / open questions

- Q1. Should `ERR94` (and other `ERRnn`) also set `unknown` and reset header belief, like `LV RESET`? ELM327.md only says "surface". Options: (a) yes, fail closed (it only blocks more writes; needs ELM327.md row change); (b) no, `LV RESET` only. Recommend (a).
- Q2. The identity regex rests on one adapter's recording. A clone with another banner would fail `init`. Options: (a) accept `/^ELM327 v\d/` only; (b) any non-empty printable line that is not an error or echo. Recommend (a); Veepeak is the only supported dongle (ADR-014 beta testers can report).
- Q3. For stage B, ISO 15765-2 rules (`FF` DL 0 escape, `FF` minimum length, CF length) and the inline error tokens are in no repo source. Options: (a) add datasheet/ISO paraphrase to ELM327.md with citation before coding (the datasheet is cited by `X-2026-09-23-write-safety.md`); (b) capture on hardware; (c) drop them. Recommend (a) for the tokens, (c) for ISO-TP extended length until a recording shows it.
- Q4. `NO DATA` on the first `0100` becoming a start failure (3 attempts) means a car that is awake but silent stops the log after about 10 s. Recommend yes, same as `UNABLE TO CONNECT`; P14 will show which reply a parked-off car gives.
- Risk: emptying `frames` on error responses may change a committed report (see Verification). Risk: size M for stage A; the `onData` event handling is the riskiest part, covered by cases 3–6.

## Decisions
Owner, 2026-12-01:
- Q1: ERR94 and other ERRnn also set unknown and reset header belief (fail closed); update the ELM327.md row.
- Q2: identity check is `/^ELM327 v\d+\.\d+$/` only.
- Q3 (stage B): cite an ELM327 datasheet source for the inline error tokens in ELM327.md first; drop the ISO-TP extended-length escape until a recording shows it.
- Q4: NO DATA on the first `0100` counts as a start failure, like UNABLE TO CONNECT.
