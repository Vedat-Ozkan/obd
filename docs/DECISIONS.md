# Decisions

Short architecture decision records. Newest last. A decision can be reversed; when it is, add a new entry rather than editing the old one.

## Status index (a reader can stop here when a superseded ADR is only context)

| ADR | Status |
|---|---|
| 001 Android only until Phase 3 | Current |
| 002 No local GPU in Phases 0–2 | Restored for training by ADR-012 (battery models train on CPU); GPU work stays out of the app and bridge |
| 003 HIL bridge on a laptop | Amended by ADR-013: the phone is the bridge; laptop kept for the T0.2 spike and as fallback |
| 004 Equinox EV replaces Bolt; EV work behind a spike | Current (gate passed 2026-09-23) |
| 005 pnpm monorepo, strict TS, uv for Python | Current |
| 006 One frontier model per turn | Amended by ADR-012: the turn is the report summary / battery assistant |
| 007 BYOK; no backend until distribution | Amended by ADR-007 amendment (proxy prerequisite for paid LLM) and ADR-019 (beta upload backend only) |
| 008 Read-only toward the vehicle; Mode 04 only write | Current, enforced in code by the relay allowlist (ADR-013) |
| 009 App sold at a modest price | Current, as amended by 012/014: template report one-time; LLM feature needs a usage cap |
| 010 OBDb signalsets CC-BY-SA-4.0, contribute upstream | Current |
| 011 ML1–ML6 LLM fine-tuning track | **Withdrawn by ADR-012** |
| 012 Battery health is the product; gas-car diagnosis and fine-tuning withdrawn | Current, as amended by 014–016, 018 |
| 013 Phone is the bridge; MCP relay | Current |
| 014 Used-EV health check; Ultium first | Current, as amended by 018 (in-app diagnosis, PDF deferred) |
| 015 Equinox EV required; ICE cars optional bench | Current |
| 016 Measurement-first battery ML; LLM only explains | Current |
| 017 Committed recordings mask VIN serial | Current; raw-original commits up to `c88dffa` accepted by owner |
| 018 Battery diagnosis stays in the garage; PDF waits for beta | Current, as amended by 022 (labeled BMS capacity figure) and 023 (red-flag screen) |
| 019 Automatic beta upload via Cloudflare R2 + Worker | **Suspended by ADR-024** (built, not deployed) |
| 020 Hosted DeepSeek summary funded by optional rewarded ads | Summary path current, development only; **rewarded ads suspended by ADR-024** |
| 021 Android first, iOS-ready | Current (accepted 2026-09-28) |
| 022 Three check modes; test-drive check; charge log paused | Current, as amended by 023 (the drive's headline is cell groups under load, not pack resistance); 024: the existing full-session logger collects BM1/BM2 data on the owner's car, the redesign is not a prerequisite |
| 023 Buyer check: a red-flag screen from a parked scan, an optional short drive and a rescan | Current (accepted 2026-10-01), as amended by 024 (the drive is reached from Developer tools until confirmed on the car) |
| 024 Hardware before desk; the parked check is the product; beta upload and ads suspended | Current (accepted 2026-11-14) |

## ADR-001: Android only until Phase 3 (2026-09-16)

**Decision.** Build and test on Android. iOS is a Phase 3 stretch via EAS Build.
**Why.** Expo Go cannot load BLE, so every native change needs a development build. On Android that is an APK sideloaded from EAS or a local build; on iOS it needs an Apple developer account and a slower loop. The owner's phone is Android. Nothing in `obd-core` or `obd-diagnose` is platform-specific, so adding iOS later is app work only.

## ADR-002: No local GPU inference in Phases 0–2 (2026-09-16)

**Decision.** All LLM calls go to hosted APIs. The open-weight comparison arm in the eval uses a hosted provider. The two AMD GPUs are not part of the plan.
**Why.** Cost is not a constraint (a diagnostic turn is cents; personal use is single-digit dollars a month). ROCm on WSL2 supports RDNA3 only, so the RX 6600 needs workarounds; llama.cpp's Vulkan backend works but every hour spent there is an hour not spent on recordings and evals, which are what the portfolio rests on. Privacy is handled by redacting the VIN client-side. Offline use already covers everything except the narrative turn. Revisit only if Phase 3 benchmarking needs a model no host offers.

## ADR-003: The HIL bridge runs on a laptop near the car, not in WSL2 (2026-09-16)

**Decision.** `tools/hil-bridge` is a Python program run on the laptop, which sits in or next to the car on the home Wi-Fi. WSL2 on the desktop talks to it over HTTP at the laptop's LAN address (WSL2 is in mirrored networking mode, so no forwarding is needed).
**Why.** WSL2 has no Bluetooth stack, and the desktop is out of BLE range of the driveway anyway. `bleak` runs on Windows and Linux, so the laptop's OS does not matter. The cost is that hardware verification becomes a scheduled session rather than an on-demand check, which the workflow absorbs by ending every session with recordings. A later option is to make the phone app itself the bridge and delete the Python.

## ADR-004: Equinox EV replaces the Bolt EUV direction; EV work is Phase 2 behind a spike (2026-09-16)

**Decision.** The EV target is the 2024 Chevrolet Equinox EV. Battery-health work is Phase 2, gated by the Phase 0 hardware spike (T0.2). Verified signals are shown as verified; everything else is labeled as a candidate.
**Why.** The Bolt was never actually available, so the Equinox EV replaced it; community-verified signals for it are thin (six in OBDb, three flagged 2025+), so the spike costs a day rather than a month of building against assumptions.

## ADR-005: pnpm workspaces monorepo; TypeScript strict; `uv` for the one Python tool (2026-09-16)

**Decision.** One repo: `packages/*` for pure TypeScript, `apps/mobile` for Expo, `tools/hil-bridge` for Python managed by `uv`. vitest, ESM, named exports, zod at boundaries.
**Why.** The whole point of the architecture is that `obd-core` runs in three places; a monorepo keeps those three places on one version. Python is confined to the bridge because `bleak` is the most reliable cross-platform BLE library from a desktop and the bridge is tiny.

## ADR-006: One frontier model per turn, no routing tier; model and effort are eval parameters (2026-09-16)

**Decision.** The diagnostic turn is a single structured-output call. Default `claude-opus-5` with adaptive thinking. `claude-sonnet-5`, a hosted open-weight model, and effort levels are compared on the eval harness; the default changes only when the eval says so. Deterministic feature extraction decides whether a turn is needed at all.
**Why.** The original plan had a cheap classifier tier routing to a frontier tier. With turns costing cents, a router saves nothing and adds a component to evaluate. The deterministic layer already answers "is there anything to diagnose"; the frontier model's value is ranking and explanation, and that is what the eval measures. Caches are model-scoped, so one model also means one cache.

## ADR-007: BYOK for the API key; no backend until distribution (2026-09-16)

**Decision.** The user enters their own Anthropic key in the app; it lives in the secure store and is used directly from the device. No proxy server.
**Why.** A proxy adds hosting, auth, and abuse handling for zero users; the `LlmClient` interface keeps a later proxy a drop-in.
**Amended later on 2026-09-16.** The app is intended to be sold (ADR-009). BYOK stays for development and personal use, but a paid app cannot ask buyers for an Anthropic key, so the proxy moves from "if ever" to a prerequisite for the first paid release of the diagnostic feature.

## ADR-008: Read-only toward the vehicle; Mode 04 is the only write (2026-09-16)

**Decision.** The software sends diagnostic reads only. Clearing codes requires an explicit confirmation. No UDS writes, actuator tests, or coding, on any car, ever in this plan.
**Why.** Reads are safe by design. Writes to modules whose behavior we learned from forum posts are not, and the EV's modules control a high-voltage system. The reviewer rejects any write beyond Mode 04.

## ADR-009: The app will eventually be sold at a modest price; this shapes, but does not accelerate, the plan (2026-09-16)

**Decision.** Pricing and store work are Phase 3, after Phase 2 has a battery report that at least one other owner has run. Until then: code stays public (portfolio), the Play Store build is what gets sold, and the two features are priced differently because their costs differ.

- **EV battery health** needs no LLM call. Its marginal cost per user is zero, so a one-time purchase at a modest price works, and it is the feature with a precedent (LeafSpy).
- **Diagnostic engine** costs about $0.04 to $0.10 per turn in model fees. A one-time price cannot cover unbounded turns, so it needs a small monthly plan, a credit pack, or a turn cap included in the purchase. That decision waits for eval results: if the engine is not reliably useful on the eval, it is not sold at all.

**What changes now.** Nothing in Phases 0 to 2 except: the `LlmClient` seam must make a proxy a drop-in (already true), the case object must never carry the VIN off-device (already true), and the license split in ADR-010 is decided before any public push rather than "later".

**What does not change.** No accounts, no backend, no store listing, no payment code before Phase 3. Selling a diagnostic tool also raises the "not a substitute for a mechanic" wording from a footnote to a screen the user sees; that is a Phase 3 task too.

**Why modest.** The market is crowded and the AI entrants are funded, so charging is meant to cover the API bill and validate that anyone will pay, not to build a company.

## ADR-010: OBDb signalsets are vendored under CC-BY-SA-4.0, kept in their own directory, and corrections go upstream (2026-09-16)

**Decision.** Vehicle signal definitions imported from OBDb live under `packages/obd-core/vehicles/<make>-<model>/` with OBDb's LICENSE file and attribution. That directory, and any modified version of it we ship, stays CC-BY-SA-4.0. Application code that reads the JSON is under the project's own license. Signals we verify or correct on our cars are submitted to OBDb as pull requests.

**Why this is compatible with selling the app.** CC-BY-SA governs the data files, not the software that reads them, and it does not forbid commercial use. The obligations are attribution and that the data itself, including our improvements to it, remains available under the same license. Shipping the JSON inside a paid APK is fine as long as the JSON is attributed and available under CC-BY-SA, which it is by being public in the repo. This is a reading of the license terms, not legal advice; if the project ever incorporates, have a lawyer confirm it.

**Why contribute rather than hoard.** The verified PIDs are not the moat. Leaf PIDs have been public for a decade and LeafSpy is still the tool people buy, because the value is the app, the logging, the capacity estimate, and trust. Contributing makes the Equinox EV owner community, which is also the beta pool and the only marketing channel, more likely to try the app; hoarding buys a few months until someone posts the PIDs on the forum anyway. Signals discovered independently, without deriving from OBDb data, could legally be kept private; the decision is to contribute those too, for the same reason.

## ADR-011: Applied-ML experiments follow diagnosis and precede EV delivery (2026-09-20)

**Decision.** Proposed an LLM fine-tuning track, ML1–ML6 (matched baselines, an audited data pilot, supervised LoRA/QLoRA fine-tuning, held-out evaluation, serving experiments, and a portfolio report), inserted between Phase 1 and Phase 2. See [ML.md](ML.md).
**Withdrawn.** ADR-012 withdrew this track; BM1–BM9 in `docs/ML.md` replaced it with measurement-first battery ML.

## ADR-012: Battery health is the product; the gas-car diagnosis engine and LLM fine-tuning are withdrawn (2026-09-22)

**Decision.** The product is a battery-health app for hybrids, PHEVs, and EVs, with a deeper experience for GM Ultium vehicles (Equinox EV first). Delivery order is Phase 0 → Phase 2 (battery health) → BM1–BM6 (battery ML) → Phase 3. Specifically:

- **One app now, two listings later.** A single `apps/mobile` treats Ultium as a vehicle profile with extra screens. At store time, one codebase ships two listings (a general battery app and an Ultium app) through EAS build variants. No duplicate maintenance before there are users.
- **A basic, opt-in LLM in the app.** Every report renders from templates in code first: free, offline, deterministic, and always available. On top, an opt-in LLM writes a plain-language summary of the report and answers questions about the user's own data ("is my battery degrading?") by calling tools over their logs and citing the values it used. Every number in LLM output is checked against the data before display (BM5); a failed check falls back to the template. During development and beta the user supplies their own API key (BYOK, ADR-007); a paid release needs the thin proxy with a usage cap built into the price (ADR-007 amendment) before the LLM feature ships to buyers.
- **Two signal tiers.** Signals imported from OBDb signalsets are shown as "community, unverified". A vehicle is promoted to "verified" only when a recording from that vehicle is in the repo (own car, beta testers, inspection customers with consent, borrowed cars). Hard rule 1 still applies to every signal.
- **The Chrysler 200 and Elantra stay as core test cars.** They exercise the session, standard decoding, and the codes / "recently cleared" section that every battery report includes. The drive logger, feature extraction, diagnostic turn, and induced-fault protocol (T1.1–T1.8) are withdrawn.
- **ML1–ML6 are withdrawn and replaced by BM1–BM7** (extended to BM1–BM9 and re-scoped by ADR-016): dataset pipeline, partial-charge capacity estimation with calibrated intervals, imbalance anomaly detection, on-device deployment with drift monitoring, the LLM faithfulness and assistant eval, write-ups, and (stretch) distilling the hosted summary model into a small fine-tuned one. See [ML.md](ML.md).
- The report is written so it can be shown to a used-EV buyer and used in a paid inspection: "observed data", never "certified battery health".

**Why.** A market review (FEASIBILITY.md, Market check) found the AI gas-car diagnosis space crowded, while no consumer tool exists for Ultium battery health. The general hybrid/PHEV/EV app has more reach but faces incumbents; the Ultium experience is the differentiated one. Battery-focused ML (time series, uncertainty, anomaly detection, edge deployment) is applied ML that ships inside the product, instead of a fine-tuning track attached to a feature that was not going to be sold.

**Supersedes ADR-011.** Fine-tuning and serving experiments are withdrawn; the delivery order changes.
**Amends ADR-004.** EV work follows Phase 0 directly, still gated by T0.2 (Gate A) and now also by Ultium signal discovery in T2.3 (Gate B: a pack current or energy signal).
**Amends ADR-006 and ADR-007.** The LLM turn is now the report summary and the battery assistant instead of the gas-car diagnosis; model and effort remain eval parameters. BYOK for development and beta; the proxy remains a prerequisite for selling the LLM feature.
**Amends ADR-009.** The template report has zero marginal cost and can be sold one-time; the LLM feature has a per-use cost, so it needs a usage cap or small plan, decided at store time from measured cost per report and per question. Store work stays in Phase 3 and covers two listings.
**Restores ADR-002 for training by default.** Battery models are small and train on CPU. The BM7 stretch (distillation) states any GPU or rental cost in its spec before execution.

**Unchanged.** Read-only toward the vehicle, immutable recordings, sourced constants, core purity, BYOK for any development LLM use, the OBDb license handling in ADR-010.

## ADR-013: The phone is the hardware bridge; agents reach the car through an MCP server (2026-09-22)

**Decision.** After T0.8, the app gets a debug console (send a command, see the reply, record in the standard `.jsonl` format) and a relay mode: the app opens a WebSocket to a small relay in WSL2, and the relay exposes the dongle to agents as an MCP server. Tools include `send_command`, `start_recording` / `stop_recording`, and `list_signals`. The MCP server enforces a read-only allowlist in code: Mode 04 needs an explicit confirmation on the phone, and UDS writes (`2E`, `31`, `2F`) and anything outside the allowlist are rejected, regardless of what the agent asks. The Python laptop bridge is kept only for the T0.2 spike and as a fallback.

**Why.** Data gathering moves to the phone anyway (charging logs, beta testers, inspections), and nobody leaves a laptop in the car for a multi-hour charge. The phone already has a working BLE transport, React Native has WebSocket built in (no new native dependency), and WSL2 mirrored networking lets the phone reach the desktop. Exposing the car through MCP lets any agent drive signal discovery (T2.3) against real hardware, with safety enforced by the server rather than by the prompt.

**Costs.** The app must stay open in the car with the screen on during a relay session; the dongle accepts one connection at a time. The relay is a new component with its own tests.

**Amends ADR-003.** Takes the "phone as bridge" option now instead of later. **Unchanged:** ADR-008 (read-only toward the vehicle), which the allowlist now enforces in code.

## ADR-014: The product is a used-EV health check; Ultium is the first verified platform (2026-09-23)

**Decision.** The app is positioned as a **used-EV battery health check**: a buyer, seller, or inspector plugs in, scans, and gets a report that can be shown to the other party. The first and only verified platform at launch is **GM Ultium**: the 2024 Equinox EV (own car), then other Ultium models (Blazer EV, Silverado EV, Sierra EV, Hummer EV, Lyriq, Optiq, and, where they answer, Prologue and ZDX) as owners run the app and their recordings verify the signals. Other makes come later, one at a time, through beta testers and consented inspection customers (T2.9), in order of used supply. Tesla is out of scope until an adapter-cable path is specified, because it does not expose battery data through a plain OBD-II dongle. Every value in a report carries its tier (verified or community).

**Garage (user requirement, 2026-09-23).** The app is organised around a **garage**: the user adds vehicles, and every scan, charge log, and report belongs to a garage vehicle. A pre-purchase check on a car the user does not own also goes into the garage, tagged `checked` rather than `mine`; the tag can change if they buy it. Only supported vehicles can be added; for now that is the Ultium family. The picker lists Ultium models by model year. A model is `verified` once a recording from that model and year is in the repo (today: 2024 Equinox EV), and `beta` otherwise (community signals, labeled as such). On first connect the app confirms the car answers like the selected model (for example the battery module replies to the known SOC read) before showing battery data. An unsupported car cannot be added. Instead the user can register interest (make, model, year) and join the beta, which is how the next makes get chosen. The VIN stays on the device.

One store listing ("used-EV battery health check") is the default. A separate Ultium listing is optional at store time.

**Why.** The deep-research review of 2026-09-23 (`reports/Ultium battery app trajectory review.md`) found the used-EV and off-lease market growing through 2028 while Ultium new sales shrink (Equinox EV −41% in H1 2026). The demand is reassurance at purchase, which is multi-make by nature, and paid inspections, the largest income case, cannot turn away non-GM cars. Ultium stays first because the project's own recordings already go beyond public knowledge for it (80 cell-group voltages, per-module SOC, pack voltage and likely current on module 17), which is the depth a paid report needs.

**Amends ADR-012.** "One app now, two listings later" becomes one primary listing, with the Ultium listing optional. The general hybrid/PHEV scope stays possible but follows EVs; T2.8 becomes the garage and supported-vehicle picker; profiles for other makes are added per make as beta data arrives rather than as a bulk import, and only then become addable.
**Unchanged.** Signal tiers, the verification rule (hard rule 1), read-only toward the vehicle, templates first with the opt-in LLM, the phone relay and MCP (ADR-013), BM1–BM7.

## ADR-015: Equinox EV is the required Phase 0 vehicle; ICE cars are optional bench vehicles (2026-09-23)

**Decision.** Phase 0 hardware acceptance and recording-backed checks use the 2024 Equinox EV. The Chrysler 200 and Hyundai Elantra are available as optional BLE and generic OBD bench vehicles, but no task or milestone requires recordings or app runs on them. T0.8 proves the phone console with one successful `0100` and one exported, replayable recording from the Equinox EV. Future supported EV makes bring their own consented recordings through beta testing.

**Why.** ADR-014 limits the garage to supported vehicles, initially Ultium. Neither ICE car can be added to the product, so mandatory ICE sessions would test a path users cannot take. The two tracked Equinox spike recordings already exercise real ELM framing and replay. T0.4 and T0.5 use them for vehicle-backed checks and labeled synthetic fixtures for branches absent from those recordings; 11-bit CAN behavior needs a real recording when a supported vehicle using it is added. T0.7 tests the "recently cleared" branches with synthetic fixtures and does not require clearing codes on a car.

**Amends ADR-012.** Its statement that the Chrysler and Elantra are core test cars is historical, superseded here. **Amends the Phase 0 plan.** The Phase 0 ICE-car tasks were rescoped; `docs/PLAN.md` holds the current task set. Existing specs, review findings, and recordings remain historical evidence; no hardware verification is retroactively claimed.

**Unchanged.** Source every protocol constant, keep recordings immutable, keep `obd-core` pure, and require explicit confirmation before any Mode 04 write. The optional ICE bench does not expand the supported-vehicle garage.

## ADR-016: Measurement-first battery ML; the LLM only explains (2026-09-23)

**Decision.** The core ML work is building trustworthy measurements from the car's raw signals, each with an honest uncertainty, not asking a model or an LLM to interpret data. The ML track is organised around four pieces, all feasible with one car:

1. **Independent capacity estimator (BM2).** Integrate pack current (`17`/`2414`) over a partial charge and divide by the SOC change, where the SOC at both ends comes from **rested cell-group voltages mapped through an OCV curve learned from this car**, not from the BMS's SOC (dividing by BMS SOC mostly reads GM's own capacity number back). Explicit error budget; session-selection rules (roughly ≥ 30–50 % SOC covered, rested endpoints); incremental capacity (dQ/dV) as a secondary feature. The BMS figure (`27AF` ÷ SOC) is a comparison, not the reference.
2. **Resistance and a circuit model (BM8).** Effective DC resistance from current steps (charger start/stop, acceleration, regen) over fixed short windows, normalised for temperature and SOC; an equivalent-circuit model per cell group with a small learned residual, trained on voltage (self-labelling). Full RC-pair fits, impedance spectroscopy, and electrochemical models are out of reach at OBD polling rates.
3. **Per-cell-group analytics and fault detection (BM3).** Each of the 80 groups is compared with the other 79 (capacity, resistance, self-discharge while parked); detection is evaluated by injecting physics-based faults (internal short, capacity fade, connection resistance, sensor offset/drift) into real healthy logs, reporting detection versus severity, lead time, and false alarms per vehicle-day on untouched data.
4. **Bayesian capacity trend (BM2).** A Kalman filter or Gaussian process over per-session estimates, with each session's noise from the error budget. **Conformal prediction is demoted to a rolling-origin coverage check**: its guarantee assumes exchangeable data, and one car's sessions across seasons are not. Conformal calibration by vehicle becomes the lead method only with a fleet (leave-one-vehicle-out).

