# X-2026-12-elm-sync-and-framing

Spec: `docs/specs/X-2026-12-elm-sync-and-framing.md`.

Source: external audit handoff (Gemini, 2026-12-01), Gate 1; owner chose all three Gate 1 specs before the B1 APK and Trip 1 under ADR-024's unblock exception.

## Current state (2026-12-01)

- baseline: main @ 45590ef, git status clean
- architect: done, stage A spec written (95 lines; stage B outlined, needs own spec); 4 open questions pending owner
- repairs 0/2
- owner: open questions answered 2026-12-01 (spec Decisions); scope confirmed
- implementer: done — branch worktree-agent-a6f3c8f4ba396a663 @ f8b880c; mobile 461 PASS; obd-core 275 pass, 2 FAIL (observation-labels: spike and spike-2 090A BUFFER FULL no longer decodes ecu-name, summary frames 41->40); labels under fixtures/recordings are hook-protected, owner decision; P14 hardware NOT RUN
- reviewer: REQUEST_CHANGES (loop 0/2, owner-gated) — code accepted; dropping frames on BUFFER FULL judged correct (ELM327.md:38); blocking only: the two spike replay labels (summary frames 41->40; 090A decoded []), hook-protected, owner applies
- Next action: owner runs the label script on the branch; then lead re-runs obd-core labels test and integrates.
