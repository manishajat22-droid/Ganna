import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { EqualizerConfig, EqualizerPresetId } from '../types/song.ts';

export interface EqualizerPreset {
  id: Exclude<EqualizerPresetId, 'custom'>;
  label: string;
  bands: [number, number, number, number, number];
  bassBoost: number;
}

export const EQUALIZER_PRESETS: EqualizerPreset[] = [
  { id: 'normal', label: 'Normal', bands: [0, 0, 0, 0, 0], bassBoost: 0 },
  { id: 'vocal', label: 'Madhur Vocal', bands: [-1, 1, 4, 5, 2], bassBoost: 10 },
  { id: 'bass', label: 'Bass Boost', bands: [7, 4, 0, 1, 2], bassBoost: 65 },
  { id: 'night', label: 'Soft Night', bands: [3, 1, 0, -2, -3], bassBoost: 20 },
  { id: 'acoustic', label: 'Acoustic', bands: [2, 2, 3, 3, 4], bassBoost: 15 },
  { id: 'pop', label: 'Bollywood', bands: [4, 2, 1, 3, 4], bassBoost: 35 },
];

const BAND_LABELS = [
  { freq: '60 Hz', sub: 'Sub Bass' },
  { freq: '230 Hz', sub: 'Warmth' },
  { freq: '910 Hz', sub: 'Vocal' },
  { freq: '3.6 kHz', sub: 'Clarity' },
  { freq: '14 kHz', sub: 'Air' },
] as const;

interface EqualizerModalProps {
  isOpen: boolean;
  config: EqualizerConfig;
  isDualBluetoothActive: boolean;
  onClose: () => void;
  onChange: (next: EqualizerConfig) => void;
}