**Fine-tuning, stated honestly.** Legitimate training here: a lab-data prior for the capacity model, the circuit model's learned residual, and a same-data-budget benchmark of a small time-series foundation model against gradient boosting, reported as a comparison row even if (as expected on small data) it loses. BM7 distillation stays an optional privacy/offline experiment. Cross-vehicle SOH regressors and supervised deep fault detection wait for a fleet.

**The LLM's role.** The opt-in summary and assistant (T2.10, T2.11) only explain results the deterministic and statistical code already computed and checked (hard rule 11).

**Why.** The deep-research review of 2026-09-23 (`reports/Battery ML depth beyond LLM wrappers.md`) found that with one car there is no ground-truth capacity label, so the hard and valuable work is constructing one, and that hiring signals for battery ML reward field-data measurement with rigorous evaluation over model novelty.

**Amends ADR-012** (ML track contents) and the BM table in `docs/ML.md`. **Unchanged:** provenance, grouped splits, real/synthetic separation, NOT RUN semantics.

## ADR-017: Committed recordings mask the VIN serial; originals stay local (2026-09-23)

**Decision.** Every recording committed under `fixtures/recordings/` is a `<date>-<slug>.redacted.jsonl` copy written by `tools/spike/redact_vin.py`. In it, VIN characters 12–17 (the serial) are masked in place with ASCII `0`, and characters 1–11 are kept. Characters 1–11 identify make, model, model year, and plant, which ADR-014's "verified by model and year" needs; many vehicles share them, unlike the serial. The unredacted original stays on the owner's disk, gitignored and never edited.

