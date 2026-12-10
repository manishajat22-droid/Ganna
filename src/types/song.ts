export interface Song {
  id: string;
  trackId: string;
  title: string;
  durationSec: number;
  coverIndex: 0 | 1 | 2 | 3;
  isCustom?: boolean;
  isLocalImport?: boolean;
  localMediaId?: string;
}

export interface GalleryItem {
  id: string;
  title: string;
  mimeType: string;
  isPrivate: boolean;
  createdAt: number;
  url?: string;
}

export interface AudioOutputDevice {
  deviceId: string;
  label: string;
}

export interface DualBluetoothConfig {
  enabled: boolean;
  device1Id: string;
  device2Id: string;
  volume1: number;
  volume2: number;
  syncOffsetMs: number;
}

export type EqualizerPresetId =
  | 'normal'
  | 'vocal'
  | 'bass'
  | 'night'
  | 'acoustic'
  | 'pop'
  | 'custom';

export interface EqualizerConfig {
  enabled: boolean;
  presetId: EqualizerPresetId;
  /** 5 frequency bands in dB (-12 to +12): 60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz */
  bands: [number, number, number, number, number];
  /** Extra low-end bass boost percentage (0 to 100) */
  bassBoost: number;
}
