import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  busyLabel?: string;
  /** Agar berilsa, tasdiqlash uchun foydalanuvchi aynan shu matnni qayta yozishi shart. */
  requireConfirmText?: string;
  requireConfirmHint?: string;
  tone?: 'danger' | 'warning';
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'O‘chirish',
  cancelLabel = 'Bekor qilish',
  busyLabel = 'Bajarilmoqda...',
  requireConfirmText,
  requireConfirmHint,
  tone = 'danger',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [typedText, setTypedText] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  const expected = (requireConfirmText ?? '').trim();
  const needsTyping = expected.length > 0;
  const textMatches = !needsTyping || typedText.trim() === expected;
  const canSubmit = !busy && textMatches;

  useEffect(() => {
    if (!open) return;
    setTypedText('');
    setBusy(false);
    setErrorMsg(null);

    const prevActive = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      if (needsTyping && inputRef.current) {
        inputRef.current.focus();
      } else if (dialogRef.current) {
        dialogRef.current.focus();
      }
    }, 10);

    return () => {
      window.clearTimeout(timer);
      if (prevActive && typeof prevActive.focus === 'function') {
        prevActive.focus();
      }
    };
  }, [open, needsTyping, expected]);

  const executeConfirm = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await onConfirm();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Amalni bajarib bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (busy) return;
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Enter') {
        if (document.activeElement === cancelBtnRef.current) return;
        if (!canSubmit) return;
        e.preventDefault();
        void executeConfirm();
      } else if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!open) return null;

  const isDanger = tone === 'danger';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isDanger ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 id={titleId} className="text-base font-bold text-slate-900">
                {title}
              </h3>
              <p id={descId} className="text-sm text-slate-600 mt-1 leading-relaxed">
                {description}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Yopish"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {needsTyping && (
          <div className="space-y-1.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
            <label className="block text-xs font-semibold text-slate-700">
              {requireConfirmHint || (
                <>
                  Tasdiqlash uchun{' '}
                  <span className="font-mono-num font-bold text-red-700 select-all">
                    {expected}
                  </span>{' '}
                  nomini aynan yozing:
                </>
              )}
            </label>
            <input
              ref={inputRef}
              type="text"
              disabled={busy}
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder={expected}
              autoComplete="off"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-red-500"
            />
          </div>
        )}

        {errorMsg && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
            {errorMsg}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="h-10 px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            disabled={!canSubmit}
            onClick={() => void executeConfirm()}
            className={`h-10 px-4 rounded-xl text-xs font-bold text-white inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${
              isDanger ? 'bg-red-700 hover:bg-red-800' : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