**Hard rule 2.** The copy is derived by a tested script, never by hand, and the original is not modified. The copy's final meta line records the source file's SHA-256 and the script version, so provenance is checkable. Every original line keeps its number, so line citations carry over.

**VIN locations covered.** `0902` replies (`49 02 01` + 17 bytes). Mode 22 DID `4193` replies (`62 41 93`, then the VIN four times back to back at payload indices 3, 20, 37 and 54; all four serial windows masked), found on module `17` in the discovery recordings. A safety net refuses output if a learned serial survives anywhere. The fixture redactor also refuses (exit 1, no output) on: an incomplete 0902/4193 reply, an orphan or out-of-sequence CF, any `ATH0` TX, hex replies before the first TX, and any `22 F190` TX (reply layout never captured on hardware). Frames split on `\r`, `\n` and `>`; hex is case-insensitive.

**Citations.** A citation of `<date>-<slug>.jsonl` line N in a closed spec or task record refers equally to `<date>-<slug>.redacted.jsonl` line N. SHA-256 values cited there are of the originals.

**Git history.** Commits up to `c88dffa` still contain the unredacted spike files. The owner accepted this instead of a history rewrite, which stays possible before any public push.

**Follow-ups (not implemented).** Redact at source in the phone console export, the relay, and `hil:smoke`.

