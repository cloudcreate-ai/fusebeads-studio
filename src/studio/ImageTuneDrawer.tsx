import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Pipette, RotateCcw, Sliders } from 'lucide-react';
import type { BgRemovalMode } from '../core/converter';
import type { Locale } from '../core/types';

export interface ImageTuneDrawerProps {
  locale: Locale;
  brightness: number;
  contrast: number;
  saturation: number;
  maxColors: number;
  bgRemovalMode: BgRemovalMode;
  bgColorHex: string;
  bgTolerance: number;
  dither: boolean;
  denoise: boolean;
  pixelExact: boolean;
  sourceWidth: number;
  sourceHeight: number;
  isPickingBg: boolean;
  onBrightness: (v: number) => void;
  onContrast: (v: number) => void;
  onSaturation: (v: number) => void;
  onMaxColors: (v: number) => void;
  onBgRemovalMode: (m: BgRemovalMode) => void;
  onBgColorHex: (hex: string) => void;
  onBgTolerance: (v: number) => void;
  onDither: (v: boolean) => void;
  onDenoise: (v: boolean) => void;
  onTogglePixelExact: (v: boolean) => void;
  onPickBgColor: () => void;
  onReset: () => void;
  onCommitAndClose: () => void;
}

type MobileTuneTab = 'colors' | 'bg' | 'tone';

