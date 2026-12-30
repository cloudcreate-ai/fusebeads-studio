import { useState } from 'react';
import { Palette, X } from 'lucide-react';
import { useAnimatedPresence } from './useAnimatedPresence';
import { useSwipeDownToDismiss } from './useSwipeDownToDismiss';
import {
  PALETTE_LIST,
  type BeadColor,
  type BrandId,
  type SetFilter,
} from '../core/palettes';
import { getContrastText } from '../core/color';
import type { Locale } from '../core/types';

export const BOARD_PRESETS = [
  { label: '14×14', w: 14, h: 14, noteEn: 'Keychain', noteZh: '小挂件' },
  { label: '29×29', w: 29, h: 29, noteEn: '1×1 Midi', noteZh: '29标准板' },
  { label: '52×52', w: 52, h: 52, noteEn: '1×1 Mini', noteZh: '52迷你大板' },
  { label: '58×58', w: 58, h: 58, noteEn: '2×2 Midi', noteZh: '2×2拼大板' },
] as const;

export const CRAFT_PRESETS = [
  { label: '20×8', w: 20, h: 8, noteEn: '5.2cm Clip', noteZh: '发夹 5.2cm', beadMm: 2.6 as const },
  { label: '29×9', w: 29, h: 9, noteEn: 'Couplet', noteZh: '迷你对联', beadMm: 2.6 as const },
  { label: '20×20', w: 20, h: 20, noteEn: 'Coaster', noteZh: '杯垫 10cm', beadMm: 5 as const },
] as const;

export interface StudioSettingsPopoverProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  title: string;
  onTitleChange: (next: string) => void;
  brand: BrandId;
  onBrandChange: (next: BrandId) => void;
  mixBrands: BrandId[];
  onToggleMixBrand: (extra: BrandId) => void;
  setFilter: SetFilter;
  onSetFilterChange: (next: SetFilter) => void;
  fullBrandColors: BeadColor[];
  ownedCodes: Set<string>;
  onToggleStashCode: (code: string) => void;
  onPersistStash: (codes: Set<string>) => void;
  width: number;
  height: number;
  lockAspect: boolean;
  hasSourceImage: boolean;
  imageAspect: number;
  onResize: (w: number, h: number) => void;
  onSetBoardSplit: (split: 29 | 52) => void;
  onSetPdfSize: (mm: 2.6 | 5) => void;
  onBlankCanvas: () => void;
  sizeSummary: {
    miniW: number;
    miniH: number;
    boards52: number;
    midiW: number;
    midiH: number;
    boards29: number;
  };
}

