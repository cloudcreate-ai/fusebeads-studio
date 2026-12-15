import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { STUDIO_TOAST_EVENT, type StudioToastDetail } from '../core/save-file';

export default function ExportToast() {
  const [toast, setToast] = useState<StudioToastDetail | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<StudioToastDetail>).detail;
      if (!detail?.message) return;
      setToast(detail);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setToast(null), 4500);
    };

    window.addEventListener(STUDIO_TOAST_EVENT, onToast);
    return () => {
      window.removeEventListener(STUDIO_TOAST_EVENT, onToast);
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (!toast) return null;

  const toneStyle =
    toast.tone === 'error'
      ? 'border-rose-300 bg-rose-50 text-rose-900'
      : toast.tone === 'info'
        ? 'border-zinc-300 bg-white text-zinc-800'
        : 'border-emerald-300 bg-emerald-50 text-emerald-950';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed right-5 bottom-5 z-50 flex max-w-md items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold shadow-lg transition ${toneStyle}`}
    >
      {toast.tone === 'error' ? (
        <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
      ) : toast.tone === 'info' ? (
        <Info className="h-4 w-4 shrink-0 text-zinc-500" />
      ) : (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
      )}
      <span className="break-all leading-relaxed">{toast.message}</span>
      <button
        type="button"
        onClick={() => setToast(null)}
        aria-label="Dismiss notification"
        className="ml-1 shrink-0 rounded-md p-0.5 opacity-60 transition hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
