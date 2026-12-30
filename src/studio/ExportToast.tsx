import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { STUDIO_TOAST_EVENT, type StudioToastDetail } from '../core/save-file';
import { useAnimatedPresence } from './useAnimatedPresence';

export default function ExportToast() {
  const [toast, setToast] = useState<StudioToastDetail | null>(null);
  const lastToastRef = useRef<StudioToastDetail | null>(null);
  if (toast) lastToastRef.current = toast;
  const presence = useAnimatedPresence(Boolean(toast), 220);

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

  const displayToast = toast ?? lastToastRef.current;
  if (!presence.mounted || !displayToast) return null;

  const toneStyle =
    displayToast.tone === 'error'
      ? 'border-rose-300 bg-rose-50 text-rose-900'
      : displayToast.tone === 'info'
        ? 'border-zinc-300 bg-white text-zinc-800'
        : 'border-emerald-300 bg-emerald-50 text-emerald-950';

  return (
    <div
      role="status"
      aria-live="polite"
      data-state={presence.state}
      className={`studio-toast fixed inset-x-4 top-14 z-50 mx-auto flex max-w-md items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-lg sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-5 sm:mx-0 sm:px-4 sm:py-3 ${toneStyle}`}
    >
      {displayToast.tone === 'error' ? (
        <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
      ) : displayToast.tone === 'info' ? (
        <Info className="h-4 w-4 shrink-0 text-zinc-500" />
      ) : (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
      )}
      <span className="break-all leading-relaxed">{displayToast.message}</span>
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
