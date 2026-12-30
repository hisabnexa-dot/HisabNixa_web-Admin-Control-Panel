import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { ConfirmDialogState } from '../types/admin';
import { useLanguage } from '../lib/i18n';

interface ConfirmDialogProps {
  state: ConfirmDialogState | null;
  onClose: () => void;
}

export function ConfirmDialog({ state, onClose }: ConfirmDialogProps) {
  const { t } = useLanguage();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (state?.open) {
      setReason('');
      setSubmitting(false);
    }
  }, [state?.open, state?.title]);

  if (!state || !state.open) return null;

  const handleConfirm = async () => {
    if (state.requireReason && !reason.trim()) return;
    setSubmitting(true);
    try {
      await state.onConfirm(reason.trim() || undefined);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md floating-card overflow-hidden border-zinc-700">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-zinc-800">
          <h3 id="confirm-dialog-title" className="text-base font-semibold text-white">
            {state.title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white transition-colors"
            aria-label={t('বন্ধ করুন', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <p className="text-sm leading-relaxed text-zinc-300">{state.description}</p>

          {state.requireReason && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-200">
                {state.reasonLabel || t('কারণ', 'Reason')}
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={state.reasonPlaceholder || t('কারণ লিখুন...', 'Enter reason...')}
                className="w-full px-3 py-2 text-sm rounded-lg border border-zinc-700 bg-black text-white placeholder:text-zinc-500 focus:border-white focus:outline-none resize-none"
              />
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 bg-zinc-950 border-t border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 text-xs font-medium rounded-lg text-zinc-300 border border-zinc-700 bg-transparent hover:bg-zinc-900 transition-colors whitespace-nowrap shrink-0"
          >
            {t('বাতিল', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={submitting || (state.requireReason && !reason.trim())}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-white text-black hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {submitting ? t('চলছে...', 'Processing...') : state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
