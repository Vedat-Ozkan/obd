# X-2026-12-redaction-parity

Spec: `docs/specs/X-2026-12-redaction-parity.md`.

Source: external audit handoff (Gemini, 2026-12-01), Gate 1; owner chose all three Gate 1 specs before the B1 APK and Trip 1 under ADR-024's unblock exception.

## Current state (2026-12-01)

- baseline: main @ 45590ef, git status clean
- architect: done, spec written (~100 lines); 3 open questions pending owner; recording-analyst checking 9 vin-check-digit hits in 2026-09-23-discovery-targeted.redacted.jsonl
- repairs 0/2
- owner: open questions answered 2026-12-01 (spec Decisions); scope confirmed
- implementer: done — branch worktree-agent-a9fc4ea061daf1e67 @ c94dcd6; pytest 64 pass 5 skip, obd-core 256 pass; 17-case corpus agrees in TS and Python; regression over local originals NOT RUN by implementer (sent to reviewer)
- reviewer: APPROVE (repairs 0/2) — regression over 9 local originals: all exit 0, body equal to committed copies; minors: all-digit check-digit serials masked but not learned (scrub.ts:353, accepted trade-off from test 13b), corpus generator not committed (accepted)
- integrator: merged — fd81804; pnpm check PASS on main; tools/spike pytest 20 passed (not in pnpm check)
- stage: closed, APPROVE, merge fd81804
- NOT RUN: first real Trip 1 export through `python3 tools/spike/redact_vin.py` (owner, hardware)
- Next action: owner, run the redactor on the first Trip 1 recording and cite its result.