**Refines ADR-014** ("the VIN stays on the device"): committed fixtures carry at most the first 11 VIN characters. **Amends AGENTS.md hard rule 2.**

## ADR-018: Battery diagnosis stays in the garage; PDF export waits for beta (2026-09-24)

**Decision.** The app calls this feature **battery diagnosis**. Tapping Run battery diagnosis starts a fresh read-only scan and saves an internal report under the selected garage vehicle's stable entry ID. The garage opens that car's report history and detail in the app. An entry tagged `checked` uses the same diagnosis as one tagged `mine`. Alpha does not create a separate user-facing report file or PDF, or offer report sharing. Consider PDF export in beta after the in-app report and privacy behavior are verified. Private scan recordings kept for replay and internal report persistence are implementation data, not user-facing exports.

**Evidence and limits.** A report shows only values the scan or a completed charge log supports, with source and signal tier. A snapshot can show SOC, cell observations, 12 V adapter supply and codes where they answer; it does not certify battery health. Capacity says NOT MEASURED until a completed charge log and reviewed estimator exist. Missing or partial replies remain visible as missing evidence. A report never borrows measurements from another garage entry or scan.

**Amends ADR-014 and the Phase 2 plan.** The used-EV positioning and `mine`/`checked` garage distinction remain, while the former “pre-purchase report” label, separate report/share flow, and alpha PDF expectation are superseded. T2.6 builds the in-app report and per-car history; T2.7 covers the `checked` entry flow and remaining diagnosis coverage. Historical specs and verification evidence stay unchanged.

