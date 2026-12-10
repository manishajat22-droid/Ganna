import type {
  AudioOutputDevice,
  DualBluetoothConfig,
  EqualizerConfig,
} from '../types/song.ts';
import {
  getStreamCandidatesSync,
  markBackendUnavailable,
} from './songApi.ts';

const EQ_BAND_SPECS: ReadonlyArray<{ freq: number; type: BiquadFilterType; q: number }> = [
  { freq: 60, type: 'lowshelf', q: 0.7 },
  { freq: 230, type: 'peaking', q: 1.0 },
  { freq: 910, type: 'peaking', q: 1.0 },
  { freq: 3600, type: 'peaking', q: 1.0 },
  { freq: 14000, type: 'highshelf', q: 0.7 },
];

export interface AudioEngineCallbacks {
  onDuration?: (duration: number) => void;
  onEnded?: () => void;
  onError?: (message: string) => void;
  onPlaying?: () => void;
  onWaiting?: () => void;
}

interface SinkCapableAudioElement extends HTMLAudioElement {
  setSinkId(sinkId: string): Promise<void>;
}

interface MediaDevicesWithSelectOutput extends MediaDevices {
  selectAudioOutput?: (options?: { deviceId?: string }) => Promise<MediaDeviceInfo>;
}

export class MadhurAudioEngine {
  private primaryAudio: SinkCapableAudioElement | null = null;
  private secondaryAudio: SinkCapableAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private bassBoostFilter: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private sourceConnected = false;
  private freqBins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(64));
  private callbacks: AudioEngineCallbacks = {};
  private currentTrackId: string | null = null;
  private currentStreamUrl: string | null = null;
  private activeCandidates: string[] = [];
  private candidateIndex = 0;
  private playRequestSeq = 0;
  private masterVolume = 0.85;

  private eqConfig: EqualizerConfig = {
    enabled: false,
    presetId: 'normal',
    bands: [0, 0, 0, 0, 0],
    bassBoost: 0,
  };

  private dualConfig: DualBluetoothConfig = {
    enabled: false,
    device1Id: 'default',
    device2Id: '',
    volume1: 1,
    volume2: 1,
    syncOffsetMs: 0,
  };

  private syncInterval: number | null = null;

  public supportsDualSink(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof HTMLMediaElement !== 'undefined' &&
      typeof (HTMLMediaElement.prototype as SinkCapableAudioElement).setSinkId === 'function'
    );
  }

  public supportsNativePicker(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      Boolean((navigator.mediaDevices as MediaDevicesWithSelectOutput | undefined)?.selectAudioOutput)
    );
  }

  private ensurePrimaryAudio(withCors = true): SinkCapableAudioElement {
    if (!this.primaryAudio) {
      const el = new Audio() as SinkCapableAudioElement;
      if (withCors) {
        el.crossOrigin = 'anonymous';
      }
      el.preload = 'auto';
      el.setAttribute('playsinline', 'true');
      el.volume = this.computeEffectiveVolume(this.dualConfig.volume1);

      el.addEventListener('loadedmetadata', () => {
        if (Number.isFinite(el.duration) && el.duration > 0) {
          this.callbacks.onDuration?.(el.duration);
        }
      });

      el.addEventListener('playing', () => {
        this.callbacks.onPlaying?.();
      });

      el.addEventListener('waiting', () => {
        this.callbacks.onWaiting?.();
      });

      el.addEventListener('ended', () => {
        this.pauseSecondary();
        this.callbacks.onEnded?.();
      });

      el.addEventListener('error', () => {
        if (!el.getAttribute('src')) return;
        const failedSrc = el.getAttribute('src') || '';
        if (failedSrc.startsWith('/api/stream/')) {
          markBackendUnavailable();
        }
        // Automatically fail over to the next stream host before surfacing any error
        if (this.candidateIndex + 1 < this.activeCandidates.length) {
          this.candidateIndex++;
          const nextUrl = this.activeCandidates[this.candidateIndex];
          this.currentStreamUrl = nextUrl;
          el.src = nextUrl;
          el.load();
          void el.play().catch(() => {
            // Next error handler or playTrack catch will handle it
          });
          return;
        }
        this.pauseSecondary();
        this.callbacks.onError?.('Gaana load nahi ho saka. Internet check karke dobara tap karein.');
      });

      this.primaryAudio = el;
    }
    return this.primaryAudio;
  }

  private ensureSecondaryAudio(): SinkCapableAudioElement {
    if (!this.secondaryAudio) {
      const el = new Audio() as SinkCapableAudioElement;
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.setAttribute('playsinline', 'true');
      el.volume = this.computeEffectiveVolume(this.dualConfig.volume2);
      this.secondaryAudio = el;
    }
    return this.secondaryAudio;
  }

  private computeEffectiveVolume(channelGain: number): number {
    return Math.max(0, Math.min(1, this.masterVolume * channelGain));
  }

  private isDualActive(): boolean {
    return (
      this.dualConfig.enabled &&
      Boolean(this.dualConfig.device2Id) &&
      this.dualConfig.device2Id !== this.dualConfig.device1Id
    );
  }

  private ensureAnalyserGraph(el: SinkCapableAudioElement): void {
    // Keep direct native <audio> playback by default so Android APK WebView,
    // lockscreen background play, and Dual Bluetooth never get silenced by AudioContext.
    // Attach the 5-band Web Audio DSP graph as soon as the user enables Equalizer.
    if (!this.eqConfig.enabled) {
      return;
    }
    if (
      this.dualConfig.enabled ||
      (this.dualConfig.device1Id && this.dualConfig.device1Id !== 'default')
    ) {
      return;
    }
    // If element doesn't have CORS enabled (fallback mode), don't attach Web Audio
    if (!el.crossOrigin) return;

    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      }
      if (!this.sourceConnected && this.ctx) {
        const source = this.ctx.createMediaElementSource(el);

        // Build 5-band Equalizer + Bass Boost + Gentle Limiter chain
        this.eqFilters = EQ_BAND_SPECS.map((spec) => {
          const filter = this.ctx!.createBiquadFilter();
          filter.type = spec.type;
          filter.frequency.value = spec.freq;
          filter.Q.value = spec.q;
          filter.gain.value = 0;
          return filter;
        });

        const bassFilter = this.ctx.createBiquadFilter();
        bassFilter.type = 'lowshelf';
        bassFilter.frequency.value = 85;
        bassFilter.gain.value = 0;
        this.bassBoostFilter = bassFilter;

        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -6;
        comp.knee.value = 18;
        comp.ratio.value = 4;
        comp.attack.value = 0.005;
        comp.release.value = 0.15;
        this.compressor = comp;

        const analyser = this.ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.84;

        let tail: AudioNode = source;
        for (const f of this.eqFilters) {
          tail.connect(f);
          tail = f;
        }
        tail.connect(bassFilter);
        bassFilter.connect(comp);
        comp.connect(analyser);
        analyser.connect(this.ctx.destination);

        this.analyser = analyser;
        this.freqBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        this.sourceConnected = true;
        this.applyEqualizerGains();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Fall back cleanly to direct element audio
    }
  }

  private applyEqualizerGains(): void {
    if (!this.ctx || this.eqFilters.length === 0) return;
    const now = this.ctx.currentTime;
    const enabled = this.eqConfig.enabled;

    for (let i = 0; i < this.eqFilters.length; i++) {
      const targetDb = enabled
        ? Math.max(-12, Math.min(12, this.eqConfig.bands[i] ?? 0))
        : 0;
      this.eqFilters[i].gain.setTargetAtTime(targetDb, now, 0.03);
    }

    if (this.bassBoostFilter) {
      const extraBassDb = enabled
        ? Math.max(0, Math.min(100, this.eqConfig.bassBoost)) * 0.08
        : 0;
      this.bassBoostFilter.gain.setTargetAtTime(extraBassDb, now, 0.03);
    }
  }

  public updateEqualizerConfig(next: EqualizerConfig): void {
    this.eqConfig = {
      enabled: next.enabled,
      presetId: next.presetId,
      bands: [...next.bands] as [number, number, number, number, number],
      bassBoost: next.bassBoost,
    };
    if (this.primaryAudio && next.enabled && !this.sourceConnected) {
      this.ensureAnalyserGraph(this.primaryAudio);
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.applyEqualizerGains();
  }

  private async applySinkToElement(
    el: SinkCapableAudioElement,
    deviceId: string,
  ): Promise<void> {
    if (!el.setSinkId) return;
    try {
      const target = deviceId || 'default';
      if (el.sinkId !== target) {
        await el.setSinkId(target);
      }
    } catch (err) {
      console.warn('setSinkId failed for device:', deviceId, err);
    }
  }

  public async enumerateOutputDevices(
    requestPermissionIfNeeded = false,
  ): Promise<AudioOutputDevice[]> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return [];
    }

    let devices = await navigator.mediaDevices.enumerateDevices();
    let outputs = devices.filter((d) => d.kind === 'audiooutput');

    const hasReadableLabels = outputs.some((d) => Boolean(d.label && d.label.trim()));
    if (!hasReadableLabels && requestPermissionIfNeeded && navigator.mediaDevices.getUserMedia) {
      try {
        const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        tempStream.getTracks().forEach((track) => track.stop());
        devices = await navigator.mediaDevices.enumerateDevices();
        outputs = devices.filter((d) => d.kind === 'audiooutput');
      } catch {
        // User denied or unavailable; proceed with available outputs
      }
    }

    const seen = new Set<string>();
    const list: AudioOutputDevice[] = [];
    let unnamedIdx = 1;

    for (const d of outputs) {
      if (!d.deviceId || seen.has(d.deviceId)) continue;
      seen.add(d.deviceId);
      const rawLabel = d.label?.trim();
      const label =
        rawLabel ||
        (d.deviceId === 'default'
          ? 'Default Audio Device'
          : `Bluetooth / Audio Device ${unnamedIdx++}`);
      list.push({ deviceId: d.deviceId, label });
    }

    return list;
  }

  public async pickAudioOutputNative(): Promise<AudioOutputDevice | null> {
    const md = navigator.mediaDevices as MediaDevicesWithSelectOutput | undefined;
    if (!md?.selectAudioOutput) return null;
    try {
      const info = await md.selectAudioOutput();
      return {
        deviceId: info.deviceId,
        label: info.label || 'Selected Bluetooth Device',
      };
    } catch {
      return null;
    }
  }

  public async updateDualBluetoothConfig(next: DualBluetoothConfig): Promise<void> {
    this.dualConfig = { ...next };

    const primary = this.ensurePrimaryAudio();
    primary.volume = this.computeEffectiveVolume(next.volume1);
    await this.applySinkToElement(primary, next.device1Id);

    if (
      this.ctx &&
      'setSinkId' in this.ctx &&
      typeof (this.ctx as unknown as { setSinkId?: (id: string) => Promise<void> }).setSinkId ===
        'function'
    ) {
      try {
        await (this.ctx as unknown as { setSinkId: (id: string) => Promise<void> }).setSinkId(
          next.device1Id || '',
        );
      } catch {
        // Ignore if AudioContext setSinkId unsupported
      }
    }

    if (this.isDualActive()) {
      const secondary = this.ensureSecondaryAudio();
      secondary.volume = this.computeEffectiveVolume(next.volume2);
      await this.applySinkToElement(secondary, next.device2Id);

      if (this.currentTrackId && !primary.paused) {
        await this.syncAndStartSecondary(primary);
      }
    } else {
      this.pauseSecondary();
      this.stopSyncMonitor();
    }
  }

  private async syncAndStartSecondary(primary: SinkCapableAudioElement): Promise<void> {
    if (!this.isDualActive() || !this.currentStreamUrl) return;
    const secondary = this.ensureSecondaryAudio();
    const streamUrl = this.currentStreamUrl;

    if (secondary.getAttribute('src') !== streamUrl) {
      secondary.src = streamUrl;
    }

    await this.applySinkToElement(secondary, this.dualConfig.device2Id);
    secondary.volume = this.computeEffectiveVolume(this.dualConfig.volume2);

    const targetTime = Math.max(
      0,
      primary.currentTime + this.dualConfig.syncOffsetMs / 1000,
    );
    try {
      secondary.currentTime = targetTime;
    } catch {
      // Will sync on monitor tick once metadata loads
    }

    try {
      await secondary.play();
      this.startSyncMonitor();
    } catch (err) {
      console.warn('Secondary Bluetooth playback start failed:', err);
    }
  }

  private pauseSecondary(): void {
    if (this.secondaryAudio && !this.secondaryAudio.paused) {
      this.secondaryAudio.pause();
    }
  }

  private startSyncMonitor(): void {
    this.stopSyncMonitor();
    this.syncInterval = window.setInterval(() => {
      if (
        !this.primaryAudio ||
        !this.secondaryAudio ||
        this.primaryAudio.paused ||
        !this.isDualActive()
      ) {
        return;
      }
      const desired = Math.max(
        0,
        this.primaryAudio.currentTime + this.dualConfig.syncOffsetMs / 1000,
      );
      const drift = Math.abs(this.secondaryAudio.currentTime - desired);
      if (drift > 0.085 && this.secondaryAudio.readyState >= 2) {
        this.secondaryAudio.currentTime = desired;
      }
    }, 600);
  }

  private stopSyncMonitor(): void {
    if (this.syncInterval !== null) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
    }
  }

  public setCallbacks(cbs: AudioEngineCallbacks): void {
    this.callbacks = cbs;
  }

  public setVolume(value: number): void {
    this.masterVolume = Math.max(0, Math.min(1, value));
    if (this.primaryAudio) {
      this.primaryAudio.volume = this.computeEffectiveVolume(this.dualConfig.volume1);
    }
    if (this.secondaryAudio) {
      this.secondaryAudio.volume = this.computeEffectiveVolume(this.dualConfig.volume2);
    }
  }

  public async playTrack(trackId: string, directSrc?: string): Promise<void> {
    const seq = ++this.playRequestSeq;
    const primary = this.ensurePrimaryAudio();
    this.ensureAnalyserGraph(primary);

    // Only await setSinkId if a non-default Bluetooth sink is explicitly chosen
    // so mobile Android WebView / iOS Safari never lose the user-gesture window
    if (this.dualConfig.device1Id && this.dualConfig.device1Id !== 'default') {
      await this.applySinkToElement(primary, this.dualConfig.device1Id);
    }

    const candidates = getStreamCandidatesSync(trackId, directSrc);
    if (seq !== this.playRequestSeq) return;

    this.activeCandidates = candidates;
    this.candidateIndex = 0;
    this.currentTrackId = trackId;

    let lastError: unknown = null;

    for (let i = 0; i < candidates.length; i++) {
      if (seq !== this.playRequestSeq) return;
      this.candidateIndex = i;
      const url = candidates[i];
      this.currentStreamUrl = url;

      try {
        if (primary.getAttribute('src') !== url) {
          primary.src = url;
          primary.currentTime = 0;
        }
        primary.volume = this.computeEffectiveVolume(this.dualConfig.volume1);
        if (this.ctx && this.ctx.state === 'suspended') {
          void this.ctx.resume();
        }
        await primary.play();

        if (this.isDualActive()) {
          await this.syncAndStartSecondary(primary);
        } else {
          this.pauseSecondary();
        }
        return;
      } catch (err) {
        if (seq !== this.playRequestSeq) return;
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (url.startsWith('/api/stream/')) {
          markBackendUnavailable();
        }
        lastError = err;
      }
    }

    // Final Android WebView CORS-free fallback if crossOrigin caused playback rejection
    if (candidates.length > 0 && primary.crossOrigin && !this.sourceConnected) {
      try {
        primary.removeAttribute('crossorigin');
        primary.crossOrigin = null;
        const fallbackUrl = candidates[candidates.length - 1];
        this.currentStreamUrl = fallbackUrl;
        primary.src = fallbackUrl;
        primary.load();
        await primary.play();
        return;
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Gaana load nahi ho saka. Internet check karke dobara tap karein.');
  }

  public async resume(): Promise<void> {
    const primary = this.ensurePrimaryAudio();
    this.ensureAnalyserGraph(primary);
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    await primary.play();
    if (this.isDualActive()) {
      await this.syncAndStartSecondary(primary);
    }
  }

  public pause(): void {
    if (this.primaryAudio) {
      this.primaryAudio.pause();
    }
    this.pauseSecondary();
    this.stopSyncMonitor();
  }

  public seek(seconds: number): void {
    if (!this.primaryAudio || !Number.isFinite(this.primaryAudio.duration)) return;
    const clamped = Math.max(0, Math.min(this.primaryAudio.duration, seconds));
    this.primaryAudio.currentTime = clamped;
    if (this.secondaryAudio && this.isDualActive() && this.secondaryAudio.readyState >= 1) {
      const target = Math.max(0, clamped + this.dualConfig.syncOffsetMs / 1000);
      this.secondaryAudio.currentTime = target;
    }
  }

  public stop(): void {
    this.playRequestSeq++;
    this.stopSyncMonitor();
    if (this.primaryAudio) {
      this.primaryAudio.pause();
      this.primaryAudio.removeAttribute('src');
      this.primaryAudio.load();
    }
    if (this.secondaryAudio) {
      this.secondaryAudio.pause();
      this.secondaryAudio.removeAttribute('src');
      this.secondaryAudio.load();
    }
    this.currentTrackId = null;
    this.currentStreamUrl = null;
  }

  public getCurrentTime(): number {
    return this.primaryAudio ? this.primaryAudio.currentTime : 0;
  }

  public getDuration(): number {
    return this.primaryAudio && Number.isFinite(this.primaryAudio.duration)
      ? this.primaryAudio.duration
      : 0;
  }

  public getCurrentTrackId(): string | null {
    return this.currentTrackId;
  }

  public getWaveformLevels(barCount = 24): number[] {
    if (!this.primaryAudio || this.primaryAudio.paused) {
      return Array.from({ length: barCount }, () => 0.1);
    }

    if (this.analyser && this.sourceConnected) {
      this.analyser.getByteFrequencyData(this.freqBins);
      const usableBins = Math.min(36, this.freqBins.length);
      let sum = 0;
      const levels: number[] = [];
      for (let i = 0; i < barCount; i++) {
        const idx = Math.floor((i / barCount) * usableBins);
        const raw = this.freqBins[idx] / 255;
        sum += raw;
        levels.push(Math.max(0.1, Math.min(1, Math.pow(raw, 0.85) * 1.15)));
      }
      if (sum > 0.05) {
        return levels;
      }
    }

    const t = performance.now() * 0.0042;
    return Array.from({ length: barCount }, (_, i) => {
      const wave =
        0.3 +
        0.24 * Math.sin(t + i * 0.52) +
        0.18 * Math.cos(t * 1.35 - i * 0.34);
      return Math.max(0.12, Math.min(0.88, wave));
    });
  }
}

export const madhurAudio = new MadhurAudioEngine();
