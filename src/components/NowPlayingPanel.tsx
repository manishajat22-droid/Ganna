import { useState } from 'react';
import {
  Bluetooth,
  Heart,
  Loader2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { COVER_FALLBACK_GRADIENTS, SONG_COVERS } from '../data/covers.ts';
import type { Song } from '../types/song.ts';

interface NowPlayingPanelProps {
  song: Song;
  isPlaying: boolean;
  isLoadingAudio: boolean;
  audioError: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  isLooping: boolean;
  isFavorite: boolean;
  isDualBluetoothActive: boolean;
  isEqualizerActive: boolean;
  waveform: number[];
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleLoop: () => void;
  onToggleFavorite: () => void;
  onOpenDualBluetooth: () => void;
  onOpenEqualizer: () => void;
  onRetry: () => void;
  onCloseSheet?: () => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function NowPlayingPanel({
  song,
  isPlaying,
  isLoadingAudio,
  audioError,
  currentTime,
  duration,
  volume,
  isLooping,
  isFavorite,
  isDualBluetoothActive,
  isEqualizerActive,
  waveform,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleLoop,
  onToggleFavorite,
  onOpenDualBluetooth,
  onOpenEqualizer,
  onRetry,
  onCloseSheet,
}: NowPlayingPanelProps) {
  const [imgFailed, setImgFailed] = useState<Record<number, boolean>>({});

  const coverUrl = SONG_COVERS[song.coverIndex] ?? SONG_COVERS[0];
  const fallbackGradient =
    COVER_FALLBACK_GRADIENTS[song.coverIndex] ?? COVER_FALLBACK_GRADIENTS[0];
  const effectiveDuration = duration > 0 ? duration : song.durationSec;
  const progressPct =
    effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;

  return (
    <div className="w-full rounded-2xl bg-[#13151C] border border-white/[0.07] p-6 sm:p-7 flex flex-col">
      {onCloseSheet && (
        <div className="flex items-center justify-between mb-4 lg:hidden">
          <span className="text-xs text-[#8E92A4]">Abhi Chal Raha Hai</span>
          <button
            type="button"
            onClick={onCloseSheet}
            aria-label="Band karein"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-[#8E92A4] hover:text-[#F4F2EE] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8]/60"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Square Fine-Art Visual Anchor */}
      <div
        className="relative aspect-square w-full overflow-hidden rounded-xl mb-6 select-none"
        style={{ background: fallbackGradient }}
      >
        {!imgFailed[song.coverIndex] ? (
          <img
            src={coverUrl}
            alt={song.title}
            referrerPolicy="no-referrer"
            onError={() =>
              setImgFailed((prev) => ({ ...prev, [song.coverIndex]: true }))
            }
            className={`w-full h-full object-cover transition-transform duration-700 ease-out ${
              isPlaying ? 'scale-[1.03]' : 'scale-100'
            }`}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <span className="font-serif text-5xl text-[#F4F2EE]/30 italic">
              {song.title.charAt(0)}
            </span>
          </div>
        )}
      </div>

      {/* Active Song Name Only + Dual Bluetooth & Favorite controls */}
      <div className="flex items-center justify-between gap-2 mb-4">
        <h2 className="font-serif text-3xl sm:text-[34px] leading-tight text-[#F4F2EE] tracking-tight truncate">
          {song.title}
        </h2>
        <div className="flex items-center shrink-0 -mr-2">
          <button
            type="button"
            onClick={onOpenEqualizer}
            aria-label="Equalizer kholein"
            title="Equalizer"
            className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8]/60 ${
              isEqualizerActive
                ? 'text-[#E2A2A8]'
                : 'text-[#8E92A4] hover:text-[#F4F2EE]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenDualBluetooth}
            aria-label="Dual Bluetooth jodein"
            title="Dual Bluetooth"
            className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8]/60 ${
              isDualBluetoothActive
                ? 'text-[#E2A2A8]'
                : 'text-[#8E92A4] hover:text-[#F4F2EE]'
            }`}
          >
            <Bluetooth className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onToggleFavorite}
            aria-label={isFavorite ? 'Pasandida se hatayein' : 'Pasandida mein jodein'}
            className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8]/60 ${
              isFavorite
                ? 'text-[#E2A2A8]'
                : 'text-[#8E92A4] hover:text-[#F4F2EE]'
            }`}
          >
            <Heart className={`w-5 h-5 ${isFavorite ? 'fill-current' : ''}`} />
          </button>
        </div>
      </div>

      {/* Subtle Reactive Audio Wave / Loading / Error State */}
      <div className="h-8 mb-5 flex items-center">
        {isLoadingAudio ? (
          <div className="flex items-center gap-2.5 text-sm text-[#E2A2A8]">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>Gaana chal raha hai...</span>
          </div>
        ) : audioError ? (
          <div className="flex items-center justify-between gap-3 w-full text-sm">
            <span className="text-rose-300 truncate">{audioError}</span>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E2A2A8] hover:text-[#F4F2EE] whitespace-nowrap shrink-0 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Dobara koshish
            </button>
          </div>
        ) : (
          <div
            className="w-full h-7 flex items-center gap-[4px]"
            aria-hidden="true"
          >
            {waveform.map((level, i) => (
              <div
                key={i}
                className="flex-1 rounded-full bg-[#E2A2A8]/70 transition-transform duration-100"
                style={{
                  height: '100%',
                  transform: `scaleY(${isPlaying ? Math.max(0.12, level) : 0.12})`,
                  opacity: isPlaying ? 0.45 + level * 0.55 : 0.22,
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* Seek Bar */}
      <div className="mb-6">
        <div className="relative h-5 flex items-center">
          <div className="w-full h-1 rounded-full bg-white/[0.1] overflow-hidden">
            <div
              className="h-full bg-[#E2A2A8] transition-[width] duration-100"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={effectiveDuration || 1}
            step={0.1}
            value={Math.min(currentTime, effectiveDuration || 1)}
            disabled={duration <= 0 || isLoadingAudio}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Gaana aage peeche karein"
            className="madhur-range absolute inset-0 w-full h-full opacity-100"
          />
        </div>
        <div className="flex items-center justify-between text-xs text-[#8E92A4] tabular-nums mt-1">
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(effectiveDuration)}</span>
        </div>
      </div>

      {/* Main Transport Controls */}
      <div className="flex items-center justify-between mb-6">
        <button
          type="button"
          onClick={onToggleLoop}
          aria-label="Dobara chalayein"
          aria-pressed={isLooping}
          className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8]/60 ${
            isLooping ? 'text-[#E2A2A8]' : 'text-[#8E92A4] hover:text-[#F4F2EE]'
          }`}
        >
          <Repeat className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Pichhla gaana"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#F4F2EE]/85 hover:text-[#F4F2EE] hover:bg-white/[0.06] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8]/60"
          >
            <SkipBack className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={isLoadingAudio}
            aria-label={isPlaying ? 'Rokein' : 'Chalayein'}
            className="w-14 h-14 flex items-center justify-center rounded-full bg-[#E2A2A8] text-[#0B0C10] hover:bg-[#EEB9BE] active:scale-95 transition-all disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#13151C]"
          >
            {isLoadingAudio ? (
              <Loader2 className="w-6 h-6 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-6 h-6 fill-current" />
            ) : (
              <Play className="w-6 h-6 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            aria-label="Agla gaana"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#F4F2EE]/85 hover:text-[#F4F2EE] hover:bg-white/[0.06] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8]/60"
          >
            <SkipForward className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onVolumeChange(volume > 0 ? 0 : 0.85)}
          aria-label={volume === 0 ? 'Awaaz kholein' : 'Awaaz band karein'}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#8E92A4] hover:text-[#F4F2EE] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8]/60"
        >
          {volume === 0 ? (
            <VolumeX className="w-4 h-4" />
          ) : (
            <Volume2 className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Quiet Volume + Dual Bluetooth Shortcut Strip */}
      <div className="flex items-center gap-4 pt-4 border-t border-white/[0.06]">
        <div className="relative flex-1 h-5 flex items-center">
          <div className="w-full h-1 rounded-full bg-white/[0.1] overflow-hidden">
            <div
              className="h-full bg-[#F4F2EE]/60"
              style={{ width: `${volume * 100}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            aria-label="Awaaz kam ya zyada karein"
            className="madhur-range absolute inset-0 w-full h-full"
          />
        </div>
        <button
          type="button"
          onClick={onOpenEqualizer}
          className={`text-xs whitespace-nowrap shrink-0 transition-colors ${
            isEqualizerActive
              ? 'text-[#E2A2A8]'
              : 'text-[#8E92A4] hover:text-[#F4F2EE]'
          }`}
        >
          {isEqualizerActive ? 'EQ On' : 'Equalizer'}
        </button>
        <button
          type="button"
          onClick={onOpenDualBluetooth}
          className={`text-xs whitespace-nowrap shrink-0 transition-colors ${
            isDualBluetoothActive
              ? 'text-[#E2A2A8]'
              : 'text-[#8E92A4] hover:text-[#F4F2EE]'
          }`}
        >
          {isDualBluetoothActive ? '2 Bluetooth On' : 'Dual Bluetooth'}
        </button>
      </div>
    </div>
  );
}