export default function ImageTuneDrawer({
  locale,
  brightness,
  contrast,
  saturation,
  maxColors,
  bgRemovalMode,
  bgColorHex,
  bgTolerance,
  dither,
  denoise,
  pixelExact,
  sourceWidth,
  sourceHeight,
  isPickingBg,
  onBrightness,
  onContrast,
  onSaturation,
  onMaxColors,
  onBgRemovalMode,
  onBgColorHex,
  onBgTolerance,
  onDither,
  onDenoise,
  onTogglePixelExact,
  onPickBgColor,
  onReset,
  onCommitAndClose,
}: ImageTuneDrawerProps) {
  const isZh = locale === 'zh';
  const [mobileTab, setMobileTab] = useState<MobileTuneTab>('colors');
  const [mobileCollapsed, setMobileCollapsed] = useState(false);

  const canPixelExact =
    sourceWidth <= 104 && sourceHeight <= 104 && sourceWidth >= 6 && sourceHeight >= 6;

  return (
    <div className="rounded-xl border border-rose-200/80 bg-white p-2 shadow-sm sm:rounded-2xl sm:p-3">
      {/* ==================== MOBILE COMPACT HEADER + TABS (< sm) ==================== */}
      <div className="sm:hidden">
        <div className="flex items-center justify-between gap-1.5">
          <div className="inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-100/80 p-0.5 text-[11px] font-bold">
            {(
              [
                { id: 'colors', zh: '色彩', en: 'Colors' },
                { id: 'bg', zh: '去背', en: 'Cutout' },
                { id: 'tone', zh: '微调', en: 'Tone' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setMobileTab(t.id);
                  setMobileCollapsed(false);
                }}
                className={`rounded-md px-2 py-1 transition ${
                  !mobileCollapsed && mobileTab === t.id
                    ? 'bg-white text-zinc-900 shadow-2xs'
                    : 'text-zinc-600'
                }`}
              >
                {isZh ? t.zh : t.en}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onReset}
              aria-label={isZh ? '重置' : 'Reset'}
              title={isZh ? '重置' : 'Reset'}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 active:bg-zinc-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMobileCollapsed((c) => !c)}
              aria-label={mobileCollapsed ? (isZh ? '展开调参' : 'Expand') : isZh ? '收起看图' : 'Collapse'}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 active:bg-zinc-100"
            >
              {mobileCollapsed ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onCommitAndClose}
              className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-[11px] font-bold text-white active:bg-zinc-800"
            >
              <Check className="h-3 w-3" />
              {isZh ? '完成' : 'Done'}
            </button>
          </div>
        </div>

        {!mobileCollapsed && (
          <div className="mt-2 rounded-lg bg-zinc-50 px-2.5 py-2">
            {mobileTab === 'colors' && (
              <div className="space-y-2">
                <div>
                  <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-700">
                    <span>{isZh ? '最大色数' : 'Max Colors'}</span>
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onMaxColors(maxColors <= 2 ? 0 : maxColors - 1)}
                        disabled={maxColors === 0}
                        className="flex h-5 w-5 items-center justify-center rounded border border-zinc-200 bg-white font-mono text-xs text-zinc-700 disabled:opacity-35"
                      >
                        -
                      </button>
                      <span className="min-w-[28px] text-center font-mono font-bold">
                        {maxColors === 0 ? (isZh ? '不限' : 'All') : maxColors}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onMaxColors(maxColors === 0 ? 2 : Math.min(32, maxColors + 1))
                        }
                        disabled={maxColors >= 32}
                        className="flex h-5 w-5 items-center justify-center rounded border border-zinc-200 bg-white font-mono text-xs text-zinc-700 disabled:opacity-35"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={32}
                    step={1}
                    value={maxColors}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      onMaxColors(v === 1 ? 2 : v);
                    }}
                    className="mt-1 w-full accent-rose-500"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                  {canPixelExact && (
                    <button
                      type="button"
                      onClick={() => onTogglePixelExact(!pixelExact)}
                      className={`rounded-lg px-2 py-1 transition ${
                        pixelExact
                          ? 'bg-teal-600 text-white'
                          : 'border border-teal-200 bg-teal-50 text-teal-900'
                      }`}
                    >
                      {isZh
                        ? `1:1原像素 (${sourceWidth}×${sourceHeight})`
                        : `1:1 (${sourceWidth}×${sourceHeight})`}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={pixelExact}
                    onClick={() => onDenoise(!denoise)}
                    className={`rounded-lg px-2 py-1 transition disabled:opacity-40 ${
                      denoise && !pixelExact
                        ? 'bg-zinc-900 text-white'
                        : 'border border-zinc-200 bg-white text-zinc-600'
                    }`}
                  >
                    {isZh ? '去噪点' : 'Denoise'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDither(!dither)}
                    className={`rounded-lg px-2 py-1 transition ${
                      dither
                        ? 'bg-zinc-900 text-white'
                        : 'border border-zinc-200 bg-white text-zinc-600'
                    }`}
                  >
                    {isZh ? '抖动渐变' : 'Dither'}
                  </button>
                </div>
              </div>
            )}

            {mobileTab === 'bg' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-zinc-700">
                    {isZh ? '边缘去背' : 'Cutout'}
                  </span>
                  <div className="inline-flex gap-1">
                    {(
                      [
                        { id: 'off', en: 'Off', zh: '关闭' },
                        { id: 'white', en: 'White', zh: '抠纯白' },
                        { id: 'custom', en: 'Custom', zh: '自选色' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onBgRemovalMode(m.id)}
                        className={`rounded-md px-2 py-1 text-[11px] font-bold transition ${
                          bgRemovalMode === m.id
                            ? 'bg-zinc-900 text-white'
                            : 'bg-white text-zinc-600 ring-1 ring-zinc-200'
                        }`}
                      >
                        {isZh ? m.zh : m.en}
                      </button>
                    ))}
                  </div>
                </div>

                {bgRemovalMode === 'custom' && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={bgColorHex}
                      onChange={(e) => onBgColorHex(e.target.value)}
                      className="h-7 w-9 cursor-pointer rounded border border-zinc-200 bg-white"
                    />
                    <button
                      type="button"
                      onClick={onPickBgColor}
                      className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold transition ${
                        isPickingBg
                          ? 'bg-rose-500 text-white'
                          : 'bg-white text-zinc-700 ring-1 ring-zinc-200'
                      }`}
                    >
                      <Pipette className="h-3 w-3" />
                      {isPickingBg
                        ? isZh
                          ? '请点画布背景色...'
                          : 'Tap canvas bg...'
                        : isZh
                          ? '吸取背景色'
                          : 'Pick from canvas'}
                    </button>
                  </div>
                )}

                {bgRemovalMode !== 'off' && (
                  <div>
                    <div className="flex justify-between text-[10px] font-semibold text-zinc-500">
                      <span>{isZh ? '容差' : 'Tolerance'}</span>
                      <span className="font-mono">{bgTolerance}</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={80}
                      value={bgTolerance}
                      onChange={(e) => onBgTolerance(Number(e.target.value))}
                      className="w-full accent-zinc-900"
                    />
                  </div>
                )}
              </div>
            )}

            {mobileTab === 'tone' && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <div className="flex justify-between text-[10px] font-semibold text-zinc-600">
                    <span>{isZh ? '亮度' : 'Bright'}</span>
                    <span className="font-mono">{brightness > 0 ? `+${brightness}` : brightness}</span>
                  </div>
                  <input
                    type="range"
                    min={-40}
                    max={40}
                    value={brightness}
                    onChange={(e) => onBrightness(Number(e.target.value))}
                    className="w-full accent-zinc-900"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10px] font-semibold text-zinc-600">
                    <span>{isZh ? '对比' : 'Contr'}</span>
                    <span className="font-mono">{contrast > 0 ? `+${contrast}` : contrast}</span>
                  </div>
                  <input
                    type="range"
                    min={-40}
                    max={40}
                    value={contrast}
                    onChange={(e) => onContrast(Number(e.target.value))}
                    className="w-full accent-zinc-900"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10px] font-semibold text-zinc-600">
                    <span>{isZh ? '饱和' : 'Satur'}</span>
                    <span className="font-mono">{saturation > 0 ? `+${saturation}` : saturation}</span>
                  </div>
                  <input
                    type="range"
                    min={-40}
                    max={40}
                    value={saturation}
                    onChange={(e) => onSaturation(Number(e.target.value))}
                    className="w-full accent-zinc-900"
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ==================== DESKTOP / TABLET FULL LAYOUT (sm+) ==================== */}
      <div className="hidden sm:block">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-rose-600">
            <Sliders className="h-3.5 w-3.5" />
            {isZh ? '图片转豆调参（调完点右侧确认收起）' : 'Image Conversion Tune'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
            >
              <RotateCcw className="h-3 w-3" />
              {isZh ? '重置' : 'Reset'}
            </button>
            <button
              type="button"
              onClick={onCommitAndClose}
              className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-zinc-800"
            >
              <Check className="h-3 w-3" />
              {isZh ? '完成调参，开始修图' : 'Done · Start Editing'}
            </button>
          </div>
        </div>

        <div className="mt-2.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {/* Tone sliders */}
          <div className="space-y-1.5 rounded-xl bg-zinc-50 p-2.5">
            <div>
              <div className="flex justify-between text-[10px] font-semibold text-zinc-600">
                <span>{isZh ? '亮度' : 'Brightness'}</span>
                <span className="font-mono">{brightness > 0 ? `+${brightness}` : brightness}</span>
              </div>
              <input
                type="range"
                min={-40}
                max={40}
                value={brightness}
                onChange={(e) => onBrightness(Number(e.target.value))}
                className="w-full accent-zinc-900"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] font-semibold text-zinc-600">
                <span>{isZh ? '对比度' : 'Contrast'}</span>
                <span className="font-mono">{contrast > 0 ? `+${contrast}` : contrast}</span>
              </div>
              <input
                type="range"
                min={-40}
                max={40}
                value={contrast}
                onChange={(e) => onContrast(Number(e.target.value))}
                className="w-full accent-zinc-900"
              />
            </div>
            <div>
              <div className="flex justify-between text-[10px] font-semibold text-zinc-600">
                <span>{isZh ? '饱和度' : 'Saturation'}</span>
                <span className="font-mono">{saturation > 0 ? `+${saturation}` : saturation}</span>
              </div>
              <input
                type="range"
                min={-40}
                max={40}
                value={saturation}
                onChange={(e) => onSaturation(Number(e.target.value))}
                className="w-full accent-zinc-900"
              />
            </div>
          </div>

          {/* Max Colors + Denoise/Dither */}
          <div className="flex flex-col justify-between gap-2 rounded-xl bg-zinc-50 p-2.5">
            <div>
              <div className="flex items-center justify-between text-[11px] font-semibold text-zinc-700">
                <span>{isZh ? '最大色数限制' : 'Max Colors'}</span>
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onMaxColors(maxColors <= 2 ? 0 : maxColors - 1)}
                    disabled={maxColors === 0}
                    aria-label={isZh ? '减少最大色数' : 'Decrease max colors'}
                    className="flex h-4 w-4 items-center justify-center rounded border border-zinc-200 bg-white font-mono text-[11px] leading-none text-zinc-700 hover:bg-zinc-100 disabled:opacity-35"
                  >
                    -
                  </button>
                  <span className="min-w-[26px] text-center font-mono font-bold">
                    {maxColors === 0 ? (isZh ? '不限' : 'All') : maxColors}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onMaxColors(maxColors === 0 ? 2 : Math.min(32, maxColors + 1))
                    }
                    disabled={maxColors >= 32}
                    aria-label={isZh ? '增加最大色数' : 'Increase max colors'}
                    className="flex h-4 w-4 items-center justify-center rounded border border-zinc-200 bg-white font-mono text-[11px] leading-none text-zinc-700 hover:bg-zinc-100 disabled:opacity-35"
                  >
                    +
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={32}
                step={1}
                value={maxColors}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onMaxColors(v === 1 ? 2 : v);
                }}
                className="mt-1 w-full accent-rose-500"
              />
            </div>
            <div className="space-y-1.5 text-[11px] font-semibold text-zinc-700">
              {canPixelExact && (
                <label className="flex cursor-pointer items-center justify-between rounded-lg bg-teal-50 px-2 py-1 text-teal-900">
                  <span>
                    {isZh
                      ? `1:1 原像素无损 (${sourceWidth}×${sourceHeight})`
                      : `1:1 Sprite Mode (${sourceWidth}×${sourceHeight})`}
                  </span>
                  <input
                    type="checkbox"
                    checked={pixelExact}
                    onChange={(e) => onTogglePixelExact(e.target.checked)}
                    className="accent-teal-600"
                  />
                </label>
              )}
              <label className="flex cursor-pointer items-center justify-between">
                <span>{isZh ? '抖动渐变 (Dither)' : 'Floyd-Steinberg Dither'}</span>
                <input
                  type="checkbox"
                  checked={dither}
                  onChange={(e) => onDither(e.target.checked)}
                  className="accent-zinc-900"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between">
                <span>{isZh ? '智能去除单颗噪点' : 'Denoise Stray Beads'}</span>
                <input
                  type="checkbox"
                  checked={denoise}
                  disabled={pixelExact}
                  onChange={(e) => onDenoise(e.target.checked)}
                  className="accent-zinc-900 disabled:opacity-40"
                />
              </label>
            </div>
          </div>

          {/* Background Cutout */}
          <div className="space-y-1.5 rounded-xl bg-zinc-50 p-2.5 sm:col-span-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-zinc-700">
                {isZh ? '边缘背景抠除' : 'Background Cutout'}
              </span>
              <div className="inline-flex gap-1">
                {(
                  [
                    { id: 'off', en: 'Off', zh: '关闭' },
                    { id: 'white', en: 'White', zh: '抠纯白' },
                    { id: 'custom', en: 'Custom', zh: '自选色' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onBgRemovalMode(m.id)}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition ${
                      bgRemovalMode === m.id
                        ? 'bg-zinc-900 text-white'
                        : 'bg-white text-zinc-600 ring-1 ring-zinc-200'
                    }`}
                  >
                    {isZh ? m.zh : m.en}
                  </button>
                ))}
              </div>
            </div>

            {bgRemovalMode === 'custom' && (
              <div className="flex items-center gap-1.5 pt-1">
                <input
                  type="color"
                  value={bgColorHex}
                  onChange={(e) => onBgColorHex(e.target.value)}
                  className="h-7 w-9 cursor-pointer rounded border border-zinc-200 bg-white"
                />
                <button
                  type="button"
                  onClick={onPickBgColor}
                  className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold transition ${
                    isPickingBg
                      ? 'bg-rose-500 text-white'
                      : 'bg-white text-zinc-700 ring-1 ring-zinc-200 hover:bg-zinc-100'
                  }`}
                >
                  <Pipette className="h-3 w-3" />
                  {isPickingBg
                    ? isZh
                      ? '点画布背景色...'
                      : 'Click canvas bg...'
                    : isZh
                      ? '吸取背景色'
                      : 'Pick from canvas'}
                </button>
              </div>
            )}

            {bgRemovalMode !== 'off' && (
              <div className="pt-1">
                <div className="flex justify-between text-[10px] font-semibold text-zinc-500">
                  <span>{isZh ? '背景色容差' : 'Cutout Tolerance'}</span>
                  <span className="font-mono">{bgTolerance}</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={80}
                  value={bgTolerance}
                  onChange={(e) => onBgTolerance(Number(e.target.value))}
                  className="w-full accent-zinc-900"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
