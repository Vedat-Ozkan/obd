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
- Next action: owner, P14 car-off check on hardware; stage B (ISO-TP framing, extra error words) needs its own spec after Trip 1.
- owner: spike replay labels fixed on branch in 904472b (observation-labels test 11 passed)
- integrator: merged into main as 49abd2f, no conflicts; full gate NOT RUN (hook blocked the test-runner subagent: full check is not run from a worktree session); worktree and branch kept
- gate: pnpm check PASS on main at d9d29b8 (rerun from a main-checkout session)
