/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/require-await */
import { describe, expect, it, vi } from "vitest";
import { fromByteArray, toByteArray } from "base64-js";
import { connectVeepeak, orderDevices, scanDevices, VEEPEAK_SERVICE_UUID, type ScannedDevice } from "../src/ble/BleTransport.js";

const fff1 = "0000fff1-0000-1000-8000-00805f9b34fb"; const fff2 = "0000fff2-0000-1000-8000-00805f9b34fb";
const fff3 = "0000fff3-0000-1000-8000-00805f9b34fb"; const otherService = "0000180a-0000-1000-8000-00805f9b34fb";
const props = { isWritableWithoutResponse: false, isWritableWithResponse: false, isNotifiable: false, isIndicatable: false };
const reversedChars = [{ uuid: fff1, ...props, isNotifiable: true }, { uuid: fff2, ...props, isWritableWithoutResponse: true }];

function fakeDevice(mtu = 185, chars: object[] = reversedChars, services?: object[]) {
  let listener: ((error: Error | null, characteristic: { value: string | null } | null) => void) | undefined;
  const writes: string[] = []; const order: string[] = [];
  const remove = vi.fn();
  const device: any = {
    id: "id", name: "Veepeak", mtu,
    discoverAllServicesAndCharacteristics: vi.fn(async () => { order.push("discover"); return device; }),
    services: vi.fn(async () => services ?? [{ uuid: VEEPEAK_SERVICE_UUID, characteristics: async () => chars }]),
    requestMTU: vi.fn(async () => device),
    monitorCharacteristicForService: vi.fn((_s: string, _c: string, cb: typeof listener) => { listener = cb; return { remove }; }),
    writeCharacteristicWithoutResponseForService: vi.fn(async (_s: string, _c: string, value: string) => { writes.push(value); }),
    writeCharacteristicWithResponseForService: vi.fn(async (_s: string, _c: string, value: string) => { writes.push(value); }),
    cancelConnection: vi.fn(async () => device),
  };
  const manager: any = { connectToDevice: vi.fn(async () => { order.push("connect"); return device; }) };
  return { device, manager, writes, order, remove, emit: (value: string | null) => listener?.(null, { value }), error: (error: Error) => listener?.(error, null) };
}

describe("scanDevices", () => {
  it("scans without a filter, de-duplicates IDs, updates name/RSSI, and stops", () => {
    let callback: any; const manager: any = { startDeviceScan: vi.fn(async (_u: unknown, _o: unknown, cb: unknown) => { callback = cb; }), stopDeviceScan: vi.fn(async () => undefined) };
    const onDevice = vi.fn(); const onError = vi.fn(); const stop = scanDevices(manager, onDevice, onError);
    expect(manager.startDeviceScan.mock.calls[0][0]).toBeNull();
    callback(null, { id: "a", name: "one", rssi: -50 });
    callback(null, { id: "a", name: "one", rssi: -50 });
    callback(null, { id: "a", name: null, rssi: -40 });
    callback(null, { id: "b", name: null, rssi: null });
    expect(onDevice.mock.calls.map((call) => call[0])).toEqual([{ id: "a", name: "one", rssi: -50 }, { id: "a", name: "one", rssi: -40 }, { id: "b" }]);
    stop(); expect(manager.stopDeviceScan).toHaveBeenCalledOnce(); expect(onError).not.toHaveBeenCalled();
  });

  it("reports scan errors from the listener and from a rejected start", async () => {
    let callback: any; const manager: any = { startDeviceScan: vi.fn(async (_u: unknown, _o: unknown, cb: unknown) => { callback = cb; throw new Error("start failed"); }), stopDeviceScan: vi.fn(async () => undefined) };
    const onDevice = vi.fn(); const onError = vi.fn(); scanDevices(manager, onDevice, onError);
    callback(new Error("scan failed"), null); await Promise.resolve();
    expect(onError.mock.calls.map((call) => (call[0] as Error).message)).toEqual(["scan failed", "start failed"]); expect(onDevice).not.toHaveBeenCalled();
  });
});

