import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useAnimatedPresence } from './useAnimatedPresence';
import { useSwipeDownToDismiss } from './useSwipeDownToDismiss';
import { Camera, Check, Crop, RotateCcw, RotateCw, Sparkles, Upload, X } from 'lucide-react';
import {
  reconstructBeadPhoto,
  type BeadPhotoCropRect,
  type BeadPhotoReconstructResult,
} from '../core/bead-photo-reconstruct';
import { drawBeadCell } from '../core/canvas-draw';
import type { BeadColor, BrandId, SetFilter } from '../core/palettes';
import type { Locale } from '../core/types';

export interface BeadPhotoImporterProps {
  open: boolean;
  locale: Locale;
  brand: BrandId;
  setFilter: SetFilter;
  ownedCodes?: Set<string>;
  onClose: () => void;
  onImport: (result: BeadPhotoReconstructResult, suggestedTitle?: string) => void;
}

const FULL_CROP: BeadPhotoCropRect = { x: 0, y: 0, w: 1, h: 1 };
const COLOR_PRESETS = [6, 8, 12, 16, 0] as const;

/**
 * Rotate a source image cleanly onto an expanded offscreen canvas (capped at 1200px for speed)
 * so corners are never clipped and edges are filled with the sampled border tone instead of black.
 */
