import { useState, type FormEvent } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';

interface NewSongModalProps {
  isOpen: boolean;
  isCreating: boolean;
  error: string | null;
  onClose: () => void;
  onCreate: (title: string) => Promise<void>;
  onImportFromGallery: () => void;
}

const SUGGESTED_NAMES = ['Ve Kamleya', 'Sawar Loon', 'Raatan Lambiyan', 'Naina'];

export function NewSongModal({
  isOpen,
  isCreating,
  error,
  onClose,
  onCreate,
  onImportFromGallery,
}: NewSongModalProps) {
  const [title, setTitle] = useState('');

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isCreating || !title.trim()) return;
    await onCreate(title.trim());
    setTitle('');
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-song-heading"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#13151C] border border-white/[0.09] p-6 sm:p-7">
        <div className="flex items-center justify-between mb-5">
          <h2
            id="new-song-heading"
            className="font-serif text-2xl text-[#F4F2EE] tracking-tight"
          >
            Naya Gaana
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isCreating}
            aria-label="Band karein"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-[#8E92A4] hover:text-[#F4F2EE] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="song-title-input"
              className="block text-sm text-[#8E92A4] mb-2"
            >
              Gaane ka naam likhein
            </label>
            <input
              id="song-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Jaise: Ve Kamleya, Sawar Loon, Naina..."
              maxLength={80}
              disabled={isCreating}
              autoFocus
              className="w-full h-12 px-4 rounded-xl bg-[#0B0C10] border border-white/[0.1] text-[#F4F2EE] placeholder:text-[#8E92A4]/60 text-base focus:outline-none focus:border-[#E2A2A8] transition-colors"
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            {SUGGESTED_NAMES.map((name) => (
              <button
                key={name}
                type="button"
                disabled={isCreating}
                onClick={() => setTitle(name)}
                className="text-[#8E92A4] hover:text-[#E2A2A8] transition-colors underline-offset-4 hover:underline whitespace-nowrap"
              >
                {name}
              </button>
            ))}
          </div>

          {error && <p className="text-sm text-rose-300">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isCreating}
              className="px-4 py-2.5 min-h-[44px] text-sm text-[#8E92A4] hover:text-[#F4F2EE] transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreating || !title.trim()}
              className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#E2A2A8] text-[#0B0C10] hover:bg-[#EEB9BE] text-sm font-medium inline-flex items-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {isCreating && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isCreating ? 'Khoj rahe hain...' : 'Chalayein'}</span>
            </button>
          </div>
        </form>

        {/* Direct Import from Device Gallery Option */}
        <div className="mt-6 pt-5 border-t border-white/[0.07]">
          <button
            type="button"
            disabled={isCreating}
            onClick={() => {
              onClose();
              onImportFromGallery();
            }}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0B0C10] border border-white/[0.1] hover:border-[#E2A2A8]/60 text-sm text-[#F4F2EE] hover:text-[#E2A2A8] inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <ImagePlus className="w-4 h-4" />
            <span>Gallery se Import Karein</span>
          </button>
        </div>
      </div>
    </div>
  );
}