export default function StudioSettingsPopover({
  open,
  onClose,
  locale,
  title,
  onTitleChange,
  brand,
  onBrandChange,
  mixBrands,
  onToggleMixBrand,
  setFilter,
  onSetFilterChange,
  fullBrandColors,
  ownedCodes,
  onToggleStashCode,
  onPersistStash,
  width,
  height,
  lockAspect,
  hasSourceImage,
  imageAspect,
  onResize,
  onSetBoardSplit,
  onSetPdfSize,
  onBlankCanvas,
  sizeSummary,
}: StudioSettingsPopoverProps) {
  const isZh = locale === 'zh';
  const [showStashManager, setShowStashManager] = useState(false);
  const [stashPasteText, setStashPasteText] = useState('');
  const presence = useAnimatedPresence(open, 250);
  const swipe = useSwipeDownToDismiss({ open, onClose, maxViewportWidth: 640 });

  if (!presence.mounted) return null;

  const applyPastedStash = () => {
    const tokens = stashPasteText
      .toUpperCase()
      .split(/[\s,，;；/]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;
    const validMap = new Set(fullBrandColors.map((c) => c.code.toUpperCase()));
    const matched = new Set(ownedCodes);
    for (const tk of tokens) {
      if (validMap.has(tk)) {
        const orig = fullBrandColors.find((c) => c.code.toUpperCase() === tk);
        if (orig) matched.add(orig.code);
      }
    }
    onPersistStash(matched);
    onSetFilterChange('stash');
    setStashPasteText('');
  };

  return (
    <div
      data-state={presence.state}
      style={swipe.backdropStyle}
      className="studio-backdrop fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isZh ? '品牌与画布设置' : 'Brand & Canvas Settings'}
    >
      <div
        data-state={presence.state}
        style={swipe.sheetStyle}
        className="studio-sheet-bottom flex max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-zinc-200 bg-white pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:pb-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          {...swipe.handleProps}
          className="touch-none select-none cursor-grab border-b border-zinc-100 px-4 pt-2.5 pb-2.5 active:cursor-grabbing sm:cursor-auto sm:px-5 sm:pt-5 sm:pb-3"
        >
          <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-zinc-300 sm:hidden" />
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-extrabold text-zinc-900">
                {isZh ? '画布尺寸、拼豆品牌与豆库' : 'Canvas Size, Brand & Bead Stash'}
              </h3>
              <p className="text-[11px] text-zinc-500">
                {isZh ? '修改品牌自动按 CIEDE2000 精准换算色号' : 'Switching brands remaps all beads via CIEDE2000'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={isZh ? '关闭' : 'Close'}
              className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 active:scale-95"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="studio-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pt-3 sm:px-5 sm:pt-3.5">
          {/* Pattern Name */}
          <div>
            <label className="text-[11px] font-bold text-zinc-500 uppercase">
              {isZh ? '图纸名称' : 'Pattern Title'}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              className="mt-1 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-900 outline-none focus:border-zinc-900 focus:bg-white"
            />
          </div>

          {/* Brand & Owned Stash */}
          <div className="space-y-2 border-t border-zinc-100 pt-3">
            <div className="text-[11px] font-bold text-zinc-500 uppercase">
              {isZh ? '拼豆品牌与色库范围' : 'Brand & Owned Stash'}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {PALETTE_LIST.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onBrandChange(p.id)}
                  className={`rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                    brand === p.id
                      ? 'bg-zinc-900 text-white shadow-2xs'
                      : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                  }`}
                >
                  {p.id === 'mard'
                    ? 'MARD 2.6mm'
                    : p.id === 'artkal'
                      ? 'Artkal S/C'
                      : p.id === 'hama'
                        ? 'Hama Midi'
                        : 'Perler 5mm'}
                </button>
              ))}
            </div>

            {/* Multi-Brand Mixing (e.g. Perler + Artkal) */}
            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-2">
              <div className="flex items-center justify-between text-[10.5px]">
                <span className="font-bold text-zinc-700">
                  {isZh ? '多品牌混拼（可选补充色卡）' : 'Mix Extra Brands (Optional)'}
                </span>
                {mixBrands.length > 0 && (
                  <span className="font-mono font-bold text-rose-600">
                    +{mixBrands.length}
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {PALETTE_LIST.filter((p) => p.id !== brand).map((p) => {
                  const active = mixBrands.includes(p.id);
                  const shortName =
                    p.id === 'mard'
                      ? 'MARD'
                      : p.id === 'artkal'
                        ? 'Artkal'
                        : p.id === 'hama'
                          ? 'Hama'
                          : 'Perler';
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onToggleMixBrand(p.id)}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                        active
                          ? 'border-rose-500 bg-rose-50 text-rose-700'
                          : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {shortName}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 pt-0.5">
              {(
                [
                  { id: 'full', en: 'All Colors', zh: '全色卡' },
                  { id: 'starter-24', en: '24 Kit', zh: '24新手' },
                  { id: 'stash', en: `Stash (${ownedCodes.size})`, zh: `我的豆库(${ownedCodes.size})` },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onSetFilterChange(s.id);
                    if (s.id === 'stash') setShowStashManager(true);
                  }}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                    setFilter === s.id
                      ? 'border-rose-500 bg-rose-50 text-rose-700'
                      : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                  }`}
                >
                  {isZh ? s.zh : s.en}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowStashManager((v) => !v)}
              className="flex w-full items-center justify-between rounded-xl bg-zinc-50 px-3 py-2 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100"
            >
              <span className="inline-flex items-center gap-1.5">
                <Palette className="h-3.5 w-3.5 text-rose-500" />
                {isZh ? '管理我的豆库 (My Colors)' : 'Manage My Colors Stash'}
              </span>
              <span>{showStashManager ? '▲' : '▼'}</span>
            </button>

            {showStashManager && (
              <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-2.5">
                <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-500">
                  <span>
                    {isZh
                      ? `已选 ${ownedCodes.size}/${fullBrandColors.length} 色（点击切换）`
                      : `${ownedCodes.size}/${fullBrandColors.length} owned (click to toggle)`}
                  </span>
                  <button
                    type="button"
                    onClick={() => onPersistStash(new Set(fullBrandColors.map((c) => c.code)))}
                    className="text-rose-600 hover:underline"
                  >
                    {isZh ? '全选' : 'Select All'}
                  </button>
                </div>
                <div className="studio-scroll grid max-h-32 grid-cols-6 gap-1 overflow-y-auto">
                  {fullBrandColors.map((c) => {
                    const owned = ownedCodes.has(c.code);
                    return (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => onToggleStashCode(c.code)}
                        title={`${c.code} ${c.name[locale]}`}
                        className={`flex h-6 items-center justify-center rounded font-mono text-[8.5px] font-bold transition ${
                          owned
                            ? 'ring-2 ring-zinc-900'
                            : 'opacity-25 grayscale hover:opacity-70'
                        }`}
                        style={{
                          backgroundColor: c.hex,
                          color: getContrastText(c.hex),
                        }}
                      >
                        {c.code}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={stashPasteText}
                    onChange={(e) => setStashPasteText(e.target.value)}
                    placeholder={isZh ? '粘贴色号如 H1, H7, F5...' : 'Paste codes: P01, P05...'}
                    className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-2 py-1 font-mono text-[10px] outline-none"
                  />
                  <button
                    type="button"
                    onClick={applyPastedStash}
                    className="rounded-lg bg-zinc-900 px-2.5 py-1 text-[10px] font-bold text-white"
                  >
                    {isZh ? '导入' : 'Apply'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Grid & Pegboard Presets */}
          <div className="space-y-2 border-t border-zinc-100 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-zinc-500 uppercase">
                {isZh ? '尺寸与豆板预设' : 'Grid & Pegboard Presets'}
              </span>
              <button
                type="button"
                onClick={() => {
                  onBlankCanvas();
                  onClose();
                }}
                className="text-[11px] font-semibold text-rose-600 hover:underline"
              >
                {isZh ? '新建空白画布' : 'New Blank'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {BOARD_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    if (preset.w === 52) onSetBoardSplit(52);
                    else if (preset.w === 29 || preset.w === 58) onSetBoardSplit(29);
                    if (hasSourceImage && lockAspect) {
                      const nextW = preset.w;
                      const nextH = Math.max(8, Math.round(nextW / imageAspect));
                      onResize(nextW, nextH);
                    } else {
                      onResize(preset.w, preset.h);
                    }
                  }}
                  className="rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-left transition hover:border-zinc-400 hover:bg-white"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-extrabold text-zinc-900">
                      {preset.label}
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      {isZh ? preset.noteZh : preset.noteEn}
                    </span>
                  </div>
                </button>
              ))}
            </div>

            <div className="pt-0.5">
              <div className="mb-1 text-[10px] font-bold text-rose-600 uppercase">
                {isZh ? '实用手作配件预设' : 'Practical Craft Sizes'}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {CRAFT_PRESETS.map((cp) => (
                  <button
                    key={cp.label}
                    type="button"
                    onClick={() => {
                      onSetPdfSize(cp.beadMm);
                      onResize(cp.w, cp.h);
                    }}
                    className="rounded-xl border border-rose-200/70 bg-rose-50/50 px-2 py-1.5 text-center transition hover:border-rose-400 hover:bg-rose-50"
                  >
                    <div className="font-mono text-[11px] font-extrabold text-zinc-900">
                      {cp.label}
                    </div>
                    <div className="truncate text-[9.5px] text-rose-700">
                      {isZh ? cp.noteZh : cp.noteEn}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <div>
                <label className="text-[10px] font-semibold text-zinc-500">
                  {isZh ? '宽 (列)' : 'Width'}
                </label>
                <input
                  type="number"
                  min={6}
                  max={104}
                  value={width}
                  onChange={(e) => {
                    const nextW = Number(e.target.value) || 14;
                    const nextH =
                      hasSourceImage && lockAspect
                        ? Math.max(6, Math.round(nextW / imageAspect))
                        : height;
                    onResize(nextW, nextH);
                  }}
                  className="mt-0.5 w-full rounded-xl border border-zinc-200 px-2.5 py-1.5 font-mono text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[10px] font-semibold text-zinc-500">
                  {isZh ? '高 (行)' : 'Height'}
                </label>
                <input
                  type="number"
                  min={6}
                  max={104}
                  value={height}
                  onChange={(e) => {
                    const nextH = Number(e.target.value) || 14;
                    const nextW =
                      hasSourceImage && lockAspect
                        ? Math.max(6, Math.round(nextH * imageAspect))
                        : width;
                    onResize(nextW, nextH);
                  }}
                  className="mt-0.5 w-full rounded-xl border border-zinc-200 px-2.5 py-1.5 font-mono text-xs font-bold"
                />
              </div>
            </div>

            <div className="rounded-xl bg-zinc-50 p-2.5 text-[11px] text-zinc-600">
              <div className="flex justify-between">
                <span>{isZh ? '2.6mm 迷你豆成品：' : '2.6mm Mini size:'}</span>
                <strong className="font-mono text-zinc-900">
                  {sizeSummary.miniW}×{sizeSummary.miniH}cm · {sizeSummary.boards52}
                  {isZh ? '块52板' : '×52bd'}
                </strong>
              </div>
              <div className="mt-0.5 flex justify-between">
                <span>{isZh ? '5.0mm 标准豆成品：' : '5.0mm Midi size:'}</span>
                <strong className="font-mono text-zinc-900">
                  {sizeSummary.midiW}×{sizeSummary.midiH}cm · {sizeSummary.boards29}
                  {isZh ? '块29板' : '×29bd'}
                </strong>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-zinc-900 py-2.5 text-xs font-bold text-white transition hover:bg-zinc-800"
          >
            {isZh ? '完成设置' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
}