describe("scanDevices advertised services (X-2026-09-28-persistent-dongle S1)", () => {
  it("S1: a later advertisement without service UUIDs keeps the earlier serviceUuids", () => {
    let callback: any; const manager: any = { startDeviceScan: vi.fn(async (_u: unknown, _o: unknown, cb: unknown) => { callback = cb; }), stopDeviceScan: vi.fn(async () => undefined) };
    const onDevice = vi.fn(); scanDevices(manager, onDevice, vi.fn());
    callback(null, { id: "a", name: "x", rssi: -50, serviceUUIDs: [VEEPEAK_SERVICE_UUID] });
    callback(null, { id: "a", name: "x", rssi: -40, serviceUUIDs: null });
    expect(onDevice.mock.calls.map((call) => call[0])).toEqual([
      { id: "a", name: "x", rssi: -50, serviceUuids: [VEEPEAK_SERVICE_UUID] }, { id: "a", name: "x", rssi: -40, serviceUuids: [VEEPEAK_SERVICE_UUID] }]);
  });
});

describe("orderDevices", () => {
  const ids = (devices: ScannedDevice[]) => devices.map((device) => device.id);
  it("O1: the remembered device is first, even with an unrelated name and the weakest signal", () => {
    const result = orderDevices([{ id: "a", name: "OBDII", rssi: -30 }, { id: "mine", name: "Kitchen", rssi: -90 }, { id: "b", name: "ELM327", rssi: -40 }], "mine", false);
    expect(ids(result.shown)).toEqual(["mine", "a", "b"]);
  });
  it("O2: relevant devices come before the rest and each group is by signal, strongest first, a missing signal last", () => {
    const result = orderDevices([
      { id: "r1", name: "OBD one", rssi: -80 }, { id: "o1", name: "Speaker", rssi: -20 }, { id: "r2", name: "OBD two", rssi: -60 }, { id: "r3", name: "OBD three" },
      { id: "o2", name: "Watch", rssi: -70 }, { id: "o3", name: "Tag" },
    ], undefined, true);
    expect(ids(result.shown)).toEqual(["r2", "r1", "r3", "o1", "o2", "o3"]);
  });
  it("O3: others are hidden and counted while Show all is off, and shown with a zero count when it is on", () => {
    const list = [{ id: "a", name: "OBD", rssi: -50 }, { id: "b", name: "Speaker" }, { id: "c", name: "Watch" }];
    expect(orderDevices(list, undefined, false)).toEqual({ shown: [list[0]], hidden: 2 });
    const all = orderDevices(list, undefined, true); expect(ids(all.shown)).toEqual(["a", "b", "c"]); expect(all.hidden).toBe(0);
  });
  it("O4: the name match ignores case", () => {
    expect(ids(orderDevices([{ id: "a", name: "veepeak" }, { id: "b", name: "Elm327 v2" }, { id: "c", name: "MyObdTool" }], undefined, false).shown).sort()).toEqual(["a", "b", "c"]);
  });
  it("O5: an unnamed device advertising FFF0 is relevant, in any letter case", () => {
    const result = orderDevices([{ id: "a", serviceUuids: [VEEPEAK_SERVICE_UUID.toUpperCase()] }, { id: "b", serviceUuids: [otherService] }], undefined, false);
    expect(result).toEqual({ shown: [{ id: "a", serviceUuids: [VEEPEAK_SERVICE_UUID.toUpperCase()] }], hidden: 1 });
  });
  it("O6: the remembered device is matched by id, not by name", () => {
    const result = orderDevices([{ id: "twin", name: "Veepeak", rssi: -40 }, { id: "mine", name: "Veepeak", rssi: -80 }], "mine", false);
    expect(ids(result.shown)).toEqual(["mine", "twin"]);
  });
});

