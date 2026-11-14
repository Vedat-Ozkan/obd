# Car session checklist

One page for the trips in `docs/OWNER-QUEUE.md` (order of work, ADR-024). Each line names the queue row it serves; the full steps are in the spec that row cites. Mark each line PASS, FAIL or NOT RUN and bring the notes back.

## Before leaving the desk

- [ ] Install the new development build on the phone (B1). Start Metro: `cd apps/mobile && pnpm start`.
- [ ] Phone on power, capture folder chosen once (`Download/obd-captures`), dongle not paired in Android settings.
- [ ] First launch shows the beta consent sheet (a beta URL is set locally). Leave sharing off; beta is suspended.
- [ ] Only if doing the relay items: laptop within reach, `pnpm hil:smoke` ready in WSL2.
- [ ] Habit for every capture and charge log: type the car's real state in the note field first (for example "off, plugged in, charging"). Never the VIN.

## Trip 1: parked session (about 45 minutes)

**1. Does the car answer when off? (P14, decides trip 2)**
- [ ] Car off and plugged in. Car > Run check > Developer tools > Log a charge > Start. Note the message and the seconds until it stops. Expected: "the car did not answer" in about half a minute.
- [ ] Switch the car on (Ready, Park). Start again. Note whether it gets past "Starting the ELM327", then Disconnect.
- [ ] Write down which state answered.

**2. One fresh battery check, as a car you are checking (P5, P4, P6, P8, P9)**
- [ ] Add the Equinox a second time tagged Checking. Run check on that entry, Ready and Park.
- [ ] Screenshot the check screen with the unplug card (P8).
- [ ] Report opens under that entry: SOC, cell groups at rest (80), BMS capacity figure with its label, 12 V, codes, "recently cleared", capacity "Not measured", a verdict with its coverage list.
- [ ] Force-stop the app, reopen: the report is still under that entry and not under the other Equinox entry.
- [ ] The dongle reconnects by itself after reopening (persistent dongle A3). Note the seconds.

**3. Captures (P3)**
- [ ] Developer tools > Run capture: "Capture complete: 10 of 10 sent. Saved ...".
- [ ] Run codes report: two "Saved" lines, no dialog.
- [ ] Send `0100` before anything else in a fresh session: expect "ELM state unknown; send ATZ or ATI first".

**4. Module codes (P7)**
- [ ] Developer tools > Record module codes, once. Note the outcome for each of the five modules. `NO DATA` is not "no codes".

**5. Dongle behaviour (B1, the short list)**
- [ ] Disconnect, leave and re-enter the screen: it does not reconnect by itself.
- [ ] Unplug the dongle and plug it back: the app recovers.
- [ ] Open a check with the dongle unplugged: "Could not reach", and note the seconds.

**6. If the laptop is in reach: relay (P1, P2)**
- [ ] `pnpm hil:smoke`, paste its URL and token under Developer tools > Relay, let it run.
- [ ] From a relay session: a `2E` request is refused; a `04` request, tap Cancel. Do not approve Mode 04.
- [ ] Disconnect the relay with a read pending: the desk gets a prompt failure.

**7. If time remains**
- [ ] TalkBack on, walk Garage, Car, a report, the check screen (P12). Note anything unreadable.
- [ ] Car screen > Trends: note what it shows (P13; the spec defines no steps).
- [ ] Light and dark screenshots of Garage, Car, a report, the check screen (B1).

- [ ] Unplug the dongle before leaving the car.

## Trip 2: charge log (C1, then C2)

Run it in the car state that answered in step 1.

- [ ] **Driveway check, 25 minutes (C1):** start a charge log, screen off. After 5 minutes stop Metro at the desk. After 20 minutes press Disconnect. The notification stays visible and a file lands in the capture folder.
- [ ] **Overnight (C2):** SOC at or under 50 % if possible. Note the dash SOC and outside temperature. Start the log, screen off. Plug in the charger only when the notification says "Plug in the charger now". Leave it; it ends by itself after the rest that follows the charge.

## Trip 3: one 10-minute drive (R1, gates nothing)

- [ ] On the Checking entry, right after a parked check: Run a new check > Developer tools > Short drive > Start short drive (10 min). Drive normally; it stops by itself and the parked scan reruns.

## Back at the desk

Copy each saved file to `fixtures/recordings/chevrolet-equinox-ev-2024/<date>-<slug>.jsonl` without opening or re-saving it, then:

```bash
uv run tools/spike/redact_vin.py fixtures/recordings/chevrolet-equinox-ev-2024/<file>.jsonl
pnpm replay fixtures/recordings/chevrolet-equinox-ev-2024/<file>.redacted.jsonl
pnpm charge-log fixtures/recordings/chevrolet-equinox-ev-2024/<charge-log>.redacted.jsonl
pnpm drive-capture fixtures/recordings/chevrolet-equinox-ev-2024/<test-drive>.redacted.jsonl
```

- Charge log passes when the printout shows Gate PASS, three windows, both capacity figures with bands, and the power check.
- Drive passes when "Groups under load" reads `checked` with no flag and the skew bracket median is under 1.843 s. If it fails, the rule is not edited.
- Then hand the notes and file names to the lead to reconcile the records and delete the finished rows from the queue.
