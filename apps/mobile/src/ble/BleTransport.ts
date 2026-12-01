import { fromByteArray, toByteArray } from "base64-js";
import type { BleManager, Device } from "react-native-ble-plx";
import type { Transport } from "obd-core/transport";

export const VEEPEAK_SERVICE_UUID = "0000fff0-0000-1000-8000-00805f9b34fb";
export const VEEPEAK_CHARACTERISTIC_UUIDS: readonly string[] = ["0000fff1-0000-1000-8000-00805f9b34fb", "0000fff2-0000-1000-8000-00805f9b34fb"];
export const REQUESTED_MTU = 185;
export const CONNECT_TIMEOUT_MS = 15000;

export interface ScannedDevice { id: string; name?: string; rssi?: number; serviceUuids?: string[] }

const withTimeout = <T>(work: Promise<T>, message: string): Promise<T> => new Promise<T>((resolve, reject) => {
  const timer = setTimeout(() => { reject(new Error(message)); }, CONNECT_TIMEOUT_MS);
  work.then((value) => { clearTimeout(timer); resolve(value); }, (error: unknown) => { clearTimeout(timer); reject(error instanceof Error ? error : new Error(String(error))); });
});

export function scanDevices(manager: BleManager, onDevice: (device: ScannedDevice) => void, onError: (error: Error) => void, opts: { timeoutMs?: number; maxDevices?: number } = {}): () => void {
  const devices = new Map<string, ScannedDevice>();
  const maxDevices = opts.maxDevices ?? 200;
  let stopped = false;
  const stop = () => { if (stopped) return; stopped = true; clearTimeout(timer); void manager.stopDeviceScan(); };
  const timer = setTimeout(() => { stop(); onError(new Error("Scan timed out")); }, opts.timeoutMs ?? 30000);
  manager.startDeviceScan(null, null, (error, device) => {
    if (stopped) return;
    if (error) { onError(error); return; }
    if (!device) return;
    const previous = devices.get(device.id);
    if (!previous && devices.size >= maxDevices) return;
    const name = device.name ?? previous?.name;
    const rssi = device.rssi ?? previous?.rssi;
    const serviceUuids = device.serviceUUIDs ?? previous?.serviceUuids;
    if (previous && previous.name === name && previous.rssi === rssi && (previous.serviceUuids ?? []).join() === (serviceUuids ?? []).join()) return;
    const scanned: ScannedDevice = { id: device.id, ...(name === undefined ? {} : { name }), ...(rssi === undefined ? {} : { rssi }), ...(serviceUuids === undefined ? {} : { serviceUuids }) };
    devices.set(scanned.id, scanned);
    onDevice(scanned);
  }).catch((error: unknown) => { onError(error instanceof Error ? error : new Error(String(error))); });
  return stop;
}

const OBD_NAME = /obd|elm327|veepeak/i;
const isRelevant = (device: ScannedDevice, rememberedId: string | undefined) =>
  device.id === rememberedId || (device.serviceUuids ?? []).some((uuid) => normalizeUuid(uuid) === VEEPEAK_SERVICE_UUID) || OBD_NAME.test(device.name ?? "");

export function orderDevices(devices: readonly ScannedDevice[], rememberedId: string | undefined, showAll: boolean): { shown: ScannedDevice[]; hidden: number } {
  const rank = (device: ScannedDevice) => device.id === rememberedId ? 0 : isRelevant(device, rememberedId) ? 1 : 2;
  const sorted = [...devices].sort((a, b) =>
    rank(a) - rank(b) || (b.rssi ?? -Infinity) - (a.rssi ?? -Infinity) || (a.name ?? "").localeCompare(b.name ?? "") || a.id.localeCompare(b.id));
  if (showAll) return { shown: sorted, hidden: 0 };
  const shown = sorted.filter((device) => rank(device) < 2);
  return { shown, hidden: sorted.length - shown.length };
}

export interface BleConnection { transport: BleTransport; deviceId: string; deviceName?: string; mtu: number; writeCharacteristicUuid: string; notifyCharacteristicUuid: string }

const normalizeUuid = (uuid: string) => uuid.toLowerCase();

