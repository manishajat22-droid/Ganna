import { useEffect, useRef, useState } from 'react';
import { Bluetooth, Check, RefreshCw, X } from 'lucide-react';
import type { AudioOutputDevice, DualBluetoothConfig } from '../types/song.ts';

interface DualBluetoothModalProps {
  isOpen: boolean;
  supportsDualSink: boolean;
  supportsNativePicker: boolean;
  devices: AudioOutputDevice[];
  config: DualBluetoothConfig;
  isScanning: boolean;
  onClose: () => void;
  onScanDevices: (requestPermission?: boolean) => Promise<void>;
  onPickNativeDevice: (slot: 1 | 2) => Promise<void>;
  onChangeConfig: (next: DualBluetoothConfig) => Promise<void>;
}

export function DualBluetoothModal({
  isOpen,
  supportsDualSink,
  supportsNativePicker,
  devices,
  config,
  isScanning,
  onClose,
  onScanDevices,
  onPickNativeDevice,
  onChangeConfig,
}: DualBluetoothModalProps) {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const scannedThisOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      scannedThisOpenRef.current = false;
      return;
    }
    if (!scannedThisOpenRef.current && devices.length === 0) {
      scannedThisOpenRef.current = true;
      void onScanDevices(false);
    }
  }, [isOpen, devices.length, onScanDevices]);

  if (!isOpen) return null;

  const isBothConnected =
    config.enabled &&
    Boolean(config.device1Id) &&
    Boolean(config.device2Id) &&
    config.device1Id !== config.device2Id;

  async function applyUpdate(partial: Partial<DualBluetoothConfig>) {
    const next: DualBluetoothConfig = { ...config, ...partial };
    if (next.enabled && next.device2Id && next.device1Id === next.device2Id) {
      setStatusMsg('Kripya Bluetooth 1 aur Bluetooth 2 alag-alag chunein.');
    } else {
      setStatusMsg(null);
    }
    await onChangeConfig(next);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dual-bt-heading"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#13151C] border border-white/[0.09] p-6 sm:p-7 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <Bluetooth className="w-5 h-5 text-[#E2A2A8]" />
            <h2
              id="dual-bt-heading"
              className="font-serif text-2xl text-[#F4F2EE] tracking-tight"
            >
              Dual Bluetooth
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Band karein"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-[#8E92A4] hover:text-[#F4F2EE] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Dual Output Switch Row */}
        <div className="flex items-center justify-between gap-4 pb-5 mb-5 border-b border-white/[0.07]">
          <div>
            <p className="text-sm font-medium text-[#F4F2EE]">
              Do Bluetooth Ek Saath Chalayein
            </p>
            <p className="text-xs text-[#8E92A4] mt-0.5">
              {isBothConnected
                ? 'Dono devices par ek saath awaaz chal rahi hai'
                : 'Ek hi gaana do speakers ya earbuds par sunein'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.enabled}
            onClick={() => void applyUpdate({ enabled: !config.enabled })}
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8] ${
              config.enabled ? 'bg-[#E2A2A8]' : 'bg-white/[0.14]'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-[#0B0C10] transition-transform duration-150 ${
                config.enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Device Scan Action */}
        <div className="flex items-center justify-between gap-3 mb-5">
          <span className="text-xs text-[#8E92A4]">
            {devices.length > 0
              ? `${devices.length} audio device mile`
              : 'Paired Bluetooth devices khojein'}
          </span>
          <button
            type="button"
            onClick={() => void onScanDevices(true)}
            disabled={isScanning}
            className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#0B0C10] border border-white/[0.1] hover:border-[#E2A2A8]/50 text-xs font-medium text-[#F4F2EE] inline-flex items-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{isScanning ? 'Khoj rahe hain...' : 'Devices Khojein'}</span>
          </button>
        </div>

        {/* Bluetooth Device 1 */}
        <div className="space-y-2.5 mb-5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="bt-device-1"
              className="text-sm text-[#F4F2EE] font-medium"
            >
              Bluetooth 1
            </label>
            {supportsNativePicker && (
              <button
                type="button"
                onClick={() => void onPickNativeDevice(1)}
                className="text-xs text-[#E2A2A8] hover:underline underline-offset-4 whitespace-nowrap"
              >
                Device Chunein
              </button>
            )}
          </div>
          <select
            id="bt-device-1"
            value={config.device1Id}
            onChange={(e) => void applyUpdate({ device1Id: e.target.value })}
            className="w-full h-11 px-3.5 rounded-xl bg-[#0B0C10] border border-white/[0.1] text-sm text-[#F4F2EE] focus:outline-none focus:border-[#E2A2A8]"
          >
            {devices.length === 0 ? (
              <option value="default">Default Audio Device</option>
            ) : (
              devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))
            )}
          </select>
          <div className="flex items-center gap-3">
            <span className="text-xs text-[#8E92A4] w-16 shrink-0">Awaaz 1</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={config.volume1}
              onChange={(e) => void applyUpdate({ volume1: Number(e.target.value) })}
              aria-label="Bluetooth 1 Awaaz"
              className="madhur-range flex-1 h-4"
            />
            <span className="text-xs text-[#8E92A4] tabular-nums w-9 text-right">
              {Math.round(config.volume1 * 100)}%
            </span>
          </div>
        </div>

        {/* Bluetooth Device 2 */}
        <div className="space-y-2.5 mb-6">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="bt-device-2"
              className="text-sm text-[#F4F2EE] font-medium"
            >
              Bluetooth 2
            </label>
            {supportsNativePicker && (
              <button
                type="button"
                onClick={() => void onPickNativeDevice(2)}
                className="text-xs text-[#E2A2A8] hover:underline underline-offset-4 whitespace-nowrap"
              >
                Device Chunein
              </button>
            )}
          </div>
          <select
            id="bt-device-2"
            value={config.device2Id}
            onChange={(e) =>
              void applyUpdate({
                device2Id: e.target.value,
                enabled: Boolean(e.target.value) ? true : config.enabled,
              })
            }
            className="w-full h-11 px-3.5 rounded-xl bg-[#0B0C10] border border-white/[0.1] text-sm text-[#F4F2EE] focus:outline-none focus:border-[#E2A2A8]"
          >
            <option value="">Doosra Bluetooth device chunein...</option>
            {devices.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-3">
            <span className="text-xs text-[#8E92A4] w-16 shrink-0">Awaaz 2</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={config.volume2}
              onChange={(e) => void applyUpdate({ volume2: Number(e.target.value) })}
              aria-label="Bluetooth 2 Awaaz"
              className="madhur-range flex-1 h-4"
            />
            <span className="text-xs text-[#8E92A4] tabular-nums w-9 text-right">
              {Math.round(config.volume2 * 100)}%
            </span>
          </div>
        </div>

        {/* Sync Offset Fine-Tuner */}
        <div className="pt-4 border-t border-white/[0.07] space-y-2 mb-5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#8E92A4]">Sync Delay Adjust (Dono ek saath milayein)</span>
            <span className="text-[#F4F2EE] tabular-nums">
              {config.syncOffsetMs > 0 ? `+${config.syncOffsetMs}` : config.syncOffsetMs} ms
            </span>
          </div>
          <input
            type="range"
            min={-300}
            max={300}
            step={10}
            value={config.syncOffsetMs}
            onChange={(e) => void applyUpdate({ syncOffsetMs: Number(e.target.value) })}
            aria-label="Dual Bluetooth sync delay"
            className="madhur-range w-full h-4"
          />
        </div>

        {statusMsg && (
          <p className="text-xs text-rose-300 mb-4">{statusMsg}</p>
        )}

        {!supportsDualSink && (
          <p className="text-xs text-[#8E92A4] leading-relaxed mb-4">
            Aapke current browser mein direct dual audio output restricted hai. Phone par dono Bluetooth ek saath chalane ke liye Settings &gt; Media Output / Dual Audio on karein, ya Chrome Desktop par dono Bluetooth pair karke yahan se select karein.
          </p>
        )}

        {supportsDualSink && (
          <p className="text-xs text-[#8E92A4] leading-relaxed mb-5">
            Pehle apne dono Bluetooth speakers/earbuds ko device se pair karein, phir upar &ldquo;Devices Khojein&rdquo; par tap karke Bluetooth 1 aur Bluetooth 2 chunein.
          </p>
        )}

        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E2A2A8] text-[#0B0C10] hover:bg-[#EEB9BE] text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Check className="w-4 h-4" />
            <span>Done</span>
          </button>
        </div>
      </div>
    </div>
  );
}
