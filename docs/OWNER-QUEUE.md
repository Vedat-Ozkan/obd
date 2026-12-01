# Owner queue

Every open item that only the owner can do: car, phone, builds, accounts, pushes, and decisions. Built 2026-10-23 at `4919240` from the `docs/task-runs/` records. The source record holds the details; this file is the index. When an item is done, record the result in its source record and delete the row here. New owner items go here as well as in their record.

`rec/` = `docs/task-runs/`.

## Order of work (ADR-024, 2026-11-14)

Desk work is frozen until this queue is worked down. Do these in order; each step is one trip.

1. **Build** (B1), from main after the two `X-2026-11-14` fixes merge.
2. **One parked session** (P1–P9, P12–P14). Start with P14: it decides how the charge log has to be run.
3. **One overnight charge** (C1, C2), run in the state P14 showed works.
4. **One 10-minute drive** (R1), whenever convenient. It gates nothing else.

The step-by-step sheet for these trips is [CAR-SESSION.md](CAR-SESSION.md).

Before each trip, run the same flow on the emulator with the simulated car (`tools/sim/`), so the trip is spent on what only the phone and car can show.

## Desk decisions (no hardware)

| # | Item | Source | Unblocks |
|---|---|---|---|
| D1 | Push main to origin; hosted CI has not seen `1c74db4..4919240` | `git status -sb` | hosted CI |
| D2 | T2.3: keep or drop the "agent proposal precision against the owner's verdicts" requirement; discovery ran as scripted laptop sessions (T2.3a/T2.3b), not agent-driven | `docs/PLAN.md` T2.3 row | T2.3 |
| D4 | Tick PLAN T0.2: the worksheet is now filled from the committed redacted recordings, Gate A GO | `docs/spike-2026-09.md` §6 | T0.2 |
| D5 | T2.7: may it tick on software evidence plus the manual run; confirm no scan-time ownership tag | `rec/T2.7.md:8` | T2.7 |
| D7 | T2.11b Stage 2 paid comparison: the DeepSeek Flash arm ran on 2026-11-14 after the re-pin (`docs/eval-results.md`; 12 questions, US$0.0024; the key works). Kimi is dropped (owner). Still open: (1) set `SUMMARY_COMPARE_ENABLED=1` in `tools/summary-backend/.dev.vars` to run the DeepSeek V4 Pro and Xiaomi MiMo arms, or decide they are not needed; (2) review the recorded replies in `fixtures/model-output/` before BM5 uses them for CI replay; (3) q01–q03 were refused by the facts check and q06, q11 passed the check but missed the expectation: decide whether that is prompt work now or BM5 | `docs/eval-results.md`; `rec/T2.11.md:13, 22` | T2.11, BM5 |
| D8 | Answer the four T2.11c outline questions (car removal with chats, session ids, history size, model on phone) | `rec/T2.11.md:13` | T2.11c |
| D9 | Thresholds task (cell balance, 12 V) and the paid summary comparison: start or keep paused | `rec/X-2026-09-29-explanatory-summary.md:13`, `rec/X-2026-09-29-summary-wording-polish.md:11` | summary "Not rated" areas |
| D11 | T2.20 Stage B choices: car removal is blocked while charge summaries exist (matches reports), or delete them with the car; summary date = save time; wording fixed to "1 session" (1b0e3ff) | `rec/T2.20.md` | T2.20 |
| D13 | Confirm T2.8b's provisional rules: an unreadable VIN blocks the check ("could not confirm"); a mismatched scan is neither kept nor queued for beta; no override; checked on every battery scan; charge logs not covered | `docs/specs/T2.8b-garage-gates.md` Open questions | T2.8 |
| D14 | T2.13 Stage C defaults: the "not yet confirmed" label wording; pre-drive report = latest parked report of the same car earlier that day; rescan also on Disconnect; one drive on the Stage C build serves as both Stage B and the rescan check | `docs/specs/T2.13-drive-check.md` Risks Q7 | T2.13 |

## Build first

| # | Item | Source | Unblocks |
|---|---|---|---|
| B1 | EAS dev client from current main, then the phone-only parts of the redesign matrix (Stage A (a)–(f), B 2–6, C1–C4) and the persistent-dongle checks A1–A10, B1–B3, plus the BLE-lifecycle checks (Veepeak scan first: if it is missing, revert `neverForLocation` to false and rebuild) | `rec/X-2026-09-28-app-redesign.md:148-163`, `rec/X-2026-09-28-persistent-dongle.md:11`, `docs/specs/X-2026-12-mobile-b1-lifecycle.md` Verification | every phone item below |

## One parked session at the car (Ready/Park, phone, laptop relay up)

One fresh diagnosis scan covers P4, P5, P6 and the T0.9b codes leg.