function buildCurvePath(bands: [number, number, number, number, number], enabled: boolean): string {
  const width = 320;
  const height = 72;
  const padX = 16;
  const step = (width - padX * 2) / (bands.length - 1);

  const pts = bands.map((db, i) => {
    const val = enabled ? db : 0;
    const x = padX + i * step;
    const y = height / 2 - (val / 12) * (height / 2 - 10);
    return { x, y };
  });

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx.toFixed(1)} ${p0.y.toFixed(1)}, ${cx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export function EqualizerModal({
  isOpen,
  config,
  isDualBluetoothActive,
  onClose,
  onChange,
}: EqualizerModalProps) {
  if (!isOpen) return null;

  const handleToggleEnabled = () => {
    onChange({ ...config, enabled: !config.enabled });
  };

  const handleSelectPreset = (preset: EqualizerPreset) => {
    onChange({
      enabled: true,
      presetId: preset.id,
      bands: [...preset.bands] as [number, number, number, number, number],
      bassBoost: preset.bassBoost,
    });
  };

  const handleBandChange = (index: number, dbValue: number) => {
    const nextBands = [...config.bands] as [number, number, number, number, number];
    nextBands[index] = dbValue;
    onChange({
      ...config,
      enabled: true,
      presetId: 'custom',
      bands: nextBands,
    });
  };

  const handleBassBoostChange = (val: number) => {
    onChange({
      ...config,
      enabled: true,
      presetId: 'custom',
      bassBoost: val,
    });
  };

  const handleReset = () => {
    onChange({
      enabled: config.enabled,
      presetId: 'normal',
      bands: [0, 0, 0, 0, 0],
      bassBoost: 0,
    });
  };

  const curvePath = buildCurvePath(config.bands, config.enabled);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="equalizer-title"
    >
      <div className="w-full max-w-md my-auto rounded-2xl bg-[#13151C] border border-white/[0.08] p-6 sm:p-7 shadow-2xl space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-5 h-5 text-[#E2A2A8]" />
            <h2
              id="equalizer-title"
              className="font-serif text-2xl text-[#F4F2EE] tracking-tight"
            >
              Equalizer
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset equalizer"
              title="Reset"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-[#8E92A4] hover:text-[#F4F2EE] hover:bg-white/[0.06] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={config.enabled}
              onClick={handleToggleEnabled}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium transition-colors ${
                config.enabled
                  ? 'bg-[#E2A2A8] text-[#0B0C10]'
                  : 'bg-[#0B0C10] border border-white/[0.12] text-[#8E92A4] hover:text-[#F4F2EE]'
              }`}
            >
              {config.enabled ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Band karein"
              className="w-10 h-10 rounded-full flex items-center justify-center text-[#8E92A4] hover:text-[#F4F2EE] hover:bg-white/[0.06] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {isDualBluetoothActive && (
          <p className="text-xs text-[#8E92A4] bg-[#0B0C10] border border-white/[0.08] rounded-xl px-3.5 py-2.5">
            Dual Bluetooth mode mein browser audio seedhe dono speakers par jaata hai — Equalizer single-output playback par sabse behtar asar dikhata hai.
          </p>
        )}

        {/* Live Frequency Response Curve */}
        <div className="rounded-xl bg-[#0B0C10] border border-white/[0.06] px-3 py-2">
          <svg
            viewBox="0 0 320 72"
            className="w-full h-16 overflow-visible"
            aria-hidden="true"
          >
            <line
              x1="16"
              y1="36"
              x2="304"
              y2="36"
              stroke="rgba(255,255,255,0.1)"
              strokeDasharray="3 4"
            />
            <path
              d={curvePath}
              fill="none"
              stroke={config.enabled ? '#E2A2A8' : 'rgba(142,146,164,0.4)'}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {config.bands.map((db, i) => {
              const x = 16 + i * ((320 - 32) / 4);
              const y = 36 - ((config.enabled ? db : 0) / 12) * 26;
              return (
                <circle
                  key={i}
                  cx={x}
                  cy={y}
                  r="4"
                  fill={config.enabled ? '#E2A2A8' : '#8E92A4'}
                />
              );
            })}
          </svg>
        </div>

        {/* Presets */}
        <div className="grid grid-cols-3 gap-2">
          {EQUALIZER_PRESETS.map((preset) => {
            const active = config.enabled && config.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className={`min-h-[40px] px-2.5 py-2 rounded-lg text-xs font-medium transition-colors border ${
                  active
                    ? 'bg-[#E2A2A8] text-[#0B0C10] border-[#E2A2A8]'
                    : 'bg-[#0B0C10] text-[#F4F2EE]/85 border-white/[0.08] hover:border-[#E2A2A8]/50 hover:text-[#E2A2A8]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* 5 Frequency Band Sliders */}
        <div className="space-y-3 pt-1">
          {BAND_LABELS.map((meta, idx) => {
            const val = config.bands[idx];
            const pct = ((val + 12) / 24) * 100;
            return (
              <div key={meta.freq} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#F4F2EE]/90 font-medium">
                    {meta.freq}{' '}
                    <span className="text-[#8E92A4] font-normal">· {meta.sub}</span>
                  </span>
                  <span
                    className={`tabular-nums ${
                      config.enabled && val !== 0 ? 'text-[#E2A2A8]' : 'text-[#8E92A4]'
                    }`}
                  >
                    {val > 0 ? `+${val}` : val} dB
                  </span>
                </div>
                <div className="relative h-5 flex items-center">
                  <div className="w-full h-1.5 rounded-full bg-white/[0.1] overflow-hidden">
                    <div
                      className={`h-full transition-[width] duration-75 ${
                        config.enabled ? 'bg-[#E2A2A8]' : 'bg-[#8E92A4]/40'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={1}
                    value={val}
                    onChange={(e) => handleBandChange(idx, Number(e.target.value))}
                    aria-label={`${meta.freq} ${meta.sub}`}
                    className="madhur-range absolute inset-0 w-full h-full"
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Extra Bass Boost Control */}
        <div className="pt-3 border-t border-white/[0.08] space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#F4F2EE] font-medium">Bass Boost</span>
            <span
              className={`tabular-nums ${
                config.enabled && config.bassBoost > 0 ? 'text-[#E2A2A8]' : 'text-[#8E92A4]'
              }`}
            >
              {config.bassBoost}%
            </span>
          </div>
          <div className="relative h-5 flex items-center">
            <div className="w-full h-1.5 rounded-full bg-white/[0.1] overflow-hidden">
              <div
                className={`h-full transition-[width] duration-75 ${
                  config.enabled ? 'bg-[#E2A2A8]' : 'bg-[#8E92A4]/40'
                }`}
                style={{ width: `${config.bassBoost}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={config.bassBoost}
              onChange={(e) => handleBassBoostChange(Number(e.target.value))}
              aria-label="Bass Boost"
              className="madhur-range absolute inset-0 w-full h-full"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
