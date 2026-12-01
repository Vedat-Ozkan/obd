# X-2026-12-mobile-b1-lifecycle

Spec: `docs/specs/X-2026-12-mobile-b1-lifecycle.md`.

Source: external audit handoff (Gemini, 2026-12-01), Gate 1; owner chose all three Gate 1 specs before the B1 APK and Trip 1 under ADR-024's unblock exception.

## Current state (2026-12-01)

- baseline: main @ 45590ef, git status clean
- architect: done, spec written (~89 lines); 4 open questions pending owner
- repairs 1/2
- owner: open questions answered 2026-12-01 (spec Decisions); scope confirmed
- implementer: done — branch worktree-agent-a742cdd6ff4511df3 @ 2d3e41b; mobile 470 tests PASS; prebuild manifest: service exported=false, BLUETOOTH_SCAN neverForLocation, fine location still declared to API 30; ConsoleScreen throw paths and phone items NOT RUN
- reviewer: REQUEST_CHANGES (loop 1/2) — major: cancelled connect shows a spurious error and drops the Back lock (ConsoleScreen.tsx:135-146); minors: old task can still end/disconnect a newer run (:379, :451), no service stop on start rejection (:384, :456), try bodies not re-indented. Manifest prebuild was run by the implementer (PASS).
- implementer repair 1: done — head 83afb5c (ConnectionCancelled, connecting() accessor, ownership-gated cleanup, service stop on start rejection, re-indent); mobile 470 PASS
- reviewer: APPROVE on 83afb5c; no orphaned service/link path found
- integrator: merged — 6a5c401; pnpm check PASS on main
- stage: closed, APPROVE (repairs 1/2), merge 6a5c401
- NOT RUN: ConsoleScreen throw paths (no harness) and phone items 1-7 (OWNER-QUEUE B1; Veepeak scan first)
- Next action: owner, B1 build and the phone checks, scan first.