function renderRotatedDataUrl(img: HTMLImageElement, angleDeg: number): string {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const scale = Math.min(1, 1200 / Math.max(srcW, srcH));
  const w = Math.max(16, Math.round(srcW * scale));
  const h = Math.max(16, Math.round(srcH * scale));

  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const outW = Math.max(16, Math.round(w * cos + h * sin));
  const outH = Math.max(16, Math.round(w * sin + h * cos));

  // Sample corner color so rotated empty corners blend smoothly with the photo background
  let fillStyle = '#B8B2AA';
  try {
    const probe = document.createElement('canvas');
    probe.width = 8;
    probe.height = 8;
    const pctx = probe.getContext('2d');
    if (pctx) {
      pctx.drawImage(img, 0, 0, 8, 8);
      const d = pctx.getImageData(0, 0, 8, 8).data;
      const r = Math.round((d[0] + d[28] + d[224] + d[252]) / 4);
      const g = Math.round((d[1] + d[29] + d[225] + d[253]) / 4);
      const b = Math.round((d[2] + d[30] + d[226] + d[254]) / 4);
      fillStyle = `rgb(${r},${g},${b})`;
    }
  } catch {
    // ignore
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return img.src;

  ctx.fillStyle = fillStyle;
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate(rad);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  return canvas.toDataURL('image/jpeg', 0.92);
}

export default function BeadPhotoImporter({
  open,
  locale,
  brand,
  setFilter,
  ownedCodes,
  onClose,
  onImport,
}: BeadPhotoImporterProps) {
  const isZh = locale === 'zh';

  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null);
  const [rotatedImg, setRotatedImg] = useState<HTMLImageElement | null>(null);
  const [quarterDeg, setQuarterDeg] = useState<number>(0); // 0, 90, 180, 270
  const [fineDeg, setFineDeg] = useState<number>(0); // -45..+45
  const rotationDeg = quarterDeg + fineDeg;
  const [showAlignGrid, setShowAlignGrid] = useState<boolean>(false);
  const [photoName, setPhotoName] = useState<string>('');
  const [crop, setCrop] = useState<BeadPhotoCropRect>(FULL_CROP);
  const [draftCrop, setDraftCrop] = useState<BeadPhotoCropRect | null>(null);
  const [pitchOverride, setPitchOverride] = useState<number | null>(null);
  const [maxColors, setMaxColors] = useState<number>(10);
  const [autoWhiteBalance, setAutoWhiteBalance] = useState<boolean>(true);
  const [removeBackground, setRemoveBackground] = useState<boolean>(true);
  const [result, setResult] = useState<BeadPhotoReconstructResult | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgBoxRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  const loadFile = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        setPhotoImg(img);
        setRotatedImg(img);
        setQuarterDeg(0);
        setFineDeg(0);
        setPhotoName(file.name.replace(/\.[^.]+$/, ''));
        setCrop(FULL_CROP);
        setDraftCrop(null);
        setPitchOverride(null);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }, []);

  // Support Ctrl+V / Cmd+V paste while modal is open
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            e.preventDefault();
            loadFile(f);
            break;
          }
        }
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, loadFile, onClose]);

  // Bake rotated image whenever source photo or rotation angle changes
  useEffect(() => {
    if (!photoImg) {
      setRotatedImg(null);
      return;
    }
    const normDeg = ((rotationDeg % 360) + 360) % 360;
    if (normDeg === 0) {
      setRotatedImg(photoImg);
      return;
    }
    let cancelled = false;
    const dataUrl = renderRotatedDataUrl(photoImg, rotationDeg);
    const nextImg = new Image();
    nextImg.onload = () => {
      if (!cancelled) setRotatedImg(nextImg);
    };
    nextImg.src = dataUrl;
    return () => {
      cancelled = true;
    };
  }, [photoImg, rotationDeg]);

  // Run fast local reconstruction whenever working photo, crop, or simple knobs change
  useEffect(() => {
    if (!open || !rotatedImg) return;
    const res = reconstructBeadPhoto(rotatedImg, crop, {
      brand,
      setFilter,
      ownedCodes: setFilter === 'stash' ? ownedCodes : undefined,
      maxColors,
      autoWhiteBalance,
      removeBackground,
      pitchOverridePx: pitchOverride,
      denoise: true,
    });
    setResult(res);
  }, [
    open,
    rotatedImg,
    crop,
    brand,
    setFilter,
    ownedCodes,
    maxColors,
    autoWhiteBalance,
    removeBackground,
    pitchOverride,
  ]);

  // Draw live reconstructed bead preview on canvas
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !result) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 440;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#F7F5F0';
    ctx.fillRect(0, 0, size, size);

    const pad = 16;
    const cellSize = (size - pad * 2) / Math.max(result.width, result.height, 1);
    const ox = (size - result.width * cellSize) / 2;
    const oy = (size - result.height * cellSize) / 2;

    for (let y = 0; y < result.height; y++) {
      for (let x = 0; x < result.width; x++) {
        const bead: BeadColor | null = result.cells[y * result.width + x];
        if (!bead) continue;
        drawBeadCell(
          ctx,
          bead,
          ox + x * cellSize,
          oy + y * cellSize,
          cellSize,
          'beads',
          false
        );
      }
    }
  }, [result]);

  const presence = useAnimatedPresence(open, 240);
  const swipe = useSwipeDownToDismiss({ open, onClose, maxViewportWidth: 640 });
  if (!presence.mounted) return null;

  const getRelPoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = imgBoxRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getRelPoint(e);
    dragStartRef.current = pt;
    setDraftCrop({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const pt = getRelPoint(e);
    const x = Math.min(dragStartRef.current.x, pt.x);
    const y = Math.min(dragStartRef.current.y, pt.y);
    const w = Math.abs(pt.x - dragStartRef.current.x);
    const h = Math.abs(pt.y - dragStartRef.current.y);
    setDraftCrop({ x, y, w, h });
  };

  const handlePointerUp = () => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    if (draftCrop && draftCrop.w > 0.06 && draftCrop.h > 0.06) {
      setCrop(draftCrop);
      setPitchOverride(null); // Re-auto-detect pitch on newly selected craft!
    }
    setDraftCrop(null);
  };

  const activeCropBox = draftCrop ?? crop;
  const isCropped = crop.w < 0.99 || crop.h < 0.99;
  const effectivePitch = pitchOverride ?? result?.detectedPitchPx ?? 14;

  const nudgePitch = (next: number) => {
    setPitchOverride(Number(Math.max(5, Math.min(48, next)).toFixed(2)));
  };

  return (
    <div
      data-state={presence.state}
      style={swipe.backdropStyle}
      className="studio-backdrop fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={isZh ? '拼豆实物照反推图纸' : 'Finished Bead Photo to Pattern'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-state={presence.state}
        style={swipe.sheetStyle}
        className="studio-sheet-bottom flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl border border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-3xl sm:pb-0"
      >
        {/* Header (swipe down on mobile to dismiss) */}
        <div
          {...swipe.handleProps}
          className="touch-none select-none cursor-grab border-b border-zinc-100 px-5 pt-2.5 pb-3 active:cursor-grabbing sm:cursor-auto sm:px-6 sm:py-3.5"
        >
          <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-zinc-300 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <Camera className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-extrabold text-zinc-900 sm:text-base">
                  {isZh ? '实物成品转拼豆图纸（Beta）' : 'Finished Bead Photo → Pattern (Beta)'}
                </h2>
                <p className="text-[11px] text-zinc-500">
                  {isZh
                    ? '自动纠偏倾角、识别真实豆距与白平衡 · 100% 浏览器本地运算'
                    : 'Auto deskew, bead-grid pitch lock & white balance · 100% local'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={isZh ? '关闭' : 'Close'}
              className="rounded-xl p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-800 active:scale-95"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) loadFile(f);
              e.target.value = '';
            }}
          />

          {!photoImg ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const f = e.dataTransfer.files?.[0];
                if (f && f.type.startsWith('image/')) loadFile(f);
              }}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition ${
                dragActive
                  ? 'border-rose-500 bg-rose-50/70'
                  : 'border-zinc-200 bg-zinc-50 hover:border-zinc-300'
              }`}
            >
              <Camera className="h-9 w-9 text-rose-500" />
              <p className="mt-3 text-sm font-extrabold text-zinc-900">
                {isZh
                  ? '拖拽、粘贴或上传一张拼豆成品实拍图'
                  : 'Drop, paste, or upload a finished fuse-bead photo'}
              </p>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-zinc-500">
                {isZh
                  ? '支持全熔平熨与留孔成品；如果照片里摆了多件作品，上传后直接用鼠标/手指框出其中一件即可一键反推。'
                  : 'Works on both flat-melted and open-hole crafts. Have multiple pieces in one photo? Drag a box around one craft after upload.'}
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-zinc-800"
              >
                <Upload className="h-4 w-4" />
                {isZh ? '选择成品照片' : 'Choose Craft Photo'}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Side-by-side Source Crop + Live Reconstructed Preview */}
              <div className="grid gap-4 md:grid-cols-2">
                {/* Left: Source photo with drag-to-crop */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1 font-bold text-zinc-700">
                      <Crop className="h-3.5 w-3.5 text-rose-500" />
                      {isZh ? '原图（可在图上拖框单选一件）' : 'Source Photo (drag to crop one craft)'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {isCropped && (
                        <button
                          type="button"
                          onClick={() => {
                            setCrop(FULL_CROP);
                            setPitchOverride(null);
                          }}
                          className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-200"
                        >
                          {isZh ? '恢复全图' : 'Full Image'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                      >
                        {isZh ? '换图' : 'Change'}
                      </button>
                    </div>
                  </div>

                  <div className="flex aspect-square items-center justify-center overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-900/95 p-2 select-none">
                    <div
                      ref={imgBoxRef}
                      onPointerDown={handlePointerDown}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      className="relative max-h-full max-w-full cursor-crosshair touch-none"
                    >
                      <img
                        src={(rotatedImg ?? photoImg).src}
                        alt="Uploaded bead craft"
                        draggable={false}
                        className="block max-h-[380px] max-w-full rounded-lg object-contain"
                      />
                      {/* Alignment Crosshair Guide while rotating photo */}
                      {showAlignGrid && (
                        <div className="pointer-events-none absolute inset-0 grid grid-cols-4 grid-rows-4">
                          {Array.from({ length: 16 }).map((_, idx) => (
                            <div
                              key={idx}
                              className="border border-cyan-300/45"
                            />
                          ))}
                        </div>
                      )}
                      {/* Crop Selection Overlay */}
                      {(isCropped || draftCrop) && (
                        <div
                          className="pointer-events-none absolute border-2 border-emerald-400 bg-emerald-400/15 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]"
                          style={{
                            left: `${activeCropBox.x * 100}%`,
                            top: `${activeCropBox.y * 100}%`,
                            width: `${activeCropBox.w * 100}%`,
                            height: `${activeCropBox.h * 100}%`,
                          }}
                        />
                      )}
                    </div>
                  </div>

                  {/* Quick Photo Straighten / Rotate Bar */}
                  <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setQuarterDeg((d) => (d + 270) % 360);
                        setCrop(FULL_CROP);
                        setPitchOverride(null);
                      }}
                      title={isZh ? '逆时针旋转 90°' : 'Rotate 90° counter-clockwise'}
                      className="inline-flex items-center gap-0.5 rounded-md border border-zinc-200 bg-white px-2 py-1 font-bold text-zinc-700 hover:bg-zinc-100"
                    >
                      <RotateCcw className="h-3 w-3" />
                      90°
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuarterDeg((d) => (d + 90) % 360);
                        setCrop(FULL_CROP);
                        setPitchOverride(null);
                      }}
                      title={isZh ? '顺时针旋转 90°' : 'Rotate 90° clockwise'}
                      className="inline-flex items-center gap-0.5 rounded-md border border-zinc-200 bg-white px-2 py-1 font-bold text-zinc-700 hover:bg-zinc-100"
                    >
                      <RotateCw className="h-3 w-3" />
                      90°
                    </button>
                    <input
                      type="range"
                      min={-45}
                      max={45}
                      step={1}
                      value={fineDeg}
                      onPointerDown={() => setShowAlignGrid(true)}
                      onPointerUp={() => setShowAlignGrid(false)}
                      onBlur={() => setShowAlignGrid(false)}
                      onChange={(e) => {
                        setFineDeg(Number(e.target.value));
                        setCrop(FULL_CROP);
                        setPitchOverride(null);
                      }}
                      aria-label={isZh ? '微调照片旋转角度' : 'Fine straighten photo angle'}
                      className="min-w-[80px] flex-1 accent-rose-500"
                    />
                    <span className="w-10 text-right font-mono font-bold text-zinc-700">
                      {rotationDeg > 0 ? `+${rotationDeg}°` : `${rotationDeg}°`}
                    </span>
                    {rotationDeg !== 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuarterDeg(0);
                          setFineDeg(0);
                          setCrop(FULL_CROP);
                          setPitchOverride(null);
                        }}
                        className="rounded-md px-1.5 py-0.5 font-semibold text-rose-600 hover:bg-rose-50"
                      >
                        {isZh ? '归零' : '0°'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Right: Live Reconstructed Bead Pattern */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1 font-bold text-zinc-700">
                      <Sparkles className="h-3.5 w-3.5 text-rose-500" />
                      {isZh ? '自动反推图纸预览' : 'Reconstructed Pattern Preview'}
                    </span>
                    {result && (
                      <span className="rounded-md bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-bold text-rose-700">
                        {result.width}×{result.height} · {result.beadCount}
                        {isZh ? '豆' : ' beads'} · {result.colorCount}
                        {isZh ? '色' : 'c'}
                      </span>
                    )}
                  </div>

                  <div className="flex aspect-square items-center justify-center overflow-hidden rounded-2xl border border-zinc-200 bg-[#F7F5F0]">
                    <canvas
                      ref={previewCanvasRef}
                      className="h-full w-full object-contain"
                    />
                  </div>
                </div>
              </div>

              {/* Foolproof One-Click Fine-Tune Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-xs">
                {/* Grid Pitch Nudge */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-zinc-600">
                    {isZh ? '格数对齐:' : 'Grid Lock:'}
                  </span>
                  <button
                    type="button"
                    onClick={() => nudgePitch(effectivePitch / 2)}
                    title={isZh ? '格数翻倍（如果自动少算了一半豆）' : 'Double grid density'}
                    className="rounded-lg border border-zinc-200 bg-white px-2 py-1 font-mono text-[11px] font-bold text-zinc-700 hover:bg-zinc-100"
                  >
                    ×2 {isZh ? '密' : 'fine'}
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgePitch(effectivePitch - 0.5)}
                    className="rounded-lg border border-zinc-200 bg-white px-2 py-1 font-mono font-bold text-zinc-700 hover:bg-zinc-100"
                  >
                    +
                  </button>
                  <span className="min-w-[46px] text-center font-mono text-[11px] font-bold text-zinc-900">
                    {effectivePitch.toFixed(1)}px
                  </span>
                  <button
                    type="button"
                    onClick={() => nudgePitch(effectivePitch + 0.5)}
                    className="rounded-lg border border-zinc-200 bg-white px-2 py-1 font-mono font-bold text-zinc-700 hover:bg-zinc-100"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgePitch(effectivePitch * 2)}
                    title={isZh ? '格数减半（如果自动多算了一倍豆）' : 'Halve grid density'}
                    className="rounded-lg border border-zinc-200 bg-white px-2 py-1 font-mono text-[11px] font-bold text-zinc-700 hover:bg-zinc-100"
                  >
                    ÷2 {isZh ? '疏' : 'coarse'}
                  </button>
                  {pitchOverride !== null && (
                    <button
                      type="button"
                      onClick={() => setPitchOverride(null)}
                      className="inline-flex items-center gap-0.5 rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {isZh ? '自动' : 'Auto'}
                    </button>
                  )}
                </div>

                {/* Color Count Presets + Auto WB / BG Toggles */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1">
                    <span className="font-bold text-zinc-600">{isZh ? '色数:' : 'Colors:'}</span>
                    {COLOR_PRESETS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setMaxColors(n)}
                        className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                          maxColors === n
                            ? 'bg-zinc-900 text-white'
                            : 'border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100'
                        }`}
                      >
                        {n === 0 ? (isZh ? '不限' : 'All') : n}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setAutoWhiteBalance((v) => !v)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                      autoWhiteBalance
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                        : 'border border-zinc-200 bg-white text-zinc-500'
                    }`}
                  >
                    {autoWhiteBalance ? '✓ ' : ''}
                    {isZh ? '自动白平衡' : 'Auto WB'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setRemoveBackground((v) => !v)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                      removeBackground
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                        : 'border border-zinc-200 bg-white text-zinc-500'
                    }`}
                  >
                    {removeBackground ? '✓ ' : ''}
                    {isZh ? '自动去背' : 'Cutout BG'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 bg-zinc-50/70 px-5 py-3.5 sm:px-6">
          <p className="text-[11px] text-zinc-500">
            {isZh
              ? '导入画板后可继续用画笔/橡皮微调个别杂豆，并直接导出 1:1 打印 PDF。'
              : 'Touch up any stray bead in the Studio editor after import, then export 1:1 PDF.'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-bold text-zinc-700 hover:bg-zinc-100"
            >
              {isZh ? '取消' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={!result || result.beadCount === 0}
              onClick={() => {
                if (!result || result.beadCount === 0) return;
                onImport(result, photoName || undefined);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Check className="h-4 w-4" />
              {isZh ? '导入到画板精修' : 'Import into Studio'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