| # | Item | Source | Unblocks |
|---|---|---|---|
| P1 | `pnpm hil:smoke` through the phone relay, redact, replay (the 2026-09-28 relay-smoke file predates the encoding fix `f58887d` and is not evidence) | `rec/T0.6.md:20, 31`, `rec/X-2026-09-29-relay-recording-encoding.md:13` | T0.6 |
| P2 | Same relay session: 2E refusal, 04 Cancel denial, mid-command disconnect, broker URL pasted in the app | `rec/T0.6.md:31` | T0.6 |
| P3 | T0.9b phone checklist steps 1–9, or note which the 2026-09-28 session covered | `rec/T0.9b.md:9` | T0.9 |
| P4 | T2.6d checklist: fresh scan, force-stop and reopen, second same-model garage entry isolation | `rec/T2.6.md:20-25` | T2.6 |
| P5 | The `checked` own-car flow | `rec/T2.7.md:9, 11` | T2.7 |
| P6 | Upgraded parked scan, reopen, redacted export | `rec/T2.14.md:11` | T2.14; T2.15 real-recording coverage |
| P7 | T2.16 Stage B: Developer tools module DTC capture (`19 02 FF`, five Mode 09 responders), redact | `rec/T2.16.md:17-18` | T2.16 Stages B, C |
| P8 | Unplug-reminder screenshot (optionally a rested 12 V reading) | `rec/T2.5.md:7, 9` | T2.5 |
| P9 | T2.8a picker UI and native persistence check; T2.8b: Run check on the Equinox succeeds and its scan holds a `0902` reply, optionally a bench car with the Equinox entry selected shows the mismatch message | `rec/T2.8.md:7, 9` | T2.8 (partial) |
| P11 | Only if the dash SOC is far from 70 %, and with the laptop: `uv run tools/spike/go.py` capture with a dash note | `rec/T2.2.md:8` | T2.2 |
| P12 | T2.19 Stage B: TalkBack walkthrough of every screen plus a real check with TalkBack on; Accessibility Scanner at font 1.0 and 2.0, light and dark; rotate each screen (after T2.19 merges) | `docs/specs/T2.19-mobile-accessibility.md` Stage B | T2.19 |
| P13 | T2.20 Stage B phone run: Trends section and saved charge summaries (after T2.20 B merges) | `docs/specs/T2.20-battery-trends.md` Stage B | T2.20 B |
| P14 | Car-not-answering check: with the car switched off and plugged in, start a charge log from Developer tools and note the message and how long it takes to stop; switch the car on and start again; note which state answers | `docs/specs/X-2026-11-14-car-not-answering.md` Verification | C2, T2.4 |

## One 10-minute drive

| # | Item | Source | Unblocks |
|---|---|---|---|
| R1 | T2.13 Stage B confirming drive (do it on the Stage C build once merged, so it also covers the rescan check H-C): on a `checked` entry right after a parked check, Run a new check > Developer tools > Short drive (ADR-024; `docs/CAR-SESSION.md` Trip 3); pass = `checked`, no flag, Skew bracket median < 1.843 s | `rec/T2.13.md:11, 13` | T2.13 Stage C, T2.18 |

## One overnight charge

| # | Item | Source | Unblocks |
|---|---|---|---|
| C1 | T2.4 B2 driveway check the same evening; watch the rest/no-current misattribution and the BleManager remount race; the three 2026-09-28 attempts (header "Ready, Park") got only `UNABLE TO CONNECT` to `ATSP0` `0100` and never reached `ATSP7`, so confirm the car is Ready and the logger gets past init | `rec/T2.4.md:31, 74-75` | T2.4 Stage C |
| C2 | One real multi-hour charge log, screen off, rested windows at both ends (the 2026-09-28 charge-log files are failed attempts); do it with TalkBack on if P12 is still open | `rec/T2.4.md:32, 75` | T2.4, T2.6 capacity gate, T0.10, T2.8, T2.20 C, BM1+ |

## Accounts and outward steps

| # | Item | Source | Unblocks |
|---|---|---|---|
| A2 | Review and open the upstream OBDb PR | `rec/T2.2.md:8` | T2.2 |

## Suspended by ADR-024 (no action until the parked check is verified and a tester is lined up)

| # | Item | Source | Unblocks |
|---|---|---|---|
| D6 | Choose the privacy-note contact email; review consent and privacy wording | `rec/T2.9.md:44, 65` | T2.9 Stage E |
| D10 | T2.10 rewarded-ad path (ledger, signed callback, T2.10b/c2/d2, US$5-capped live eval): pursue or re-scope | `rec/T2.10.md:17` | T2.10 |
| P10 | T2.9 Stage D phone steps 1–6 against `wrangler dev --local` | `docs/specs/T2.9-beta-data-upload.md:580-592`, `rec/T2.9.md:229` | T2.9 |
| A1 | T2.9 owner steps 2–8 (Cloudflare, R2 `obd-beta`, lifecycle, `wrangler deploy`, token, logs off, version bump) and the Stage E deployed run | `rec/T2.9.md:65`, `docs/specs/T2.9-beta-data-upload.md:594-600, 680-696` | T2.9, beta |
| A3 | Recruit beta testers; promote a second Ultium model from a real beta recording (after A1, D6) | `docs/specs/T2.9-beta-data-upload.md:692` | T2.8 last gate, Phase 2 milestone |

## Not startable yet

- T2.17 cold-soak `2AF1` reading: no new code needed. After an overnight cold soak, run a normal parked battery check (the T2.14 scan reads `2AF1` raw), export it redacted, and note the outside temperature.
- T2.18 guided buyer flow: T2.13 Stage C merged (21eb09e); waits for the ADR-024 desk freeze to lift.
