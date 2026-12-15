import type { Locale } from './types';

interface TauriInternals {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

interface TauriWindow extends Window {
  __TAURI_INTERNALS__?: TauriInternals;
}

export interface StudioToastDetail {
  message: string;
  tone: 'success' | 'info' | 'error';
}

export const STUDIO_TOAST_EVENT = 'fusebeads:toast';

export function isTauriDesktop(): boolean {
  return typeof window !== 'undefined' && Boolean((window as TauriWindow).__TAURI_INTERNALS__);
}

export function emitStudioToast(
  message: string,
  tone: 'success' | 'info' | 'error' = 'success'
): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<StudioToastDetail>(STUDIO_TOAST_EVENT, {
      detail: { message, tone },
    })
  );
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauriDesktop()) {
    try {
      await (window as TauriWindow).__TAURI_INTERNALS__!.invoke('open_external_url', { url });
      return;
    } catch (err) {
      emitStudioToast(
        err instanceof Error ? err.message : 'Failed to open link in system browser',
        'error'
      );
      return;
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export interface SaveExportFileOptions {
  filename: string;
  bytes: Uint8Array;
  mimeType: string;
  filterName: string;
  extensions: string[];
  locale: Locale;
}

/**
 * Cross-platform file export helper:
 * - In Tauri Desktop: opens the native OS Save File dialog, writes directly to disk, and emits a confirmation toast.
 * - In Web / PWA: triggers browser download and emits a confirmation toast.
 */
export async function saveExportFile(options: SaveExportFileOptions): Promise<boolean> {
  const { filename, bytes, mimeType, filterName, extensions, locale } = options;
  const isZh = locale === 'zh';

  if (isTauriDesktop()) {
    try {
      const savedPath = await (window as TauriWindow).__TAURI_INTERNALS__!.invoke<string | null>(
        'save_export_file',
        {
          filename,
          bytes: Array.from(bytes),
          filterName,
          extensions,
        }
      );

      if (!savedPath) {
        emitStudioToast(isZh ? '已取消保存' : 'Save cancelled', 'info');
        return false;
      }

      emitStudioToast(
        isZh ? `已保存到：${savedPath}` : `Saved to ${savedPath}`,
        'success'
      );
      return true;
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      emitStudioToast(
        isZh ? `保存失败：${detail}` : `Save failed: ${detail}`,
        'error'
      );
      return false;
    }
  }

  try {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = filename;
    link.href = url;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    emitStudioToast(
      isZh ? `已导出文件：${filename}` : `Downloaded ${filename}`,
      'success'
    );
    return true;
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    emitStudioToast(
      isZh ? `导出失败：${detail}` : `Export failed: ${detail}`,
      'error'
    );
    return false;
  }
}