## ADR-019: Beta data uploads automatically after one consent, through a Cloudflare R2 bucket and a small Worker (2026-09-25, Accepted)

**Status.** Accepted by the owner on 2026-09-25, with the amendments in `docs/specs/T2.9-beta-data-upload.md` §Decisions: `checked` garage entries upload too, disclosed in the consent text (the tester consents for their scan), and uploads use any network, disclosed, with no `expo-network`.

**Decision.** The owner changed T2.9 on 2026-09-25 from files coming back by a user-initiated share to automatic upload. This ADR replaces the PLAN T2.9 line "No backend: files come back by user-initiated share."

- **Consent.** A beta tester sees one plain-language consent screen with one "Share my data to improve the app" switch, default off. The app records a consent version, and changing the consent text requires a new version, which asks again. After consent, every run's recording uploads, or queues offline and retries, with no extra taps (the owner's one-and-done rule). This covers capture, codes scan, battery scan and charge log. A Garage switch stops sharing and discards anything still queued. "Delete my data" deletes every uploaded object and leaves a tombstone.
- **Scrub on the phone.** Before a file is queued, the phone masks:
  - the VIN serial (the `redact_vin.py` rules, ported to TypeScript and tested against the script, plus any check-digit-valid VIN);
  - Mode 22 identification DIDs `F180`–`F1FF` (part and serial numbers);
  - Mode 09 infotypes without a reviewed layout;
  - the odometer;
  - any typed note.

  The file keeps relative time only. Its provenance line carries the month, the consent version, the app version, the garage model and year, and random tester and vehicle keys that are not derived from the VIN. The upload is refused if a learned VIN serial survives anywhere.
