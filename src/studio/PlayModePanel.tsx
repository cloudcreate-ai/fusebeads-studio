import { useState } from 'react';
import {
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Hash,
  Lock,
  Moon,
  RotateCcw,
  Ruler,
  Sun,
} from 'lucide-react';
import type { BoardGridLayout, PlayStats } from '../core/play-mode';
import type { Locale } from '../core/types';

export interface PlayModePanelProps {
  locale: Locale;
  playStats: PlayStats;
  boardGrid: BoardGridLayout;
  activeBoardIndex: number | null; // null = All boards
  boardSplit: 29 | 52;
  onSelectBoard: (idx: number | null) => void;
  onToggleBoardSplit: () => void;
  spotlightCode: string | null;
  onToggleSpotlight: (code: string | null) => void;
  onToggleColorDone: (code: string, markDone: boolean) => void;
  onResetProgress: () => void;
  wakeLockSupported: boolean;
  wakeLockActive: boolean;
  onToggleWakeLock: () => void;
  realScaleMode: boolean;
  pdfSize: 2.6 | 5;
  screenScaleFactor: number;
  onToggleRealScale: () => void;
  onChangePdfSize: (mm: 2.6 | 5) => void;
  onChangeScreenScaleFactor: (factor: number) => void;
  showRunBadges: boolean;
  onToggleRunBadges: () => void;
  playLocked: boolean;
  onTogglePlayLock: () => void;
  lightboxDark: boolean;
  onToggleLightboxDark: () => void;
}

