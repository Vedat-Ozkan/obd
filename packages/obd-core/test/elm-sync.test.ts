import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Elm327Session, ElmSessionError, type ElmResponse } from "../src/elm/session.js";
import { latin1Decode, latin1Encode, parseRecording, type RecordingLine } from "../src/recording/format.js";
import type { Transport } from "../src/transport/types.js";
import { genericProfile } from "../src/vehicles/profile.js";

const ARTIFACT = "/tmp/x-2026-12-elm-sync.md";
const table: string[] = ["| case | writes | result |", "|---|---|---|"];
const note = (name: string, writes: readonly string[], result: string) => {
  table.push(`| ${name} | ${writes.join(", ")} | ${result} |`);
  writeFileSync(ARTIFACT, `${table.join("\n")}\n`);
};

function load(rel: string): RecordingLine[] {
  return parseRecording(readFileSync(fileURLToPath(new URL(`../../../${rel}`, import.meta.url)), "latin1"));
}
const spike = load("fixtures/recordings/chevrolet-equinox-ev-2024/2026-09-22-spike.redacted.jsonl");
const chargeLog2 = load("fixtures/recordings/chevrolet-equinox-ev-2024/2026-09-28-charge-log-2.redacted.jsonl");

type Reply = (cmd: string) => readonly string[] | undefined;