- **Backend.** One Cloudflare R2 bucket behind a small Worker (`tools/beta-backend`).
  - There are no accounts. Each install generates an id and a secret, and the Worker stores only the secret's SHA-256.
  - Uploads go in parts of 16 MiB or less, with a manifest last.
  - Per-install daily and global byte caps and a daily registration cap bound the cost.
  - An R2 lifecycle rule deletes files 24 months after upload.
  - The only secret is the Worker's admin token, kept as a Worker secret and in the owner's gitignored `.env`.
  - The app needs no SDK and no new native module. Uploads use any network, and the consent text says so.
- **Intake.** `pnpm beta:intake` downloads complete files and validates them with zod. It refuses any file the current scrubber would still change. Accepted files go under gitignored `fixtures/recordings/<model>-beta-<key>/` as local originals, and `tools/spike/redact_vin.py` makes the `.redacted.jsonl` copy beside them. Intake also deletes local copies for tombstoned testers and past retention. Beta recordings are not committed. A specific file is published only with that tester's separate written OK.

**Why.** Testers will not remember to share files, and the ML work (BM1–BM3) needs every charge log and scan, with provenance. The architect compared Cloudflare R2 plus a Worker, Supabase, and a self-hosted VPS on cost at 10–50 testers, deletion, retention, auth without accounts, abuse limits, secrets and the app's needs. R2 plus a Worker was the cheapest (the architect's recollection of prices: about $0 to $1.30 a month at 50 testers in year one; the owner verifies before creating the account). It is also the only option with retention enforced by the platform, and it needs only JS on the phone.

**Amends ADR-007 and ADR-009** ("no backend", "no accounts, no backend … before Phase 3") for beta data only. There are still no accounts, payments or LLM proxy. **Amends ADR-014** ("the VIN stays on the device"): uploads carry at most VIN characters 1–11, as committed fixtures do under ADR-017. A beta recording can make a model `verified` only if its tester agreed to publication. **Amends ADR-017 and AGENTS.md hard rule 2 in practice:** `pnpm beta:intake` is a recording tool. Deleting a tester's local copies on their request or at retention is the one allowed removal of a recording. **Unchanged:** read-only toward the vehicle (T2.9 sends no command to a car), `obd-core` purity (the scrubber and schema are pure TypeScript), immutable recordings, and split-by-vehicle-and-session (`docs/ML.md`).

## ADR-020: Hosted DeepSeek summary funded by optional rewarded ads (2026-09-26, Accepted)

**Decision.** T2.10 has no BYOK flow. The initial model candidate is DeepSeek Flash behind a separate, server-held-key summary backend. After a separate explicit consent naming DeepSeek and processing/storage in the People's Republic of China, the app may send only a minimized VIN-free projection of a typed battery report. The offline template is always available. A user may choose a rewarded ad for one summary use; only a verified server-side ad callback grants credit. The server limits use and spend, and the phone checks every generated number and citation against the local report before display. DeepSeek is a candidate until the required live eval and user-visible checks pass. The owner approved a US$5 cumulative live-evaluation cap; no production spending cap or deployment was approved.

**Why.** The owner does not want users to bring API keys. At current listed DeepSeek prices, a short summary may cost a fraction of a cent, but actual token use, ad fill, ad revenue, backend cost and model faithfulness must be measured. Subscription access with a monthly allotment is a possible later product with recurring value; T2.10 does not implement payments. The offline template retains the useful battery evidence when consent, ads, network or the provider is unavailable.

**Amends ADR-006, ADR-007, ADR-009, ADR-012 and ADR-019.** T2.10 moves the thin LLM proxy from Phase 3 into Phase 2 and replaces its Anthropic/BYOK default and Anthropic-specific cache-hit acceptance metric with a DeepSeek candidate and provider-neutral usage evidence. ADR-019's beta upload backend remains separate, with separate consent and credentials. A paid subscription, production pricing and a production cost ceiling remain Phase 3 decisions. No subscription usage, Claude login token, or user API key is used as a product credential.