export default function PlayModePanel({
  locale,
  playStats,
  boardGrid,
  activeBoardIndex,
  boardSplit,
  onSelectBoard,
  onToggleBoardSplit,
  spotlightCode,
  onToggleSpotlight,
  onToggleColorDone,
  onResetProgress,
  wakeLockSupported,
  wakeLockActive,
  onToggleWakeLock,
  realScaleMode,
  pdfSize,
  screenScaleFactor,
  onToggleRealScale,
  onChangePdfSize,
  onChangeScreenScaleFactor,
  showRunBadges,
  onToggleRunBadges,
  playLocked,
  onTogglePlayLock,
  lightboxDark,
  onToggleLightboxDark,
}: PlayModePanelProps) {
  const isZh = locale === 'zh';
  const [showCalibrator, setShowCalibrator] = useState(false);

  const ruler50mmPx = Math.round(((50 * 96) / 25.4) * screenScaleFactor);

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Progress Card */}
      <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-extrabold tracking-wide text-emerald-900 uppercase">
            {isZh ? '拼豆进度' : 'Beading Progress'}
          </span>
          <span className="font-mono text-sm font-extrabold text-emerald-700">
            {playStats.percent}%
          </span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-emerald-200/70">
          <div
            className="h-full rounded-full bg-emerald-600 transition-all duration-200"
            style={{ width: `${playStats.percent}%` }}
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-emerald-900/80">
          <span className="font-mono font-semibold">
            {playStats.done} / {playStats.total} {isZh ? '颗' : 'beads'}
          </span>
          {playStats.done > 0 && (
            <button
              type="button"
              onClick={onResetProgress}
              className="inline-flex items-center gap-0.5 font-semibold text-emerald-800 hover:text-rose-600"
            >
              <RotateCcw className="h-3 w-3" />
              {isZh ? '清零' : 'Reset'}
            </button>
          )}
        </div>
      </div>

      {/* Board-by-Board Selector */}
      <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[10.5px] font-extrabold text-zinc-600 uppercase">
            {isZh ? '分板视角' : 'Board View'}
          </span>
          <button
            type="button"
            onClick={onToggleBoardSplit}
            className="rounded-md border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-700 hover:bg-zinc-100"
          >
            {boardSplit}×{boardSplit}
          </button>
        </div>

        {boardGrid.totalBoards <= 1 ? (
          <p className="mt-1 text-[11px] text-zinc-500">
            {isZh
              ? `当前图纸 1 块 ${boardSplit}×${boardSplit} 豆板即可放完`
              : `Fits on a single ${boardSplit}×${boardSplit} pegboard`}
          </p>
        ) : (
          <div className="mt-2 space-y-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSelectBoard(null)}
                className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                  activeBoardIndex === null
                    ? 'bg-zinc-900 text-white'
                    : 'bg-white text-zinc-600 ring-1 ring-zinc-200 hover:bg-zinc-100'
                }`}
              >
                {isZh ? '全图' : 'All'}
              </button>
              <button
                type="button"
                disabled={activeBoardIndex === null || activeBoardIndex <= 0}
                onClick={() =>
                  onSelectBoard(
                    activeBoardIndex === null ? 0 : Math.max(0, activeBoardIndex - 1)
                  )
                }
                aria-label={isZh ? '上一块板' : 'Previous board'}
                className="rounded-lg border border-zinc-200 bg-white p-1 text-zinc-700 hover:bg-zinc-100 disabled:opacity-35"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="flex-1 text-center font-mono text-[11px] font-bold text-zinc-800">
                {activeBoardIndex === null
                  ? isZh
                    ? `共 ${boardGrid.totalBoards} 块板`
                    : `${boardGrid.totalBoards} boards`
                  : isZh
                    ? `第 ${activeBoardIndex + 1}/${boardGrid.totalBoards} 板`
                    : `Board ${activeBoardIndex + 1}/${boardGrid.totalBoards}`}
              </span>
              <button
                type="button"
                disabled={
                  activeBoardIndex !== null && activeBoardIndex >= boardGrid.totalBoards - 1
                }
                onClick={() =>
                  onSelectBoard(
                    activeBoardIndex === null
                      ? 0
                      : Math.min(boardGrid.totalBoards - 1, activeBoardIndex + 1)
                  )
                }
                aria-label={isZh ? '下一块板' : 'Next board'}
                className="rounded-lg border border-zinc-200 bg-white p-1 text-zinc-700 hover:bg-zinc-100 disabled:opacity-35"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div
              className="grid gap-1"
              style={{
                gridTemplateColumns: `repeat(${Math.min(4, boardGrid.cols)}, minmax(0, 1fr))`,
              }}
            >
              {boardGrid.boards.map((b) => {
                const selected = activeBoardIndex === b.index;
                return (
                  <button
                    key={b.index}
                    type="button"
                    onClick={() => onSelectBoard(selected ? null : b.index)}
                    className={`rounded-md px-1.5 py-1 font-mono text-[10px] font-bold transition ${
                      selected
                        ? 'bg-rose-600 text-white shadow-2xs'
                        : 'bg-white text-zinc-700 ring-1 ring-zinc-200 hover:bg-zinc-100'
                    }`}
                  >
                    #{b.index + 1} ({b.beadCount})
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Awake + Run-Length + Lock + 1:1 Transparent Pegboard Light-Table Controls */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={onToggleRunBadges}
          title={
            isZh
              ? '单色高亮时，连续 ≥4 颗自动标注颗数'
              : 'Show bead count badges on contiguous runs of 4+ when spotlighting a color'
          }
          className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition ${
            showRunBadges
              ? 'border-zinc-900 bg-zinc-900 text-white'
              : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
          }`}
        >
          <Hash className="h-3.5 w-3.5" />
          {isZh ? '连号数格' : 'Run Count'}
        </button>

        <button
          type="button"
          onClick={onTogglePlayLock}
          title={
            isZh
              ? '锁定画布手势，防止压透明豆板或手掌误触'
              : 'Lock canvas gestures so resting a clear pegboard never shifts the grid'
          }
          className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition ${
            playLocked
              ? 'border-amber-500 bg-amber-500 text-white'
              : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
          }`}
        >
          <Lock className="h-3.5 w-3.5" />
          {playLocked ? (isZh ? '已防误触锁' : 'Locked') : isZh ? '防误触锁屏' : 'Lock Screen'}
        </button>

        {wakeLockSupported && (
          <button
            type="button"
            onClick={onToggleWakeLock}
            className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition ${
              wakeLockActive
                ? 'border-amber-400 bg-amber-50 text-amber-900'
                : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            <Sun className="h-3.5 w-3.5" />
            {wakeLockActive
              ? isZh
                ? '屏幕常亮中'
                : 'Awake ON'
              : isZh
                ? '屏幕常亮'
                : 'Keep Awake'}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            if (!realScaleMode) onToggleRealScale();
            setShowCalibrator((v) => !v);
          }}
          className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition ${
            realScaleMode
              ? 'border-teal-600 bg-teal-600 text-white'
              : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
          }`}
        >
          <Ruler className="h-3.5 w-3.5" />
          {isZh ? '1:1 透光校准' : '1:1 Lightbox'}
        </button>

        <button
          type="button"
          onClick={onToggleLightboxDark}
          title={
            isZh
              ? '暗黑背景高对比透光，垫透明豆板看色更清晰'
              : 'High-contrast dark lightbox backdrop for tracing through clear pegboards'
          }
          className={`col-span-2 inline-flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-bold transition ${
            lightboxDark
              ? 'border-indigo-600 bg-indigo-950 text-indigo-100'
              : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
          }`}
        >
          <Moon className="h-3.5 w-3.5" />
          {lightboxDark
            ? isZh
              ? '暗底透光模式已开启'
              : 'Dark Lightbox ON'
            : isZh
              ? '暗底高对比透光（垫板推荐）'
              : 'Dark Lightbox Mode (Pegboard)'}
        </button>
      </div>

      {showCalibrator && (
        <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/70 p-2.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-bold text-teal-950">
              {isZh ? '透明豆板 1:1 屏幕校准' : '1:1 Pegboard Calibration'}
            </span>
            <div className="inline-flex rounded-lg border border-teal-200 bg-white p-0.5 text-[10px] font-bold">
              {([2.6, 5] as const).map((mm) => (
                <button
                  key={mm}
                  type="button"
                  onClick={() => onChangePdfSize(mm)}
                  className={`rounded px-1.5 py-0.5 ${
                    pdfSize === mm ? 'bg-teal-600 text-white' : 'text-teal-900'
                  }`}
                >
                  {mm}mm
                </button>
              ))}
            </div>
          </div>
          <p className="text-[10px] leading-snug text-teal-900/80">
            {isZh
              ? '拿尺子比对下方横条调到正好 50mm（5cm），即可把透明豆板直接放平板上照着摆豆：'
              : 'Hold a ruler against the bar below until it measures 50mm (5cm), then lay a clear pegboard right over your screen:'}
          </p>
          <div className="overflow-x-auto py-1">
            <div
              className="flex h-5 items-center justify-between border-x-2 border-b-2 border-teal-800 bg-white/80 px-1 font-mono text-[9.5px] font-extrabold text-teal-900"
              style={{ width: `${ruler50mmPx}px` }}
            >
              <span>0</span>
              <span>50mm (5cm)</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0.7}
              max={1.5}
              step={0.01}
              value={screenScaleFactor}
              onChange={(e) => onChangeScreenScaleFactor(Number(e.target.value))}
              className="flex-1 accent-teal-600"
            />
            <span className="w-10 text-right font-mono text-[10px] font-bold text-teal-900">
              {Math.round(screenScaleFactor * 100)}%
            </span>
          </div>
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => onChangeScreenScaleFactor(1)}
              className="text-[10px] font-semibold text-teal-800 hover:underline"
            >
              {isZh ? '恢复默认 100%' : 'Reset 100%'}
            </button>
            <button
              type="button"
              onClick={() => {
                onToggleRealScale();
                setShowCalibrator(false);
              }}
              className="text-[10px] font-bold text-rose-600 hover:underline"
            >
              {realScaleMode ? (isZh ? '退出 1:1' : 'Exit 1:1') : isZh ? '收起' : 'Close'}
            </button>
          </div>
        </div>
      )}

      {/* Single-Color Focus & Check-off List */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[11px] font-extrabold text-zinc-700">
            {isZh ? '点色号高亮 · 点 ✓ 整色完成' : 'Tap to spotlight · ✓ full color'}
          </span>
          {spotlightCode && (
            <button
              type="button"
              onClick={() => onToggleSpotlight(null)}
              className="text-[11px] font-bold text-rose-600 hover:underline"
            >
              {isZh ? '看全部' : 'Show all'}
            </button>
          )}
        </div>

        <div className="studio-scroll flex-1 space-y-1 overflow-y-auto pr-0.5">
          {playStats.byColor.map((item) => {
            const isSpot = spotlightCode === item.color.code;
            const isComplete = item.done >= item.total && item.total > 0;
            return (
              <div
                key={item.color.code}
                className={`flex items-center gap-1.5 rounded-xl border px-2 py-1.5 transition ${
                  isSpot
                    ? 'border-zinc-900 bg-zinc-900/5 ring-1 ring-zinc-900'
                    : isComplete
                      ? 'border-emerald-200/70 bg-emerald-50/40 opacity-75'
                      : 'border-zinc-100 bg-white hover:border-zinc-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    onToggleSpotlight(isSpot ? null : item.color.code)
                  }
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <span
                    className="h-5 w-5 shrink-0 rounded-md border border-black/15"
                    style={{ backgroundColor: item.color.hex }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span
                        className={`font-mono text-xs font-extrabold ${
                          isComplete ? 'text-zinc-400 line-through' : 'text-zinc-900'
                        }`}
                      >
                        {item.color.code}
                      </span>
                      <span className="truncate text-[11px] text-zinc-500">
                        {item.color.name[locale]}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[10.5px] font-bold ${
                      isComplete
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-zinc-100 text-zinc-800'
                    }`}
                  >
                    {item.done}/{item.total}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleColorDone(item.color.code, !isComplete)}
                  title={
                    isComplete
                      ? isZh
                        ? `取消勾选全部 ${item.color.code}`
                        : `Uncheck all ${item.color.code}`
                      : isZh
                        ? `一键标记全部 ${item.color.code} 已摆完`
                        : `Mark all ${item.color.code} complete`
                  }
                  className={`rounded-lg p-1.5 transition ${
                    isComplete
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-zinc-100 text-zinc-500 hover:bg-emerald-100 hover:text-emerald-700'
                  }`}
                >
                  {isComplete ? (
                    <CheckCheck className="h-3.5 w-3.5" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
