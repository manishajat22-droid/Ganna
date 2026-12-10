import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, X } from 'lucide-react';

interface PrivatePasswordModalProps {
  mode: 'unlock' | 'change' | null;
  isDefaultPassword: boolean;
  onClose: () => void;
  onUnlock: (password: string) => boolean;
  onChangePassword: (currentPassword: string, nextPassword: string) => string | null;
}

export function PrivatePasswordModal({
  mode,
  isDefaultPassword,
  onClose,
  onUnlock,
  onChangePassword,
}: PrivatePasswordModalProps) {
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode) {
      setPassword('');
      setNewPassword('');
      setShowPassword(false);
      setError(null);
    }
  }, [mode]);

  if (!mode) return null;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (mode === 'unlock') {
      const ok = onUnlock(password.trim());
      if (!ok) {
        setError(
          isDefaultPassword
            ? 'Galat password. Demo password: 12345'
            : 'Galat password. Dobara koshish karein.',
        );
        return;
      }
      setPassword('');
      setError(null);
      return;
    }

    const errMsg = onChangePassword(password.trim(), newPassword.trim());
    if (errMsg) {
      setError(errMsg);
      return;
    }
    setPassword('');
    setNewPassword('');
    setError(null);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="private-modal-heading"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#13151C] border border-white/[0.09] p-6 sm:p-7">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <Lock className="w-5 h-5 text-[#E2A2A8]" />
            <h2
              id="private-modal-heading"
              className="font-serif text-2xl text-[#F4F2EE] tracking-tight"
            >
              {mode === 'unlock' ? 'Private Folder' : 'Password Badlein'}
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

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="private-pin-input"
              className="block text-sm text-[#8E92A4] mb-2"
            >
              {mode === 'unlock' ? 'Password daalein' : 'Purana password daalein'}
            </label>
            <div className="relative">
              <input
                id="private-pin-input"
                type={showPassword ? 'text' : 'password'}
                inputMode="numeric"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                placeholder={isDefaultPassword ? 'Demo: 12345' : 'Password'}
                autoFocus
                maxLength={24}
                className="w-full h-12 pl-4 pr-12 rounded-xl bg-[#0B0C10] border border-white/[0.1] text-[#F4F2EE] placeholder:text-[#8E92A4]/60 text-base tracking-widest focus:outline-none focus:border-[#E2A2A8] transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Password chhupayein' : 'Password dekhein'}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[#8E92A4] hover:text-[#F4F2EE] transition-colors"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {mode === 'change' && (
            <div>
              <label
                htmlFor="private-new-pin-input"
                className="block text-sm text-[#8E92A4] mb-2"
              >
                Naya password (kam se kam 4 digits)
              </label>
              <input
                id="private-new-pin-input"
                type={showPassword ? 'text' : 'password'}
                inputMode="numeric"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setError(null);
                }}
                placeholder="Naya password"
                maxLength={24}
                className="w-full h-12 px-4 rounded-xl bg-[#0B0C10] border border-white/[0.1] text-[#F4F2EE] placeholder:text-[#8E92A4]/60 text-base tracking-widest focus:outline-none focus:border-[#E2A2A8] transition-colors"
              />
            </div>
          )}

          {mode === 'unlock' && isDefaultPassword && (
            <p className="text-xs text-[#8E92A4]">
              Demo password: <span className="text-[#F4F2EE] font-medium tabular-nums">12345</span>
            </p>
          )}

          {error && <p className="text-sm text-rose-300">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 min-h-[44px] text-sm text-[#8E92A4] hover:text-[#F4F2EE] transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!password.trim() || (mode === 'change' && newPassword.trim().length < 4)}
              className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#E2A2A8] text-[#0B0C10] hover:bg-[#EEB9BE] text-sm font-medium transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {mode === 'unlock' ? 'Folder Kholein' : 'Save Karein'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
