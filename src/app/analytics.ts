import { isTauriDesktop } from '../core/save-file';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const GA_ID = import.meta.env.VITE_GA_MEASUREMENT_ID?.trim() || '';

let initialized = false;

/**
 * Optional GA4 bootstrap for hosted PWA deployments (e.g. studio.fusebeads.io).
 * Completely disabled unless VITE_GA_MEASUREMENT_ID is explicitly provided at build time,
 * and ALWAYS disabled inside the native Tauri desktop app.
 */
export function initOptionalGa(): void {
  if (initialized || !GA_ID || typeof window === 'undefined' || isTauriDesktop()) return;
  initialized = true;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer?.push(args);
  };
  window.gtag('js', new Date());
  window.gtag('config', GA_ID, { anonymize_ip: true });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
  document.head.appendChild(script);
}

export function trackStudioEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>
): void {
  if (!GA_ID || typeof window === 'undefined' || isTauriDesktop()) return;
  window.gtag?.('event', eventName, {
    app_surface: 'pwa',
    ...params,
  });
}
