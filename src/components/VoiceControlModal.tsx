import { useState, type FormEvent } from 'react';
import { Loader2, Mic, MicOff, Send, X } from 'lucide-react';

interface VoiceControlModalProps {
  isOpen: boolean;
  isListening: boolean;
  isAlwaysOn: boolean;
  isTranscribing: boolean;
  interimTranscript: string;
  lastTranscript: string;
  feedbackText: string;
  errorText: string | null;
  speechSupported: boolean;
  onClose: () => void;
  onStartOnce: () => void;
  onStopListening: () => void;
  onToggleAlwaysOn: () => void;
  onRunCommandText: (text: string) => void;
}

const EXAMPLE_COMMANDS = [
  'Hey voice Pal Pal gaana chalao',
  'Hey voice Tum Hi Ho chalao',
  'Agla gaana chalao',
  'Gaana roko',
];

export function VoiceControlModal({
  isOpen,
  isListening,
  isAlwaysOn,
  isTranscribing,
  interimTranscript,
  lastTranscript,
  feedbackText,
  errorText,
  speechSupported,
  onClose,
  onStartOnce,
  onStopListening,
  onToggleAlwaysOn,
  onRunCommandText,
}: VoiceControlModalProps) {
  const [typedCommand, setTypedCommand] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = typedCommand.trim();
    if (!cleaned) return;
    onRunCommandText(cleaned);
    setTypedCommand('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hey-voice-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#13151C] border border-white/[0.08] p-6 sm:p-7 shadow-2xl space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Mic className="w-5 h-5 text-[#E2A2A8]" />
            <h2
              id="hey-voice-title"
              className="font-serif text-2xl text-[#F4F2EE] tracking-tight"
            >
              Hey Voice
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Band karein"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#8E92A4] hover:text-[#F4F2EE] hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Center Mic Trigger */}
        <div className="flex flex-col items-center text-center py-2 space-y-4">
          <button
            type="button"
            disabled={isTranscribing}
            onClick={isListening ? onStopListening : onStartOnce}
            aria-label={isListening ? 'Sunna rokein' : 'Bolna shuru karein'}
            className={`w-20 h-20 rounded-full flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8] disabled:opacity-60 ${
              isListening
                ? 'bg-[#E2A2A8] text-[#0B0C10] ring-8 ring-[#E2A2A8]/20 scale-105'
                : 'bg-[#0B0C10] border border-white/[0.14] text-[#E2A2A8] hover:border-[#E2A2A8]'
            }`}
          >
            {isTranscribing ? (
              <Loader2 className="w-8 h-8 animate-spin" />
            ) : isListening ? (
              <Mic className="w-8 h-8" />
            ) : (
              <Mic className="w-8 h-8" />
            )}
          </button>

          <div className="space-y-1 min-h-[44px]">
            <p className="text-sm text-[#F4F2EE]">
              {isTranscribing
                ? 'Awaaz samajh rahe hain...'
                : isListening
                  ? 'Sun rahe hain... Bolein: "Hey voice Pal Pal gaana chalao"'
                  : 'Mic dabayein aur gaane ka naam bolein'}
            </p>
            {(interimTranscript || lastTranscript) && (
              <p className="text-xs text-[#E2A2A8] italic">
                &ldquo;{interimTranscript || lastTranscript}&rdquo;
              </p>
            )}
            {feedbackText && !interimTranscript && (
              <p className="text-xs text-[#8E92A4]">{feedbackText}</p>
            )}
          </div>
        </div>

        {errorText && (
          <p className="text-xs text-rose-300 text-center bg-rose-500/10 border border-rose-500/20 rounded-xl px-3.5 py-2.5">
            {errorText}
          </p>
        )}

        {/* Hands-free "Hey Voice" Wake Word Toggle */}
        {speechSupported && (
          <div className="flex items-center justify-between gap-4 rounded-xl bg-[#0B0C10] border border-white/[0.08] px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm text-[#F4F2EE] font-medium">
                &ldquo;Hey Voice&rdquo; Hands-Free
              </p>
              <p className="text-xs text-[#8E92A4]">
                Bina dabaye sidha &ldquo;Hey voice Pal Pal chalao&rdquo; bolein
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isAlwaysOn}
              onClick={onToggleAlwaysOn}
              className={`shrink-0 min-h-[36px] px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                isAlwaysOn
                  ? 'bg-[#E2A2A8] text-[#0B0C10]'
                  : 'bg-[#13151C] border border-white/[0.12] text-[#F4F2EE]/80 hover:border-[#E2A2A8]/60'
              }`}
            >
              {isAlwaysOn ? (
                <>
                  <Mic className="w-3.5 h-3.5" />
                  <span>Chalu</span>
                </>
              ) : (
                <>
                  <MicOff className="w-3.5 h-3.5" />
                  <span>Band</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Quick Voice Command Examples (also clickable to test immediately) */}
        <div className="space-y-2">
          <p className="text-xs text-[#8E92A4]">Koshish karein (bolein ya tap karein):</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {EXAMPLE_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => onRunCommandText(cmd)}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-[#0B0C10] border border-white/[0.08] hover:border-[#E2A2A8]/50 text-left text-xs text-[#F4F2EE]/85 hover:text-[#E2A2A8] transition-colors truncate"
              >
                &ldquo;{cmd}&rdquo;
              </button>
            ))}
          </div>
        </div>

        {/* Fallback text voice-command bar if device has no microphone */}
        <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={typedCommand}
            onChange={(e) => setTypedCommand(e.target.value)}
            placeholder="Ya command likhein: Hey voice Pal Pal chalao"
            className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#0B0C10] border border-white/[0.1] text-sm text-[#F4F2EE] placeholder:text-[#8E92A4]/60 focus:outline-none focus:border-[#E2A2A8]"
          />
          <button
            type="submit"
            disabled={!typedCommand.trim()}
            aria-label="Command chalayein"
            className="w-11 h-11 rounded-xl bg-[#E2A2A8] text-[#0B0C10] hover:bg-[#EEB9BE] disabled:opacity-40 flex items-center justify-center shrink-0 transition-colors"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
