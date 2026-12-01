export async function finishRun(steps: { run: { stop: boolean }; line: string; stopLink: () => Promise<unknown>; end: (line: string) => void; stopService: () => Promise<unknown> }): Promise<void> {
  if (steps.run.stop) { try { await steps.stopLink(); } catch { } }
  try { steps.end(steps.line); } catch { }
  try { await steps.stopService(); } catch { }
}