export async function connectVeepeak(manager: BleManager, deviceId: string): Promise<BleConnection> {
  const connected = await manager.connectToDevice(deviceId, { timeout: CONNECT_TIMEOUT_MS });
  try {
    return await withTimeout(setUpVeepeak(connected), "Veepeak discovery timed out");
  } catch (error) {
    try { await withTimeout(connected.cancelConnection(), "Cancel timed out"); } catch { }
    throw error;
  }
}

async function setUpVeepeak(connected: Device): Promise<BleConnection> {
  let device = await connected.discoverAllServicesAndCharacteristics();
  const service = (await device.services()).find((item) => normalizeUuid(item.uuid) === VEEPEAK_SERVICE_UUID);
  if (!service) throw new Error(`Veepeak service ${VEEPEAK_SERVICE_UUID} was not found`);
  const candidates = (await service.characteristics()).filter((item) => VEEPEAK_CHARACTERISTIC_UUIDS.includes(normalizeUuid(item.uuid)));
  const withoutResponse = candidates.filter((item) => item.isWritableWithoutResponse);
  const withResponse = candidates.filter((item) => item.isWritableWithResponse);
  const notify = candidates.filter((item) => item.isNotifiable || item.isIndicatable);
  const write = withoutResponse.length === 1 ? withoutResponse[0] : withoutResponse.length === 0 && withResponse.length === 1 ? withResponse[0] : undefined;
  if (!write || notify.length !== 1) {
    const summary = candidates.map((item) => `${item.uuid}: writeWithoutResponse=${String(item.isWritableWithoutResponse)}, writeWithResponse=${String(item.isWritableWithResponse)}, notify=${String(item.isNotifiable)}, indicate=${String(item.isIndicatable)}`).join("; ");
    throw new Error(`Veepeak GATT roles are missing or ambiguous: ${summary || "no FFF1/FFF2 characteristics"}`);
  }
  const notifyCharacteristic = notify[0];
  try { device = await device.requestMTU(REQUESTED_MTU); } catch { }
  const transport = new BleTransport(device, service.uuid, write.uuid, notifyCharacteristic.uuid, write.isWritableWithoutResponse);
  return { transport, deviceId: device.id, ...(device.name ? { deviceName: device.name } : {}), mtu: device.mtu, writeCharacteristicUuid: write.uuid, notifyCharacteristicUuid: notifyCharacteristic.uuid };
}

export class BleTransport implements Transport {
  private closed = false;
  private readonly dataCallbacks = new Set<(bytes: Uint8Array) => void>();
  private readonly errorCallbacks = new Set<(error: Error) => void>();
  private readonly monitor;

  constructor(private readonly device: Device, private readonly serviceUuid: string, private readonly writeUuid: string, notifyUuid: string, private readonly withoutResponse: boolean) {
    this.monitor = device.monitorCharacteristicForService(serviceUuid, notifyUuid, (error, characteristic) => {
      if (this.closed) return;
      if (error) { this.errorCallbacks.forEach((callback) => { callback(error); }); return; }
      if (characteristic?.value !== null && characteristic?.value !== undefined) {
        const bytes = new Uint8Array(toByteArray(characteristic.value));
        this.dataCallbacks.forEach((callback) => { callback(bytes); });
      }
    });
  }

  async write(bytes: Uint8Array): Promise<void> {
    if (this.closed) throw new Error("BLE transport is closed");
    const size = Math.max(1, this.device.mtu - 3);
    for (let offset = 0; offset < bytes.length; offset += size) {
      const value = fromByteArray(bytes.slice(offset, offset + size));
      if (this.withoutResponse) await this.device.writeCharacteristicWithoutResponseForService(this.serviceUuid, this.writeUuid, value);
      else await this.device.writeCharacteristicWithResponseForService(this.serviceUuid, this.writeUuid, value);
    }
  }

  onData(callback: (bytes: Uint8Array) => void): () => void { this.dataCallbacks.add(callback); return () => { this.dataCallbacks.delete(callback); }; }
  onError(callback: (error: Error) => void): () => void { this.errorCallbacks.add(callback); return () => { this.errorCallbacks.delete(callback); }; }
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.monitor.remove();
    this.dataCallbacks.clear(); this.errorCallbacks.clear();
    await withTimeout(this.device.cancelConnection(), "Disconnect timed out");
  }
}