## ADR-021: Android first, iOS-ready (2026-09-28, Accepted)

**Decision.** Android is the only built and tested target until Phase 3. UI code follows Material 3 and Android Core app quality, and follows Apple's Human Interface Guidelines where the platforms differ. Platform-only APIs stay behind small interfaces: `foregroundService`, and the `SaveTargets`/`StreamTargets` folder picker. The navigation stack is plain state; native-stack navigation for the iOS back-swipe is revisited when iOS work starts.

**Why.** The owner wants iOS later. Keeping the UI cross-platform, and keeping Android-only features behind interfaces, makes iOS a second implementation of a few adapters rather than a rewrite. Known iOS gaps to spike before promising parity:
- background BLE for multi-hour charge logs;
- the folder picker (Files or share sheet instead);
- background relay mode;
- App Tracking Transparency and a privacy manifest if rewarded ads ship (ADR-020).

**Amends ADR-001.** Build and test stay Android-only; the iOS-readiness rules above apply to new UI work from the X-2026-09-28 redesign on.

## ADR-022: Three check modes; a test-drive check for resistance; the overnight charge log is paused for redesign (2026-09-28, Accepted)

**Decision.** The battery diagnosis offers three modes, each measuring what its duration can support:

1. **Parked scan** (about 2 min, `mine` and `checked`): SOC, cell spread, 12 V and codes as today (ADR-018), plus the BMS capacity figure `27AF` ÷ SOC once `27AF` is promoted to verified in a checked-in profile. The report labels it "reported by the car's battery system, not independently measured". Capacity stays NOT MEASURED.
2. **Test-drive check** (new, optional, about 15–20 min of normal driving, `mine` and `checked`): one tap before driving, then no interaction until it stops by itself. It measures effective pack resistance from current steps (acceleration, regen) and flags cell groups that sag further under load than the other 79 (ADR-016 piece 2, BM8; piece 3, BM3). Results carry pack temperature and are compared only within temperature bins.
3. **Overnight charge log** (optional, owners): the independent capacity estimate (ADR-016 piece 1, BM2). **Paused** until its collection method is redesigned. The one-tap T2.4 logger stays in the app as is.

**Why.** Capacity needs a large, rested SOC change: at 40 % ΔSOC a 1 % SOC error costs about 2.5 % capacity, while a 20-minute drive covers roughly 5–8 %, so the same error costs about 20 % (`docs/ML.md` BM2). A drive also ends with an unrested pack, so the end SOC could only come from the BMS. Resistance is the opposite: every acceleration is a sample, no rest is needed, and it does not borrow GM's model. Buyers of a `checked` car cannot run a multi-hour charge; they can take a test drive. The owner also doubts users will keep a phone and dongle attached through a long charge (2026-09-28).

**Open, for the charge-log redesign.** Owner idea (2026-09-28): connect only at the two ends of an overnight charge. Both ends can be rested (parked before plug-in, hours after the charge ends), which suits OCV-anchored SOC. What is missing is the charge that went in: current integration needs the whole session, `27AF` is the BMS's own estimate (discovery §7.5), and charger-reported kWh (the Gate B fallback) carries charger losses and a wider band. A cumulative charge or energy throughput counter on the BECM would close the gap; none is verified. Decide in a new task before BM1/BM2 depend on it.

**Amends ADR-018** (the parked scan shows the labeled BMS figure; capacity measured only by a charge log remains NOT MEASURED) and the Phase 2 milestone in `docs/PLAN.md` (the charge-log capacity item is paused; T2.12–T2.13 added). **Unchanged:** read-only toward the vehicle (hard rule 5), hard rule 1 sourcing for every DID and scaling, and BM1–BM3 still need charge data.

## ADR-023: Buyer check: a red-flag screen from a parked scan, an optional short drive and a rescan (2026-10-01, Accepted)

**Decision.** Owner, 2026-10-01. A buyer should reach a verdict in 10–30 minutes, at relative confidence, not absolute.

1. **Red-flag screen.** A check ends in one of three outcomes: "No red flags found", "Ask about this", or "Red flag: get it inspected". It is always shown with a coverage list: each check, whether it ran, and why not if it did not. The worst finding sets the outcome. "No red flags found" needs the core checks (codes read, cell groups at rest) to have run and always means "among the checks listed"; otherwise the headline is "Check incomplete". It is not a score, a grade or a health certificate.
2. **Rating basis.** Until fleet data exists, findings rest on self-comparison (each cell group against the other 79 in the same pack) and on limits labeled "project policy", as the codes rating already is (`packages/obd-battery/src/rating.ts`). Each limit is a named constant, written in a spec with the recordings it was set from before it is applied.
3. **Parked scan** (about 1 min) gains the 80 cell-group voltages over a few cycles, the labeled BMS capacity figure `27AF` ÷ SOC (ADR-022; shown, not judged, until a reference is sourced), and the raw pack temperature sensors' agreement.
4. **Drive** (optional, 10 or 20 min). Its headline is each cell group's sag under load against the other groups, followed by an automatic codes rescan compared with the pre-drive scan. Absolute pack resistance is recorded, not shown.
5. **Manufacturer codes per module** (UDS service `19`, ReadDTCInformation) move from Phase 3 into Phase 2. Read-only, default session only, on the five modules recorded as answering (`17`, `28`, `40`, `45`, `CB`). The report shows code and status only.