class Scripted implements Transport {
  readonly writes: string[] = [];
  private cb: ((b: Uint8Array) => void) | undefined;
  constructor(public reply: Reply) {}
  write(bytes: Uint8Array): Promise<void> {
    const cmd = latin1Decode(bytes).replace(/\r$/, "");
    this.writes.push(cmd);
    const chunks = this.reply(cmd);
    if (chunks !== undefined) {
      setTimeout(() => {
        for (const c of chunks) this.push(c);
      }, 5);
    }
    return Promise.resolve();
  }
  push(text: string): void {
    this.cb?.(latin1Encode(text));
  }
  onData(cb: (b: Uint8Array) => void): () => void {
    this.cb = cb;
    return () => {
      this.cb = undefined;
    };
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
}

const ATZ_REPLY = ["ATZ\r", "ü", "\r\rELM327 v1.5\r\r>"];
const OK = ["OK\r\r>"];

function replyFor(overrides: Record<string, readonly string[] | undefined>): Reply {
  return (cmd) => {
    if (Object.hasOwn(overrides, cmd)) return overrides[cmd];
    if (cmd === "ATZ") return ATZ_REPLY;
    if (cmd === "ATI") return ["ELM327 v1.5\r\r>"];
    if (cmd === "ATDPN") return ["A0\r\r>"];
    if (cmd === "ATRV") return ["12.7V\r\r>"];
    if (cmd === "0100") return ["7E8 06 41 00 80 00 00 01\r\r>"];
    return OK;
  };
}

async function rejection(p: Promise<unknown>): Promise<unknown> {
  return p.then(
    () => {
      throw new Error("expected a rejection");
    },
    (e: unknown) => e,
  );
}

async function settle(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

async function send(s: Elm327Session, cmd: string, ms = 20, opts?: { retry?: boolean }): Promise<ElmResponse> {
  const p = s.send(cmd, opts);
  await settle(ms);
  return p;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("ELM sync: identity on ATZ/ATI", () => {
  it.each([
    ["echo only", ["ATI\r\r\r>"]],
    ["OK", OK],
    ["NO DATA", ["NO DATA\r\r>"]],
    ["unrelated text", ["HELLO\r\r>"]],
    ["bare >", [">"]],
  ])("1/2. %s as the ATI reply leaves the lock set and blocks 0100 with no write", async (name, reply) => {
    vi.useFakeTimers();
    const t = new Scripted(replyFor({ ATI: reply }));
    const s = new Elm327Session(t);
    await send(s, "ATI");
    const written = t.writes.length;
    expect(await rejection(s.send("0100"))).toMatchObject({ kind: "blocked" });
    expect(t.writes).toHaveLength(written);
    note(`2. ATI reply: ${name}`, t.writes, "0100 blocked, no byte written");
  });

  it("1. a bare > as the ATZ reply keeps 0100 blocked and init fails on ATZ", async () => {
    vi.useFakeTimers();
    const t = new Scripted(replyFor({ ATZ: [">"] }));
    const s = new Elm327Session(t);
    const init = rejection(s.init(genericProfile));
    await settle(20);
    expect(await init).toMatchObject({ kind: "init", command: "ATZ" });
    expect(await rejection(s.send("0100"))).toMatchObject({ kind: "blocked" });
    expect(t.writes).toEqual(["ATZ"]);
    note("1. bare > as ATZ reply", t.writes, "init throws on ATZ; 0100 blocked");
  });

  it("2. the genuine ATZ reply from spike lines 4-8 clears the lock", async () => {
    vi.useFakeTimers();
    const rx = spike
      .filter((l) => l.dir === "rx")
      .slice(0, 3)
      .map((l) => l.data);
    const t = new Scripted((cmd) => (cmd === "ATZ" ? rx : OK));
    const s = new Elm327Session(t);
    await send(s, "ATZ");
    expect((await send(s, "ATE0")).kind).toBe("ok");
    note("2. spike ATZ reply", t.writes, "ATE0 written after identity");
  });

  it("3. a late stale > while ATZ is pending, then the real reply, does not unlock a later command", async () => {
    vi.useFakeTimers();
    const t = new Scripted(() => undefined);
    const s = new Elm327Session(t);
    const z = s.send("ATZ");
    await settle(1);
    t.push(">");
    await settle(1);
    expect((await z).kind).toBe("data");
    t.push(ATZ_REPLY.join(""));
    await settle(1);
    expect(await rejection(s.send("ATE0"))).toMatchObject({ kind: "blocked" });
    expect(t.writes).toEqual(["ATZ"]);
    note("3. stale > then real reply", t.writes, "ATE0 blocked");
  });
});

describe("ELM sync: STOPPED and LV RESET", () => {
  const unlocked = async (overrides: Record<string, readonly string[] | undefined>) => {
    vi.useFakeTimers();
    const t = new Scripted(replyFor(overrides));
    const s = new Elm327Session(t);
    await send(s, "ATZ");
    return { t, s };
  };

  it("4. STOPPED as the second error line is the reported error", async () => {
    const { t, s } = await unlocked({ "22 2AF5": ["?\rSTOPPED\r\r>"] });
    const r = await send(s, "22 2AF5");
    expect(r.kind === "error" && r.error.kind).toBe("stopped");
    note("4a. ? then STOPPED", t.writes, "error stopped");
  });

  it("4. LV RESET after CAN ERROR is not retried", async () => {
    const { t, s } = await unlocked({ "22 2AF5": ["CAN ERROR\rLV RESET\r\r>"] });
    const r = await send(s, "22 2AF5", 2000);
    expect(r.kind === "error" && r.error.kind).toBe("lv-reset");
    expect(t.writes.filter((w) => w === "22 2AF5")).toHaveLength(1);
    note("4b. CAN ERROR then LV RESET", t.writes, "one write, lv-reset");
  });

  it("5a. an unsolicited LV RESET while idle blocks writes until identity and resets header belief", async () => {
    const { t, s } = await unlocked({});
    const before = t.writes.length;
    t.push("LV RESET\r\r>");
    await settle(1);
    expect(await rejection(s.send("0100"))).toMatchObject({ kind: "blocked" });
    expect(t.writes).toHaveLength(before);
    expect(await rejection(s.send("ATSH DA17F1"))).toMatchObject({ kind: "blocked" });
    await send(s, "ATI");
    expect((await send(s, "0100")).kind).toBe("data");
    note("5a. LV RESET idle", t.writes, "blocked, then ATI identity, 0100 written");
  });

  it("5b. LV RESET during the CAN ERROR retry delay stops the retry", async () => {
    const { t, s } = await unlocked({ "22 2AF5": ["CAN ERROR\r\r>"] });
    const q = rejection(s.send("22 2AF5"));
    await settle(50);
    t.push("LV RESET\r\r>");
    await settle(1000);
    expect(await q).toMatchObject({ kind: "blocked" });
    expect(t.writes.filter((w) => w === "22 2AF5")).toHaveLength(1);
    note("5b. LV RESET in retry delay", t.writes, "retry blocked, one write");
  });

  it("5c. LV RESET as a second prompt in the chunk of an ATI reply leaves the lock set", async () => {
    const { t, s } = await unlocked({ ATI: ["ELM327 v1.5\r\r>LV RESET\r\r>"] });
    await send(s, "ATI");
    expect(await rejection(s.send("0100"))).toMatchObject({ kind: "blocked" });
    note("5c. LV RESET as second prompt", t.writes, "0100 blocked after ATI");
  });

  it("5d. an unsolicited ERR94 also fails closed", async () => {
    const { t, s } = await unlocked({});
    t.push("ERR94\r\r>");
    await settle(1);
    expect(await rejection(s.send("0100"))).toMatchObject({ kind: "blocked" });
    note("5d. ERR94 idle", t.writes, "0100 blocked");
  });

  it("6. a timed-out ATZ clears protocol-7 and custom-header belief until ATSP7 is acknowledged", async () => {
    const { t, s } = await unlocked({});
    expect((await send(s, "ATSP7")).kind).toBe("ok");
    expect((await send(s, "ATSH DA17F1")).kind).toBe("ok");
    t.reply = replyFor({ ATZ: undefined });
    const z = rejection(s.send("ATZ"));
    await settle(6000);
    expect(await z).toMatchObject({ kind: "timeout" });
    t.push(">");
    await settle(1);
    const written = t.writes.length;
    expect(await rejection(s.send("ATSH DA17F1"))).toMatchObject({ kind: "blocked" });
    expect(t.writes).toHaveLength(written);
    expect((await send(s, "ATSP7")).kind).toBe("ok");
    expect((await send(s, "ATSH DA17F1")).kind).toBe("ok");
    note("6. timed-out ATZ", t.writes, "ATSH blocked until ATSP7 acknowledged");
  });
});

describe("ELM sync: 0100 answer", () => {
  const init = async (reply0100: readonly string[] | undefined, protocol: "0" | "6" = "0") => {
    vi.useFakeTimers();
    const t = new Scripted(replyFor({ "0100": reply0100 }));
    const s = new Elm327Session(t);
    const p = s.init({ ...genericProfile, protocol }).then(
      (r) => r,
      (e: unknown) => e,
    );
    await settle(25000);
    return { result: await p, t };
  };

  it("7. a 41 00 answer passes; idBits come from the 41 00 frame when another ECU answers first", async () => {
    const { result, t } = await init(["18DAF1CB 03 7F 01 12\r7E8 06 41 00 80 00 00 01\r\r>"]);
    expect(result).toMatchObject({ idBits: 11, fellBack: false });
    note("7. 41 00 passes", t.writes, "init ok");
  });

  it.each([
    ["7F 01 12", ["7E8 03 7F 01 12\r\r>"]],
    ["41 05", ["7E8 03 41 05 5A\r\r>"]],
    ["short bitmap", ["7E8 05 41 00 80 00 00\r\r>"]],
    ["NO DATA", ["NO DATA\r\r>"]],
  ])("7. %s fails init with the matching response", async (name, reply) => {
    const { result, t } = await init(reply, "6");
    expect(result).toBeInstanceOf(ElmSessionError);
    const e = result as ElmSessionError;
    expect(e).toMatchObject({ kind: "init", command: "0100" });
    note(`7. 0100 ${name}`, t.writes, `init fails (${e.response?.kind ?? "none"})`);
  });

  it("7. a silent 0100 fails init as a timeout", async () => {
    const { result, t } = await init(undefined);
    expect(result).toMatchObject({ kind: "timeout", command: "0100" });
    note("7. silent 0100", t.writes, "timeout");
  });

  it("8. UNABLE TO CONNECT split across chunks (recorded chunking) fails init as an adapter reply", async () => {
    const lines = chargeLog2.filter((l) => l.dir === "rx" || l.dir === "tx");
    const at = lines.findIndex((l) => l.dir === "tx" && l.data === "0100\r");
    const chunks: string[] = [];
    for (const l of lines.slice(at + 1)) {
      if (l.dir !== "rx") break;
      chunks.push(l.data);
    }
    const { result, t } = await init(chunks);
    const e = result as ElmSessionError;
    expect(e).toMatchObject({ kind: "init", command: "0100" });
    expect(e.response?.kind === "error" && e.response.error.kind).toBe("unable-to-connect");
    note("8. UNABLE TO CONNECT split", t.writes, "init fails, unable-to-connect");
  });
});

describe("ELM sync: error responses carry no frames", () => {
  it("9. an error response with reassembled frames in raw has frames []", async () => {
    vi.useFakeTimers();
    const t = new Scripted(replyFor({ "22 2AF1": ["7E8 04 62 2A F1 12\rCAN ERROR\r\r>"] }));
    const s = new Elm327Session(t);
    await send(s, "ATZ");
    const r = await send(s, "22 2AF1", 20, { retry: false });
    expect(r.kind).toBe("error");
    expect(r.frames).toEqual([]);
    expect(r.raw).toContain("7E8");
    note("9. error carries frames in raw", t.writes, "frames []");
  });
});
