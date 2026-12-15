import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  FileCode2,
  FileDown,
  Flame,
  Grid3X3,
  Layers,
  Pencil,
  RotateCcw,
  Ruler,
  Sparkles,
} from 'lucide-react';
import { PALETTE_LIST, type BrandId } from '../core/palettes';
import { drawBeadCell, getNeighbors, getRenderModeTip } from '../core/canvas-draw';
import { resolvePatternForBrand, type BeadRenderMode, type FuseBeadPattern } from '../core/pattern';
import { exportPatternPng } from '../core/export-png';
import { exportPatternSvg } from '../core/export-svg';
import { exportTrueScalePdf } from '../core/export-pdf';
import type { Locale } from '../core/types';
import type { StudioTrackEventFn } from './BeadStudio';
import ExportToast from './ExportToast';

export interface PatternTrackerProps {
  pattern: FuseBeadPattern;
  locale: Locale;
  /** Optional base URL for the Studio editor (e.g. '/maker' or '/zh/maker') */
  makerPath?: string;
  /** Optional callback to open this pattern directly in an embedded Studio */
  onFork?: (pattern: FuseBeadPattern, brand: BrandId) => void;
  /** Optional analytics callback */
  onTrackEvent?: StudioTrackEventFn;
}

export default function PatternTracker({
  pattern,
  locale,
  makerPath,
  onFork,
  onTrackEvent,
}: PatternTrackerProps) {
  const [brand, setBrand] = useState<BrandId>('perler');
  const [renderMode, setRenderMode] = useState<BeadRenderMode>('grid');
  const [showCodes, setShowCodes] = useState(true);
  const [spotlightCode, setSpotlightCode] = useState<string | null>(null);
  const [activeRow, setActiveRow] = useState<number | null>(null);
  const [completedCodes, setCompletedCodes] = useState<Set<string>>(new Set());
  const [pdfSize, setPdfSize] = useState<2.6 | 5>(5);
  const [realScaleMode, setRealScaleMode] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    y: number;
    code: string;
    name: string;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => setContainerWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const resolved = useMemo(() => resolvePatternForBrand(pattern, brand), [pattern, brand]);
  const storageKey = `fusebeads:tracker:${pattern.slug}:${brand}`;

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setCompletedCodes(new Set(parsed));
      } else {
        setCompletedCodes(new Set());
      }
    } catch {
      setCompletedCodes(new Set());
    }
    setSpotlightCode(null);
  }, [storageKey]);

  const toggleCompleted = (code: string) => {
    setCompletedCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      try {
        localStorage.setItem(storageKey, JSON.stringify(Array.from(next)));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const resetProgress = () => {
    setCompletedCodes(new Set());
    setSpotlightCode(null);
    setActiveRow(null);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Ignore
    }
  };

  const completedBeads = useMemo(() => {
    let sum = 0;
    for (const item of resolved.bom) {
      if (completedCodes.has(item.color.code)) sum += item.count;
    }
    return sum;
  }, [resolved.bom, completedCodes]);

  const progressPct =
    resolved.totalBeads > 0 ? Math.round((completedBeads / resolved.totalBeads) * 100) : 0;

  const baseCellSize = useMemo(() => {
    const maxDim = Math.max(pattern.width, pattern.height);
    if (maxDim <= 16) return 32;
    if (maxDim <= 22) return 28;
    return 24;
  }, [pattern.width, pattern.height]);

  const ruler = realScaleMode ? 0 : 26;

  const responsiveCellSize = useMemo(() => {
    if (containerWidth <= 0) return baseCellSize;
    const avail = Math.max(160, containerWidth - 28 - ruler);
    return Math.min(baseCellSize, Math.max(10, Math.floor(avail / Math.max(1, pattern.width))));
  }, [baseCellSize, containerWidth, ruler, pattern.width]);

  const cellSize = realScaleMode ? (pdfSize * 96) / 25.4 : responsiveCellSize;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const logicalW = ruler + pattern.width * cellSize + 8;
    const logicalH = ruler + pattern.height * cellSize + 8;

    canvas.width = logicalW * dpr;
    canvas.height = logicalH * dpr;
    canvas.style.width = `${logicalW}px`;
    canvas.style.height = `${logicalH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#FAFAF9';
    ctx.fillRect(0, 0, logicalW, logicalH);

    // Coordinate rulers (hidden in 1:1 physical screen preview)
    if (ruler > 0) {
      ctx.fillStyle = '#71717A';
      ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let x = 0; x < pattern.width; x++) {
        if (x === 0 || (x + 1) % 5 === 0 || x === pattern.width - 1) {
          ctx.fillText(String(x + 1), ruler + x * cellSize + cellSize / 2, ruler / 2);
        }
      }
      for (let y = 0; y < pattern.height; y++) {
        if (y === 0 || (y + 1) % 5 === 0 || y === pattern.height - 1 || activeRow === y) {
          ctx.fillStyle = activeRow === y ? '#E11D48' : '#71717A';
          ctx.fillText(String(y + 1), ruler / 2, ruler + y * cellSize + cellSize / 2);
        }
      }
    }

    // Background plate
    ctx.fillStyle = renderMode === 'grid' ? '#FFFFFF' : '#F4F4F5';
    ctx.fillRect(ruler, ruler, pattern.width * cellSize, pattern.height * cellSize);

    // Beads
    for (let y = 0; y < pattern.height; y++) {
      for (let x = 0; x < pattern.width; x++) {
        const bead = resolved.cells[y * pattern.width + x];
        const px = ruler + x * cellSize;
        const py = ruler + y * cellSize;

        if (!bead) {
          if (renderMode === 'grid') {
            ctx.strokeStyle = '#E4E4E7';
            ctx.lineWidth = 0.75;
            ctx.strokeRect(px, py, cellSize, cellSize);
          }
          continue;
        }

        const isDimmedByColor = spotlightCode !== null && bead.code !== spotlightCode;
        const isDimmedByRow = activeRow !== null && y !== activeRow;
        const isDone = completedCodes.has(bead.code) && spotlightCode !== bead.code;
        const alpha = isDimmedByColor || isDimmedByRow ? 0.14 : isDone ? 0.35 : 1;

        ctx.save();
        ctx.globalAlpha = alpha;
        drawBeadCell(
          ctx,
          bead,
          px,
          py,
          cellSize,
          renderMode,
          showCodes,
          spotlightCode === bead.code,
          renderMode === 'flat-melt'
            ? getNeighbors(resolved.cells, x, y, pattern.width, pattern.height)
            : undefined
        );
        ctx.restore();
      }
    }

    if (activeRow !== null) {
      ctx.strokeStyle = '#E11D48';
      ctx.lineWidth = 2;
      ctx.strokeRect(ruler, ruler + activeRow * cellSize, pattern.width * cellSize, cellSize);
    }

    ctx.strokeStyle = '#27272A';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(ruler, ruler, pattern.width * cellSize, pattern.height * cellSize);
  }, [
    resolved,
    renderMode,
    showCodes,
    spotlightCode,
    activeRow,
    completedCodes,
    cellSize,
    ruler,
    pattern.width,
    pattern.height,
  ]);

  const handleCanvasMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left - ruler) / cellSize);
    const y = Math.floor((e.clientY - rect.top - ruler) / cellSize);
    if (x < 0 || y < 0 || x >= pattern.width || y >= pattern.height) {
      setHoverInfo(null);
      return;
    }
    const bead = resolved.cells[y * pattern.width + x];
    if (!bead) {
      setHoverInfo(null);
      return;
    }
    setHoverInfo({ x: x + 1, y: y + 1, code: bead.code, name: bead.name[locale] });
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.floor((e.clientX - rect.left - ruler) / cellSize);
    const y = Math.floor((e.clientY - rect.top - ruler) / cellSize);
    if (x < 0 || y < 0 || x >= pattern.width || y >= pattern.height) return;
    const bead = resolved.cells[y * pattern.width + x];
    if (!bead) {
      setSpotlightCode(null);
      return;
    }
    setSpotlightCode((prev) => (prev === bead.code ? null : bead.code));
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      await exportTrueScalePdf({
        title: pattern.title.en,
        width: pattern.width,
        height: pattern.height,
        brand,
        cells: resolved.cells,
        beadSizeMm: pdfSize,
        locale,
      });
      onTrackEvent?.('export_pattern', {
        source: 'pattern_detail',
        pattern_slug: pattern.slug,
        format: 'pdf',
        brand,
        bead_mm: pdfSize,
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const isZh = locale === 'zh';

  const modeButtons: Array<{ id: BeadRenderMode; icon: React.ReactNode; label: string }> = [
    { id: 'grid', icon: <Grid3X3 className="h-3 w-3" />, label: isZh ? '网格' : 'Grid' },
    { id: 'beads', icon: <Sparkles className="h-3 w-3" />, label: isZh ? '未烫' : 'Raw' },
    { id: 'light-melt', icon: <Flame className="h-3 w-3 text-amber-500" />, label: isZh ? '轻融' : 'Light' },
    { id: 'medium-melt', icon: <Flame className="h-3 w-3 text-orange-500" />, label: isZh ? '半融' : 'Medium' },
    { id: 'flat-melt', icon: <Flame className="h-3 w-3 text-rose-500" />, label: isZh ? '全融' : 'Flat' },
  ];

  const renderModeTip = getRenderModeTip(renderMode, locale);

  return (
    <div className="grid gap-5 sm:gap-6 lg:grid-cols-12">
      {/* Left: Interactive Canvas & Controls */}
      <div className="flex min-w-0 flex-col gap-3.5 sm:gap-4 lg:col-span-8">
        {/* Top Toolbar — Fixed layout so switching preview modes causes ZERO layout shift */}
        <div className="flex flex-col gap-2.5 rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xs">
          {/* Row 1: Brand Switcher + 1:1 Real Scale */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-bold text-zinc-500">
                {isZh ? '品牌色卡：' : 'Brand:'}
              </span>
              {PALETTE_LIST.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setBrand(p.id);
                    if (p.id === 'mard') setPdfSize(2.6);
                    else setPdfSize(5);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                    brand === p.id
                      ? 'bg-zinc-900 text-white shadow-xs'
                      : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                  }`}
                >
                  {p.id === 'mard' ? 'MARD' : p.id === 'artkal' ? 'Artkal' : p.id === 'hama' ? 'Hama' : 'Perler'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setRealScaleMode((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                realScaleMode
                  ? 'border-teal-600 bg-teal-600 text-white'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              <Ruler className="h-3.5 w-3.5" />
              {isZh ? `1:1 实际(${pdfSize}mm)` : `1:1 (${pdfSize}mm)`}
            </button>
          </div>

          {/* Row 2: 5-State Ironing Switcher + Persistent Codes Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-2.5">
            <div className="inline-flex flex-wrap items-center rounded-lg border border-zinc-200 bg-zinc-50 p-0.5">
              {modeButtons.map((mb) => (
                <button
                  key={mb.id}
                  type="button"
                  onClick={() => setRenderMode(mb.id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    renderMode === mb.id
                      ? 'bg-zinc-900 text-white shadow-2xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {mb.icon}
                  {mb.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={renderMode !== 'grid'}
              onClick={() => setShowCodes(!showCodes)}
              title={
                renderMode !== 'grid'
                  ? isZh
                    ? '仅网格模式下可切换色号标注'
                    : 'Available in Grid mode'
                  : undefined
              }
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                renderMode !== 'grid'
                  ? 'cursor-not-allowed border-zinc-200 bg-zinc-50 text-zinc-400 opacity-50'
                  : showCodes
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              {isZh ? '色号' : 'Codes'}
            </button>
          </div>

          {/* Persistent Info / Ironing Tip Line (fixed height slot, no vertical bounce) */}
          <div className="rounded-lg bg-zinc-50 px-3 py-1.5 text-xs text-zinc-600">
            {renderModeTip ? (
              <span className="font-medium text-amber-900">🔥 {renderModeTip}</span>
            ) : (
              <span>
                {isZh
                  ? '💡 蓝图网格模式：点击「轻融 / 半融 / 全融」可提前预览不同熨烫成品效果。'
                  : '💡 Blueprint Grid mode: switch to Raw, Light, Medium, or Flat Melt to preview real ironing finishes.'}
              </span>
            )}
          </div>
        </div>

        {/* Row Guide + Spotlight Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2 text-xs">
          <div className="flex items-center gap-2">
            <Layers className="h-3.5 w-3.5 text-zinc-500" />
            <span className="font-semibold text-zinc-700">
              {isZh ? '按行跟拼辅助：' : 'Row Guide:'}
            </span>
            <button
              type="button"
              onClick={() => setActiveRow((r) => (r === null ? 0 : Math.max(0, r - 1)))}
              className="rounded border border-zinc-200 bg-white p-1 hover:bg-zinc-100"
              aria-label="Previous row"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[64px] text-center font-mono font-bold text-zinc-900">
              {activeRow === null
                ? isZh
                  ? '全部行'
                  : 'All Rows'
                : `${isZh ? '第' : 'Row '}${activeRow + 1}${isZh ? '行' : ''}/${pattern.height}`}
            </span>
            <button
              type="button"
              onClick={() =>
                setActiveRow((r) =>
                  r === null ? 0 : Math.min(pattern.height - 1, r + 1)
                )
              }
              className="rounded border border-zinc-200 bg-white p-1 hover:bg-zinc-100"
              aria-label="Next row"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {activeRow !== null && (
              <button
                type="button"
                onClick={() => setActiveRow(null)}
                className="text-rose-600 hover:underline"
              >
                {isZh ? '清除' : 'Clear'}
              </button>
            )}
          </div>

          <div className="font-mono text-[11px] text-zinc-500">
            {hoverInfo ? (
              <span>
                ({hoverInfo.x}, {hoverInfo.y}) ·{' '}
                <strong className="text-zinc-900">{hoverInfo.code}</strong> {hoverInfo.name}
              </span>
            ) : spotlightCode ? (
              <span className="text-rose-600">
                {isZh
                  ? `已高亮色号 ${spotlightCode}（再次点击取消）`
                  : `Spotlighting ${spotlightCode} (click again to clear)`}
              </span>
            ) : (
              <span>
                {isZh
                  ? '提示：点击画布或右侧色号即可单色高亮'
                  : 'Tip: Click any bead or BOM color to spotlight'}
              </span>
            )}
          </div>
        </div>

        {/* Canvas Container (responsive auto-fit on mobile; 1:1 mode scrolls cleanly inside) */}
        <div
          ref={containerRef}
          className="bg-pegboard flex w-full items-center justify-center overflow-x-auto rounded-2xl border border-zinc-200 p-2.5 shadow-inner sm:p-4"
        >
          <canvas
            ref={canvasRef}
            width={Math.round(ruler + pattern.width * cellSize + 8)}
            height={Math.round(ruler + pattern.height * cellSize + 8)}
            style={{
              width: `${Math.round(ruler + pattern.width * cellSize + 8)}px`,
              height: `${Math.round(ruler + pattern.height * cellSize + 8)}px`,
              maxWidth: realScaleMode ? undefined : '100%',
            }}
            onMouseMove={handleCanvasMove}
            onMouseLeave={() => setHoverInfo(null)}
            onClick={handleCanvasClick}
            className="cursor-pointer rounded-lg shadow-xs"
          />
        </div>

        {/* Action & Export Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                exportPatternPng({
                  title: pattern.title[locale],
                  width: pattern.width,
                  height: pattern.height,
                  brand,
                  cells: resolved.cells,
                  renderMode,
                  showCodes,
                  locale,
                });
                onTrackEvent?.('export_pattern', {
                  source: 'pattern_detail',
                  pattern_slug: pattern.slug,
                  format: 'png',
                  brand,
                  render_mode: renderMode,
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-zinc-800"
            >
              <Download className="h-3.5 w-3.5" />
              PNG
            </button>

            <button
              type="button"
              onClick={() => {
                exportPatternSvg({
                  title: pattern.title[locale],
                  width: pattern.width,
                  height: pattern.height,
                  brand,
                  cells: resolved.cells,
                  renderMode,
                  showCodes,
                  locale,
                });
                onTrackEvent?.('export_pattern', {
                  source: 'pattern_detail',
                  pattern_slug: pattern.slug,
                  format: 'svg',
                  brand,
                  render_mode: renderMode,
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-bold text-zinc-900 transition hover:bg-zinc-100"
            >
              <FileCode2 className="h-3.5 w-3.5 text-teal-600" />
              SVG
            </button>

            <div className="inline-flex items-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50">
              <select
                value={pdfSize}
                onChange={(e) => setPdfSize(Number(e.target.value) as 2.6 | 5)}
                aria-label="Bead size for 1:1 PDF"
                className="bg-transparent px-2.5 py-2 text-xs font-bold text-zinc-700 outline-none"
              >
                <option value={2.6}>2.6mm</option>
                <option value={5}>5mm</option>
              </select>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1.5 border-l border-zinc-200 bg-white px-3.5 py-2 text-xs font-bold text-zinc-900 transition hover:bg-zinc-100 disabled:opacity-50"
              >
                <FileDown className="h-3.5 w-3.5 text-rose-500" />
                {exportingPdf
                  ? isZh
                    ? '生成中...'
                    : 'Generating...'
                  : isZh
                    ? '1:1 打印 PDF'
                    : '1:1 Print PDF'}
              </button>
            </div>
          </div>

          {onFork ? (
            <button
              type="button"
              onClick={() => onFork(pattern, brand)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
            >
              <Pencil className="h-3.5 w-3.5" />
              {isZh ? '在工作台二次编辑 (Fork)' : 'Edit / Fork in Studio'}
            </button>
          ) : makerPath ? (
            <a
              href={`${makerPath}?pattern=${pattern.slug}&brand=${brand}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
            >
              <Pencil className="h-3.5 w-3.5" />
              {isZh ? '在工作台二次编辑 (Fork)' : 'Edit / Fork in Studio'}
            </a>
          ) : null}
        </div>
      </div>

      {/* Right: Interactive BOM Checklist */}
      <div className="flex min-w-0 flex-col rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs lg:col-span-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-zinc-900">
              {isZh ? '跟拼色号打卡清单' : 'Follow-Along Color List'}
            </h2>
            <p className="text-xs text-zinc-500">
              {isZh
                ? `共 ${resolved.bom.length} 色 · ${resolved.totalBeads} 颗豆`
                : `${resolved.bom.length} colors · ${resolved.totalBeads} total beads`}
            </p>
          </div>
          {(completedCodes.size > 0 || spotlightCode || activeRow !== null) && (
            <button
              type="button"
              onClick={resetProgress}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
            >
              <RotateCcw className="h-3 w-3" />
              {isZh ? '重置' : 'Reset'}
            </button>
          )}
        </div>

        {/* Progress Bar */}
        <div className="mt-3 rounded-xl bg-zinc-50 p-3">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-zinc-700">{isZh ? '拼豆进度' : 'Bead Progress'}</span>
            <span className="font-mono text-rose-600">
              {completedBeads} / {resolved.totalBeads} ({progressPct}%)
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-200">
            <div
              className="h-full rounded-full bg-rose-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Color Rows */}
        <div
          className="studio-scroll mt-3 flex-1 space-y-1.5 overflow-y-auto pr-1"
          style={{ maxHeight: 460 }}
        >
          {resolved.bom.map((item) => {
            const isSpotlight = spotlightCode === item.color.code;
            const isDone = completedCodes.has(item.color.code);
            return (
              <div
                key={item.color.code}
                className={`flex items-center gap-2.5 rounded-xl border p-2 transition ${
                  isSpotlight
                    ? 'border-zinc-900 bg-zinc-900/5 ring-1 ring-zinc-900'
                    : isDone
                      ? 'border-emerald-200 bg-emerald-50/50'
                      : 'border-zinc-100 bg-white hover:border-zinc-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleCompleted(item.color.code)}
                  aria-label={`Mark ${item.color.code} complete`}
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                    isDone
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-zinc-300 bg-white hover:border-zinc-500'
                  }`}
                >
                  {isDone && <Check className="h-3.5 w-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setSpotlightCode((prev) =>
                      prev === item.color.code ? null : item.color.code
                    )
                  }
                  className="flex flex-1 items-center gap-2.5 text-left"
                >
                  <span
                    className="h-7 w-7 shrink-0 rounded-lg border border-black/10 shadow-xs"
                    style={{ backgroundColor: item.color.hex }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-extrabold text-zinc-900">
                        {item.color.code}
                      </span>
                      <span
                        className={`truncate text-xs ${
                          isDone ? 'text-zinc-400 line-through' : 'text-zinc-600'
                        }`}
                      >
                        {item.color.name[locale]}
                      </span>
                    </div>
                  </div>
                  <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-xs font-bold text-zinc-800">
                    ×{item.count}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <ExportToast />
    </div>
  );
}
