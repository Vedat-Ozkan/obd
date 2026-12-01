import { describe, expect, it } from "vitest";
import { finishRun } from "../src/finishRun.js";

type Step = "stopLink" | "end" | "stopService";

function steps(failing?: Step, stop = true) {
  const calls: string[] = [];
  const asyncStep = (name: Step) => () => { calls.push(name); if (failing === name) return Promise.reject(new Error(`${name} failed`)); return Promise.resolve(); };
  const end = (line: string) => { calls.push(`end:${line}`); if (failing === "end") throw new Error("end failed"); };
  return { calls, args: { run: { stop }, line: "done", stopLink: asyncStep("stopLink"), end, stopService: asyncStep("stopService") } };
}

describe("finishRun", () => {
  it.each(["stopLink", "end", "stopService"] as const)("runs the other steps once when %s throws", async (failing) => {
    const { calls, args } = steps(failing);
    await finishRun(args);
    expect(calls).toEqual(["stopLink", "end:done", "stopService"]);
  });

  it("skips the link when the run was not stopped by the user", async () => {
    const { calls, args } = steps(undefined, false);
    await finishRun(args);
    expect(calls).toEqual(["end:done", "stopService"]);
  });
});
