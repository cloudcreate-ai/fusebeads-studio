import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Download,
  ExternalLink,
  Globe,
  Grid3X3,
  WifiOff,
} from 'lucide-react';
import type { Locale } from '../core/types';
import { isTauriDesktop, openExternalUrl } from '../core/save-file';
import { BeadStudio, ColorMatcher } from '../studio';
import { trackStudioEvent } from './analytics';
import { SAMPLE_PATTERNS } from './sample-patterns';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type AppTab = 'studio' | 'colors';

const LOCALE_STORAGE_KEY = 'fusebeads-studio:locale';

function detectInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'en' || saved === 'zh') return saved;
  } catch {
    // ignore
  }
  if (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('zh')) {
    return 'zh';
  }
  return 'en';
}

export default function App() {
  const [locale, setLocale] = useState<Locale>(detectInitialLocale);
  const [tab, setTab] = useState<AppTab>('studio');
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  const isDesktopApp = isTauriDesktop();
  const isZh = locale === 'zh';

  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // ignore
    }
  }, [locale]);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
      trackStudioEvent('pwa_install', { locale });
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    // Route external http(s) links to system browser when running inside Tauri Desktop
    const onDocumentClick = (e: MouseEvent) => {
      if (!isTauriDesktop()) return;
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute('href');
      if (href && (href.startsWith('https://') || href.startsWith('http://'))) {
        e.preventDefault();
        void openExternalUrl(href);
      }
    };
    document.addEventListener('click', onDocumentClick);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      document.removeEventListener('click', onDocumentClick);
    };
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-zinc-900">
      {/* Compact Desktop / PWA Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 sm:gap-3 sm:px-4 sm:py-2">
          {/* Brand + Offline Badge */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-2">
              <img src="/favicon.svg" alt="" className="h-7 w-7 rounded-lg shadow-2xs" />
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-extrabold tracking-tight text-zinc-900">
                    FuseBeads Studio
                  </span>
                  <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-600">
                    {isDesktopApp ? 'Desktop' : 'PWA'}
                  </span>
                </div>
                <p className="hidden text-[11px] text-zinc-500 sm:block">
                  {isZh
                    ? '100% 本地离线拼豆图纸工作台 · 开源版'
                    : '100% Local & Offline Fuse Bead Pattern Studio'}
                </p>
              </div>
            </div>

            {isOffline && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                <WifiOff className="h-3 w-3" />
                {isZh ? '离线' : 'Offline'}
              </span>
            )}
          </div>

          {/* Right Actions (stays top-right on mobile) */}
          <div className="flex items-center gap-1.5 sm:order-3 sm:gap-2">
            {installPrompt && !installed && (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700 sm:px-3"
              >
                <Download className="h-3.5 w-3.5" />
                {isZh ? '安装' : 'Install'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setLocale((prev) => (prev === 'en' ? 'zh' : 'en'))}
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-bold text-zinc-700 transition hover:bg-zinc-100"
              title={isZh ? 'Switch to English' : '切换为中文'}
            >
              <Globe className="h-3.5 w-3.5 text-zinc-500" />
              {isZh ? 'EN' : '中文'}
            </button>

            <a
              href={isZh ? 'https://fusebeads.io/zh/patterns' : 'https://fusebeads.io/patterns'}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-bold text-zinc-700 transition hover:bg-zinc-100 md:inline-flex"
            >
              {isZh ? '更多免费图纸' : 'More Patterns'}
              <ExternalLink className="h-3 w-3 text-zinc-400" />
            </a>
          </div>

          {/* Primary Workspace Tabs (full-width clean segmented control on mobile) */}
          <nav className="order-3 grid w-full grid-cols-2 rounded-xl border border-zinc-200 bg-zinc-100/80 p-0.5 sm:order-2 sm:inline-flex sm:w-auto">
            <button
              type="button"
              onClick={() => setTab('studio')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                tab === 'studio'
                  ? 'bg-zinc-900 text-white shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <Grid3X3 className="h-3.5 w-3.5" />
              {isZh ? '拼豆图纸工作台' : 'Pattern Maker'}
            </button>
            <button
              type="button"
              onClick={() => setTab('colors')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                tab === 'colors'
                  ? 'bg-zinc-900 text-white shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              {isZh ? '跨品牌色号转换' : 'Color Converter'}
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-1 py-1.5 sm:px-4 sm:py-3">
        {tab === 'studio' ? (
          <BeadStudio
            locale={locale}
            libraryPatterns={SAMPLE_PATTERNS}
            defaultPatternSlug="calico-cat"
            onTrackEvent={trackStudioEvent}
          />
        ) : (
          <div className="mx-auto max-w-6xl">
            <div className="mb-5">
              <h1 className="text-xl font-extrabold text-zinc-900">
                {isZh
                  ? '跨品牌拼豆色号平替查询（CIEDE2000）'
                  : 'Cross-Brand Fuse Bead Color Converter (CIEDE2000)'}
              </h1>
              <p className="mt-1 text-sm text-zinc-600">
                {isZh
                  ? '完全本地离线计算 Perler、Artkal、Hama 与 MARD 之间的视觉感知色差（ΔE）。'
                  : 'Offline perceptual ΔE matching between Perler, Artkal, Hama, and MARD bead palettes.'}
              </p>
            </div>
            <ColorMatcher locale={locale} />
          </div>
        )}
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-zinc-200/80 bg-white px-4 py-3 text-xs text-zinc-500">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
          <div>
            FuseBeads Studio · MIT License ·{' '}
            {isZh
              ? '所有图片与图纸 100% 在本地浏览器处理，不上传服务器'
              : '100% client-side processing — your images never leave your device'}
          </div>
          <div className="flex items-center gap-4">
            <a
              href="https://github.com/cloudcreate-ai/fusebeads-studio"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-zinc-700 hover:text-zinc-900 hover:underline"
            >
              GitHub
            </a>
            <a
              href="https://fusebeads.io"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-zinc-700 hover:text-zinc-900 hover:underline"
            >
              FuseBeads.io
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
