import { useEffect, useRef, useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { Modal, Portal } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { bleManager, simulatedPickerRows } from "../app/runtime.js";
import { orderDevices, scanDevices, type ScannedDevice } from "../ble/BleTransport.js";
import { ListRow, SwitchRow, Text } from "../ui/kit.js";
import { useTokens } from "../ui/theme.js";

const signal = (rssi: number | undefined) => rssi === undefined ? "Signal unknown" : `Signal ${String(rssi).replace("-", "−")} dBm`;

export function DonglePicker({ visible, rememberedId, onPick, onDismiss }: { visible: boolean; rememberedId?: string; onPick: (device: ScannedDevice) => void; onDismiss: () => void }) {
  const tokens = useTokens();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [devices, setDevices] = useState<ScannedDevice[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState<string>();
  const stopScan = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    if (!visible) return undefined;
    setDevices([]); setError(undefined);
    const seen = new Map<string, ScannedDevice>();
    let cancelled = false;
    const stop = scanDevices(bleManager(), (device) => { if (cancelled) return; seen.set(device.id, device); setDevices([...seen.values()]); }, (cause) => { if (cancelled) return; setError(`Scan error: ${cause.message}`); });
    stopScan.current = stop;
    return () => { cancelled = true; stopScan.current = undefined; stop(); };
  }, [visible]);

  const { shown, hidden } = orderDevices(devices, rememberedId, showAll);
  return <Portal>
    <Modal visible={visible} onDismiss={onDismiss} style={{ justifyContent: "flex-end", marginBottom: 0 }}
      contentContainerStyle={{ backgroundColor: tokens.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, justifyContent: "flex-start", paddingBottom: insets.bottom }}>
      <View style={{ padding: 16, gap: 8 }}>
        <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: "700" }}>Choose your OBD dongle</Text>
        {error ? <Text accessibilityLiveRegion="assertive" style={{ color: tokens.error }}>{error}</Text> : null}
        <Text accessibilityLiveRegion="polite" style={{ color: tokens.muted }}>{`${String(shown.length)} ${shown.length === 1 ? "adapter" : "adapters"} found`}</Text>
        <ScrollView style={{ maxHeight: height * 0.7 }}>
          {simulatedPickerRows().map((row) => <ListRow key={row.id} icon="car" title={row.title} subtitle="Development only: replays recordings, no dongle" onPress={() => {
            stopScan.current?.(); onPick({ id: row.id, name: row.name });
          }} />)}
          {shown.map((item) => <ListRow key={item.id} icon="bluetooth" title={item.name ?? "Unnamed device"}
            subtitle={`${item.id === rememberedId ? "Last used with this car · " : ""}${signal(item.rssi)}`} onPress={() => {
              stopScan.current?.(); onPick(item);
            }} />)}
          {!showAll && shown.length === 0 ? <Text style={{ color: tokens.muted, paddingVertical: 8 }}>No OBD adapters found yet. Check the dongle is plugged in, or show all devices.</Text> : null}
          <SwitchRow title="Show all devices" subtitle={showAll ? "Showing every device found" : `${String(hidden)} other ${hidden === 1 ? "device" : "devices"} hidden`} value={showAll} onValueChange={setShowAll} />
        </ScrollView>
      </View>
    </Modal>
  </Portal>;
}