describe("connectVeepeak", () => {
  it("connects before discovery and assigns reversed roles by properties", async () => {
    const fake = fakeDevice(); const connection = await connectVeepeak(fake.manager, "id");
    expect(fake.manager.connectToDevice).toHaveBeenCalledWith("id", { timeout: 15000 }); expect(fake.order).toEqual(["connect", "discover"]);
    expect(connection).toMatchObject({ deviceId: "id", deviceName: "Veepeak", mtu: 185, writeCharacteristicUuid: fff2, notifyCharacteristicUuid: fff1 });
    expect(fake.device.requestMTU).toHaveBeenCalledWith(185);
    expect(fake.device.monitorCharacteristicForService.mock.calls[0].slice(0, 2)).toEqual([VEEPEAK_SERVICE_UUID, fff1]);
  });

  it("prefers write-without-response and falls back to write-with-response", async () => {
    const both = [{ uuid: fff1, ...props, isWritableWithResponse: true, isNotifiable: true }, { uuid: fff2, ...props, isWritableWithoutResponse: true }];
    const preferred = fakeDevice(185, both); const a = await connectVeepeak(preferred.manager, "id");
    expect(a.writeCharacteristicUuid).toBe(fff2); await a.transport.write(Uint8Array.of(1));
    expect(preferred.device.writeCharacteristicWithoutResponseForService).toHaveBeenCalledOnce(); expect(preferred.device.writeCharacteristicWithResponseForService).not.toHaveBeenCalled();
    const fallback = fakeDevice(185, [{ uuid: fff1, ...props, isIndicatable: true }, { uuid: fff2, ...props, isWritableWithResponse: true }]); const b = await connectVeepeak(fallback.manager, "id");
    expect(b.writeCharacteristicUuid).toBe(fff2); expect(b.notifyCharacteristicUuid).toBe(fff1); await b.transport.write(Uint8Array.of(1));
    expect(fallback.device.writeCharacteristicWithResponseForService).toHaveBeenCalledOnce(); expect(fallback.device.writeCharacteristicWithoutResponseForService).not.toHaveBeenCalled();
  });

  it("accepts only FFF1/FFF2 under FFF0 and reports missing roles with a property summary", async () => {
    const extra = fakeDevice(185, [{ uuid: fff1, ...props, isNotifiable: true }, { uuid: fff3, ...props, isWritableWithoutResponse: true }]);
    await expect(connectVeepeak(extra.manager, "id")).rejects.toThrow(`${fff1}: writeWithoutResponse=false, writeWithResponse=false, notify=true, indicate=false`);
    const noWrite = fakeDevice(185, [{ uuid: fff1, ...props, isNotifiable: true }, { uuid: fff2, ...props }]);
    await expect(connectVeepeak(noWrite.manager, "id")).rejects.toThrow(/missing or ambiguous.*fff2.*writeWithoutResponse=false/);
    const wrongService = fakeDevice(185, reversedChars, [{ uuid: otherService, characteristics: async () => reversedChars }]);
    await expect(connectVeepeak(wrongService.manager, "id")).rejects.toThrow("was not found");
  });

  it("cancels the connection exactly once and rethrows the original error when setup fails", async () => {
    const missingService = fakeDevice(185, reversedChars, [{ uuid: otherService, characteristics: async () => reversedChars }]);
    const discoveryFails = fakeDevice(); discoveryFails.device.discoverAllServicesAndCharacteristics.mockRejectedValue(new Error("discovery failed"));
    const missingRole = fakeDevice(185, [{ uuid: fff1, ...props, isNotifiable: true }, { uuid: fff2, ...props }]);
    const ambiguousNotify = fakeDevice(185, [{ uuid: fff1, ...props, isNotifiable: true }, { uuid: fff2, ...props, isWritableWithoutResponse: true, isIndicatable: true }]);
    const cases: [ReturnType<typeof fakeDevice>, RegExp][] = [[missingService, /was not found/], [discoveryFails, /^discovery failed$/], [missingRole, /missing or ambiguous/], [ambiguousNotify, /missing or ambiguous/]];
    for (const [fake, message] of cases) {
      await expect(connectVeepeak(fake.manager, "id")).rejects.toThrow(message);
      expect(fake.device.cancelConnection).toHaveBeenCalledOnce();
    }
  });
});