**Why.** The report gave a buyer four "Not rated" areas out of five and no overall answer. The two 2026-09-30 test drives (`fixtures/recordings/chevrolet-equinox-ev-2024/2026-09-30-test-drive.redacted.jsonl` and `-2`) showed which measurements hold up in the time available:
- Absolute pack resistance failed T2.12's criterion G3: the step estimate's interquartile range was 214–313 % of its median, and there is no sourced reference resistance or verified temperature to label it with (`docs/test-drive-2026-09.md`).
- Comparing each cell group with the other 79 needs no outside reference. One car gives no ground truth for absolute health; it does give 79 references for each group.
- Capacity cannot be measured in a drive (ADR-022). The BMS figure is the only capacity number a buyer can get, so it is shown with its label.
- Components other than the battery can only be covered through what the car reports in codes, and standard OBD codes are a small part of that.

**Limits to state in the app and the specs.** Self-comparison cannot see a pack that has degraded evenly. Policy limits are set from one healthy car, and their sensitivity is shown only on injected faults (hard rule 11: synthetic and real results in separate tables; the drive rule is written before the confirming drive). A flagged group may be a sensor offset, which is why the wording is "get it inspected".

**Amends.**
- ADR-018: "does not certify battery health" and `health: not-assessed` stay; the report now carries the red-flag screen with its coverage list. A post-drive report may point to the pre-drive report of the same garage entry; each still cites only its own recording.
- ADR-022 mode 2: the headline changes from pack resistance to cell groups under load plus the rescan. Temperature bins wait for a verified temperature scaling (T2.17). The drive's AI summary (owner, 2026-09-29) is deferred.
- `docs/PLAN.md`: the Phase 2 milestone, the T2.13 row, new rows T2.14–T2.18, and the Phase 3 `19 02` bullet (enumerating further modules stays in Phase 3).

**Unchanged.** Read-only toward the vehicle (hard rule 5, ADR-008): service `19` is a read, and no session change is made for it. Hard rule 1: no `19` decode before a capture from the car, no temperature in °C before T2.17. Signal tiers (ADR-014), measurement-first ML (ADR-016), VIN masking (ADR-017). Measured capacity stays NOT MEASURED without a charge log; the charge log stays paused and owner-only (ADR-022). The rating chips and the AI summary are not changed by this ADR.

## ADR-024: Hardware before desk; the parked check is the product; beta upload and ads suspended (2026-11-14, Accepted)

**Decision.** Owner, 2026-11-14, after a whole-project review.

1. **Hardware before desk.** No new desk task starts while more than three merged tasks are waiting for a phone or car check (`docs/OWNER-QUEUE.md`). Until the queue is below that, the only desk work is a fix that unblocks a queued check, or work that needs no car at all (item 5).
2. **The parked check is the product.** The main path is garage, parked scan, report with the red-flag screen, and codes. The charge log and the short drive stay in the app behind Developer tools until each has passed on the car (spec `X-2026-11-14-parked-check-first`). The relay and the AI summary stay development-only, as they already are.
3. **Beta upload and rewarded ads are suspended.** No further work on ADR-019's backend or ADR-020's ad path, and no deployment, until the parked check is verified on the phone and a tester is lined up. The app hides the beta prompt while no backend is configured.
4. **Charge data comes from the existing logger.** The full-session T2.4 logger collects BM1/BM2 data on the owner's car; ADR-022's two-ends redesign is a later usability question, not a prerequisite. First settle on the car whether it answers diagnostics while switched off and charging (spec `X-2026-11-14-car-not-answering`).
5. **One measured LLM result.** The approved paid comparison (T2.11b Stage 2, inside the US$5 cap of ADR-020) is run once and its results recorded with n. Until then the project claims only the structural check for the summary and assistant, not faithfulness.
6. **One tool.** The second, Codex-run copy of the loop (`CODEX.md`, `.codex/`) and the two-tool handoff rules are retired. `codex exec` stays as an option for mechanical fixes.

**Why.** Measured on 2026-11-14:
- The last car session was 2026-09-30. 108 of 232 commits came after it, all at the desk; `docs/OWNER-QUEUE.md` held 32 open owner items and main was 48 commits ahead of origin.
- No charge log has succeeded. In the three 2026-09-28 attempts the car never answered `0100`; the adapter's `UNABLE TO CONNECT` arrived 5.35–5.57 s after the request and the 5 s session timeout hid it (63 attempts in the local recordings).
- The defects that got past review were found on the phone (the Metro resolver failure after T0.8b's approval, the charge-log starts). Review caught logic defects; it cannot see the device.
- None of the showcase claims has a measured result: no dataset or model (`docs/ML.md`), no `pnpm eval`, no recorded live model output, and the one prompt-injection case replays a hand-written reply.
- 35 % of commits touched only documents and records; documents added (31k lines) exceed source added (24k).

**Amends.** ADR-019 and ADR-020 (suspended as above). ADR-022 (item 4). ADR-023 and T2.18 (the drive is started from Developer tools; the drive rule stays "unconfirmed" until one confirming drive, which no longer gates anything else). `docs/PLAN.md` dates: Phase 2 and BM dates are void until the first real charge log exists. `docs/WORKFLOW.md` (items 1 and 6, and the size limits there).

**Unchanged.** Hard rules 1–11. Read-only toward the vehicle. Simulated runs (`tools/sim/`) still close nothing; they are the desk check before a phone check, not a replacement for it.
