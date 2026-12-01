# X-2026-12-redaction-parity: close the fixture redactor's silent-omission gaps before any Trip 1 export

## Goal
Before a Trip 1 recording is run through `tools/spike/redact_vin.py` (ADR-017), the redactor must either mask every VIN serial it can see or refuse with a non-zero exit; today some transcript shapes slip past it and the safety net exits 0 with an unmasked serial (empty `serials`). The TS upload scrubber (`packages/obd-core/src/recording/scrub.ts`, ADR-019) shares the same framing weakness and one learning gap. Done means both parsers accept `\r\n` and lowercase hex with positions preserved, refuse on shapes they cannot own, and pass one labeled synthetic corpus. The ADR-017 output (line-preserving, trailing provenance) and the ADR-019 output (stripped) stay separate. Only parsing, VIN masking and the refusal contract are shared in behavior, not in code.

## Non-goals
- No merge of the two output policies; no upload stripping in the Python tool; no provenance change in either.
- No fix to `tools/beta-intake/intake.ts:174`, `apps/mobile/src/beta/outbox.ts:199`, `pythonJson()` arrays, or `packages/obd-battery/src/session.ts:162` (see Confirmed/dropped, Risks). ADR-019 upload is suspended (ADR-024).
- No new masking of F1xx part/serial DIDs in the fixture copy (ADR-017 covers the VIN serial only).
- No re-redaction of existing `*.redacted.jsonl`; no edit of `fixtures/recordings/`.
- No new dependency; no shared code package between Python and TS.

## Confirmed vs dropped (from the audit handoff, Gate 1C)
Confirmed in code:
- `\n` in an RX `data` kills framing silently: `redact_vin.py:46-56` (`_frames` splits on `\r`/`>`, `_HEX` is `[0-9A-F]+`; a frame containing `\n` is dropped, not refused) and `scrub.ts:130-141` (`hexFrames`, same). Lowercase hex: the same two regexes (`redact_vin.py:22`, `scrub.ts:132`). With nothing qualifying, `serials` stays empty and `_safety_net` (`redact_vin.py:150`) returns without checking.
- `22 F190` is not in `redact_vin.py` `RULES` (lines 14-17). The TS side masks the whole payload of `62 F1 xx` (xx >= 80) via `did-f180-f1ff` (`scrub.ts:~250`), so F190 is covered upload-side only. `discover.py:40` lists `22 F190` as a VIN command.
- RX before the first TX is not inspected: Python `_replies` (`redact_vin.py:29-34`) starts at the first tx; TS `push` returns the line as is when `exchange === undefined`.
- `vin-check-digit` hits in `scrub.ts` `flush` mask but never call `learn()`, so `verify()` cannot catch that serial elsewhere.
- `ATH0` replies (`0:`/`1:` lines, length line) are unparseable by both framers; `docs/ELM327.md:50` says the project never uses `ATH0`, so a transcript containing it is foreign.
Dropped or demoted (cannot confirm as a Gate 1C defect):
- `ATD1`: not in `docs/ELM327.md`, not in the guard allowlist (`packages/obd-core/src/elm/guard.ts:14`). Unsourced, dropped.
- `pythonJson()` arrays (`provenance.ts:33-38`): the code is wrong for arrays, but `betaProvenanceSchema` is a strict object of scalars, so it is latent. Not touched.
- `outbox.ts:199` skipping the provenance line in second-pass `verify()`: confirmed, but the provenance line carries no free text. Upload-side, suspended; not touched.
- Secondary meta notes: ADR-017 keeps meta lines as recorded; the safety net already scans the whole output for the serial. TS only rewrites the first note (`scrub.ts` `meta`); upload-side, deferred.
- Existing recordings: grep found no `\n` inside any `data`, no lowercase rx hex, no `ATH0`, and no `22 F190` in the committed originals, so existing redacted copies are unaffected by these gaps.

## Interfaces
No public signature changes. Behavior only:
```
redact_vin.redact(text, source, sha) -> (out, entries)   # unchanged; may now raise ValueError in more cases
UploadScrubber.push/end/verify                            # unchanged; may now throw ScrubRefusal in more cases
```

## Files
- `tools/spike/redact_vin.py` — modify — frame split on `\r`, `\n`, `>`; case-insensitive hex; refuse cases below; then `_safety_net` also runs when the input contained any sensitive TX.
- `tools/spike/test_redact_vin.py` — modify — run the shared corpus; keep existing tests.
- `packages/obd-core/src/recording/scrub.ts` — modify — same framing fix; `learn()` in the check-digit pass; same refusals.
- `packages/obd-core/test/beta-scrub.test.ts` — modify — run the shared corpus.
- `fixtures/synthetic/redaction-parity.jsonl` — create — labeled synthetic transcripts, one case per `meta` header line (`case`, `expect: "mask" | "refuse"`), shared by both tests.
- `docs/DECISIONS.md` — modify — one line under ADR-017 "VIN locations covered": the refusal list and that F190 is refused until captured.