describe("BleTransport", () => {
  it("chunks 400 bytes as 182/182/36 at MTU 185, preserving order", async () => {
    const fake = fakeDevice(); const connection = await connectVeepeak(fake.manager, "id");
    const bytes = Uint8Array.from({ length: 400 }, (_, index) => index % 256); await connection.transport.write(bytes);
    const chunks = fake.writes.map((value) => toByteArray(value)); expect(chunks.map((chunk) => chunk.length)).toEqual([182, 182, 36]);
    expect(Uint8Array.from(chunks.flatMap((chunk) => [...chunk]))).toEqual(bytes);
  });

  it("falls back to the reported MTU 23 when the request rejects and chunks 41 bytes as 20/20/1", async () => {
    const fake = fakeDevice(23); fake.device.requestMTU.mockRejectedValue(new Error("no")); const connection = await connectVeepeak(fake.manager, "id");
    expect(connection.mtu).toBe(23);
    const bytes = Uint8Array.from({ length: 41 }, (_, index) => index); await connection.transport.write(bytes);
    const chunks = fake.writes.map((value) => toByteArray(value)); expect(chunks.map((chunk) => chunk.length)).toEqual([20, 20, 1]);
    expect(Uint8Array.from(chunks.flatMap((chunk) => [...chunk]))).toEqual(bytes);
  });

  it("delivers each notification byte-exactly as its own callback; errors go only to onError; unsubscribe works", async () => {
    const fake = fakeDevice(); const connection = await connectVeepeak(fake.manager, "id");
    const data = vi.fn(); const errors = vi.fn(); const unsubscribe = connection.transport.onData(data); connection.transport.onError(errors);
    const all = Uint8Array.from({ length: 256 }, (_, index) => index);
    fake.emit(fromByteArray(all.slice(0, 100))); fake.emit(fromByteArray(all.slice(100))); fake.emit(null);
    expect(data.mock.calls.map((call) => call[0])).toEqual([all.slice(0, 100), all.slice(100)]);
    fake.error(new Error("notify")); expect(errors).toHaveBeenCalledOnce(); expect(data).toHaveBeenCalledTimes(2);
    unsubscribe(); fake.emit(fromByteArray(Uint8Array.of(1))); expect(data).toHaveBeenCalledTimes(2);
  });

  it("close removes the monitor, cancels once, ignores late callbacks, and rejects later writes", async () => {
    const fake = fakeDevice(); const connection = await connectVeepeak(fake.manager, "id");
    const data = vi.fn(); const errors = vi.fn(); connection.transport.onData(data); connection.transport.onError(errors);
    await connection.transport.close(); await connection.transport.close();
    expect(fake.remove).toHaveBeenCalledOnce(); expect(fake.device.cancelConnection).toHaveBeenCalledOnce();
    fake.emit(fromByteArray(Uint8Array.of(0x3e))); fake.error(new Error("late")); expect(data).not.toHaveBeenCalled(); expect(errors).not.toHaveBeenCalled();
    await expect(connection.transport.write(Uint8Array.of(1))).rejects.toThrow("closed"); expect(fake.writes).toEqual([]);
  });
});

describe("scan bounds and connect timeouts (X-2026-12-mobile-b1-lifecycle)", () => {
  it("stops and reports after the scan timeout", () => {
    vi.useFakeTimers();
    try {
      const manager: any = { startDeviceScan: vi.fn(async () => undefined), stopDeviceScan: vi.fn(async () => undefined) };
      const onError = vi.fn(); scanDevices(manager, vi.fn(), onError, { timeoutMs: 1000 });
      vi.advanceTimersByTime(1001);
      expect(manager.stopDeviceScan).toHaveBeenCalledOnce();
      expect((onError.mock.calls[0][0] as Error).message).toBe("Scan timed out");
    } finally { vi.useRealTimers(); }
  });

  it("stops reporting new devices at maxDevices", () => {
    let callback: any; const manager: any = { startDeviceScan: vi.fn(async (_u: unknown, _o: unknown, cb: unknown) => { callback = cb; }), stopDeviceScan: vi.fn(async () => undefined) };
    const onDevice = vi.fn(); const stop = scanDevices(manager, onDevice, vi.fn(), { maxDevices: 2 });
    for (const id of ["a", "b", "c"]) callback(null, { id, name: id });
    expect(onDevice.mock.calls.map((call) => call[0].id)).toEqual(["a", "b"]);
    stop();
  });

  it("cancels and throws when discovery never resolves", async () => {
    vi.useFakeTimers();
    try {
      const { device, manager } = fakeDevice();
      device.discoverAllServicesAndCharacteristics = vi.fn(() => new Promise(() => undefined));
      const result = expect(connectVeepeak(manager, "id")).rejects.toThrow("timed out");
      await vi.advanceTimersByTimeAsync(16000);
      await result;
      expect(device.cancelConnection).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
  });
});