## Sources
| Behavior | Source |
|---|---|
| 0902 `49 02 01` + 17 B at payload 3; 4193 `62 41 93` copies at 3, 20, 37, 54 | ADR-017; `redact_vin.py:14-17`; `scrub.ts` `VIN_RULES` |
| ELM replies end in `\r`, prompt `>`; header-on (`ATH1`) frames | `docs/ELM327.md` (header section; line 50 for `ATH0`) |
| `ATH0` format (length line, `0:`/`1:`) | `docs/ELM327.md:50` |
| UDS `62 F1 90` VIN layout | NONE in repo, never recorded (`discover.py:40` only sends it). Refuse, do not mask, until captured on hardware. |
| `62 F1 80..FF` identification DIDs | ADR-019 (`docs/DECISIONS.md:205`); upload-side masking already exists |

## Verification
Failure modes (listed before code; each is a corpus case, no other unit tests):
1. `\r\n` between frames, or `\n` mid-reply: serial still masked, or refusal. Never exit 0 with the serial.
2. Lowercase hex frames (e.g. `49 02 01 ...` with lowercase digits): masked at the right nibbles.
3. VIN reply split mid-nibble across rx chunks, with spaces on and off, 11-bit and 29-bit headers.
4. `0902` or `224193` reply with a missing first frame, a damaged or orphan CF, or an early prompt: refusal (Python already refuses an orphan CF for ruled commands; assert it, plus the new cases).
5. `62 F1 90` reply in `22 F190`: refusal (Python and TS fixture path). TS upload path masks it as `did-f180-f1ff`; assert that.
6. Any `ATH0` TX in the file: refusal in both.
7. RX line with hex payload before the first TX: refusal in both.
8. Serial learned only through the check-digit pass (TS) and also present in another payload: `verify()` throws.
9. Two ECUs with different serials in one file: both serials masked, both learned.
10. Non-sensitive lookalike (17 hex-ish bytes, bad check digit) in an unrelated reply: not masked, not refused.

Checks:
- [ ] `uv run pytest tools/spike/test_redact_vin.py` and `pnpm -F obd-core test beta-scrub`: both consume `fixtures/synthetic/redaction-parity.jsonl`; for `mask` cases assert the serial characters are `0` (Python) or the masked nibbles (TS) and characters 1-11 are kept; for `refuse` cases assert the refusal and that no output file is written (Python `main` exit 1).
- [ ] Regression: `uv run tools/spike/redact_vin.py` over the local originals of two existing recordings still succeeds (write to a scratch copy path, not `fixtures/recordings/`); the printed `masked_messages` lines equal the existing `.redacted.jsonl` provenance counts. Report NOT RUN if the originals are not on this machine.
- [ ] Lead: grep the committed `2026-09-23-discovery-targeted.redacted.jsonl` through `UploadScrubber`; the upload summary (`packages/obd-core/test/beta-scrub-summary.md`) shows 9 `vin-check-digit` hits on that redacted file, which would mean unmasked 17-char VIN-like windows in a committed fixture. Unconfirmed lead (I could not run it: recording paths are hook-blocked for me). The implementer reports the hit locations by line before changing anything.
- [ ] `pnpm check` green.
- [ ] Artifact: the corpus run prints a case table (case, expect, got) in the test log for the reviewer.
- [ ] Hardware-only: none. The first Trip 1 export is run on the real recording by the owner and cites its refusal-or-mask output; NOT RUN here.

## Risks / open questions
- Open Q1, `22 F190` in the fixture copy. Options: (a) refuse until a recording shows the layout; (b) mask serial characters 12-17 assuming `62 F1 90` + 17 ASCII VIN bytes (unsourced, hard rule 1). Recommend (a): Trip 1 should not scan F190 and nobody has captured it.
- Open Q2, the `intake.ts:174` first-line-only simulated check, `session.ts:162` first-meta-only `synthetic`, and local replay of `dongle: "simulated"` data are real but separate from redaction and partly upload-side. Options: (a) separate follow-up task; (b) fold in. Recommend (a).
- Risk: the new "RX before first TX" refusal may refuse a legitimate existing recording; the regression check catches it. If so, narrow it to payload-bearing frames only.
- Risk: the check-digit lead above. If real, it is a committed-fixture leak (history already accepted by ADR-017 only for the VIN serial), and needs the owner.

## Decisions
Owner, 2026-12-01:
- Q1: transcripts with `22 F190` are refused until a hardware capture sources the reply layout.
- Q2: simulated-marker fixes (`intake.ts:174`, `session.ts:162`, local replay of `dongle: "simulated"`) are a separate later task.
- Q3: resolved, no leak: the 9 `vin-check-digit` hits in `2026-09-23-discovery-targeted.redacted.jsonl` are all a run of ASCII `9` padding in the `22 2CA7` reply (recording-analyst, 2026-12-01); no unmasked VIN.
