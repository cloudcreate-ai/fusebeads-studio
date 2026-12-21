import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Eraser,
  Eye,
  FileCode2,
  FileDown,
  FileJson,
  Flame,
  FlipHorizontal2,
  Grid3X3,
  ImagePlus,
  Layers,
  Link2,
  Maximize2,
  PaintBucket,
  Palette,
  Pencil,
  Pipette,
  Redo2,
  Replace,
  RotateCcw,
  Ruler,
  ShieldPlus,
  Sliders,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  getClearBead,
  getFilteredColors,
  getPalette,
  PALETTE_LIST,
  type BeadColor,
  type BrandId,
  type SetFilter,
} from '../core/palettes';
import { findClosestBead, getContrastText } from '../core/color';
import { drawBeadCell, getNeighbors, getRenderModeTip } from '../core/canvas-draw';
import { convertImageToBeads, type BgRemovalMode } from '../core/converter';
import {
  computeBomFromCells,
  computeGridStats,
  resolvePatternForBrand,
  type BeadRenderMode,
  type FuseBeadPattern,
} from '../core/pattern';
import { exportPatternPng } from '../core/export-png';
import { exportPatternSvg } from '../core/export-svg';
import { exportTrueScalePdf } from '../core/export-pdf';
import { emitStudioToast, saveExportFile } from '../core/save-file';
import type { Locale } from '../core/types';
import type { BeadPhotoReconstructResult } from '../core/bead-photo-reconstruct';
import ExportToast from './ExportToast';
import BeadPhotoImporter from './BeadPhotoImporter';

type ToolMode = 'pencil' | 'eraser' | 'bucket' | 'eyedropper' | 'replace' | 'pick-bg';

export type StudioTrackEventFn = (
  eventName: string,
  params?: Record<string, string | number | boolean>
) => void;

export interface BeadStudioProps {
  locale: Locale;
  libraryPatterns?: FuseBeadPattern[];
  /** Optional default pattern slug when embedded */
  defaultPatternSlug?: string;
  /** Optional analytics callback (e.g. GA4 on fusebeads.io) */
  onTrackEvent?: StudioTrackEventFn;
}

interface HistorySnapshot {
  width: number;
  height: number;
  cells: Array<BeadColor | null>;
}

const BOARD_PRESETS = [
  { label: '14×14', w: 14, h: 14, noteEn: 'Keychain', noteZh: '小挂件' },
  { label: '29×29', w: 29, h: 29, noteEn: '1×1 Midi', noteZh: '29标准板' },
  { label: '52×52', w: 52, h: 52, noteEn: '1×1 Mini', noteZh: '52迷你大板' },
  { label: '58×58', w: 58, h: 58, noteEn: '2×2 Midi', noteZh: '2×2拼大板' },
];

const CRAFT_PRESETS = [
  { label: '20×8', w: 20, h: 8, noteEn: '5.2cm Clip', noteZh: '发夹 5.2cm', beadMm: 2.6 as const },
  { label: '29×9', w: 29, h: 9, noteEn: 'Couplet', noteZh: '迷你对联', beadMm: 2.6 as const },
  { label: '20×20', w: 20, h: 20, noteEn: 'Coaster', noteZh: '杯垫 10cm', beadMm: 5 as const },
];

export default function BeadStudio({
  locale,
  libraryPatterns = [],
  defaultPatternSlug,
  onTrackEvent,
}: BeadStudioProps) {
  const isZh = locale === 'zh';

  // Core studio state
  const [title, setTitle] = useState(isZh ? '我的拼豆图纸' : 'My Fuse Bead Pattern');
  const [brand, setBrand] = useState<BrandId>('perler');
  const [setFilter, setSetFilter] = useState<SetFilter>('full');
  const [width, setWidth] = useState(29);
  const [height, setHeight] = useState(29);
  const [lockAspect, setLockAspect] = useState(true);
  const [cells, setCells] = useState<Array<BeadColor | null>>(() =>
    new Array(29 * 29).fill(null)
  );

  // My Colors Stash (persisted per brand in localStorage)
  const [ownedCodes, setOwnedCodes] = useState<Set<string>>(new Set());
  const [showStashManager, setShowStashManager] = useState(false);
  const [stashPasteText, setStashPasteText] = useState('');

  // Image conversion & fine-tune state
  const [sourceImage, setSourceImage] = useState<HTMLImageElement | null>(null);
  const [referenceImage, setReferenceImage] = useState<HTMLImageElement | null>(null);
  const [refOpacity, setRefOpacity] = useState(0); // 0..1
  const [refLayer, setRefLayer] = useState<'under' | 'over'>('under');
  const [peekingRef, setPeekingRef] = useState(false);
  const [imageAspect, setImageAspect] = useState(1);
  const [maxColors, setMaxColors] = useState(16);
  const [dither, setDither] = useState(false);
  const [denoise, setDenoise] = useState(true);
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);
  const [saturation, setSaturation] = useState(0);
  const [bgRemovalMode, setBgRemovalMode] = useState<BgRemovalMode>('white');
  const [bgColorHex, setBgColorHex] = useState('#FFFFFF');
  const [bgTolerance, setBgTolerance] = useState(28);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [showUrlBar, setShowUrlBar] = useState(false);
  const [showBeadPhotoModal, setShowBeadPhotoModal] = useState(false);

  // Drawing & view state
  const [tool, setTool] = useState<ToolMode>('pencil');
  const [activeColorCode, setActiveColorCode] = useState<string>(
    getPalette('perler').colors[4]?.code ?? 'P05'
  );
  const [renderMode, setRenderMode] = useState<BeadRenderMode>('grid');
  const [showCodes, setShowCodes] = useState(true);
  const [boardSplit, setBoardSplit] = useState<29 | 52>(29);
  const [showBoardLines, setShowBoardLines] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [realScaleMode, setRealScaleMode] = useState(false);
  const [spotlightCode, setSpotlightCode] = useState<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    y: number;
    bead: BeadColor | null;
  } | null>(null);

  // Export state
  const [pdfSize, setPdfSize] = useState<2.6 | 5>(5);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  // Undo / Redo history
  const [undoStack, setUndoStack] = useState<HistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const refFileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const isPaintingRef = useRef(false);
  const strokeSavedRef = useRef(false);

  const stashStorageKey = `fusebeads:stash:${brand}`;

  // Load saved My Colors Stash for active brand
  useEffect(() => {
    try {
      const raw = localStorage.getItem(stashStorageKey);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          setOwnedCodes(new Set(arr));
          return;
        }
      }
    } catch {
      // ignore
    }
    // Seed default starter-24 colors into stash if empty
    const starter = getFilteredColors(brand, 'starter-24').map((c) => c.code);
    setOwnedCodes(new Set(starter));
  }, [brand, stashStorageKey]);

  const persistStash = useCallback(
    (nextSet: Set<string>) => {
      setOwnedCodes(nextSet);
      try {
        localStorage.setItem(stashStorageKey, JSON.stringify(Array.from(nextSet)));
      } catch {
        // ignore
      }
    },
    [stashStorageKey]
  );

  const toggleStashCode = (code: string) => {
    const next = new Set(ownedCodes);
    if (next.has(code)) next.delete(code);
    else next.add(code);
    persistStash(next);
  };

  const applyPastedStashCodes = () => {
    const pal = getPalette(brand);
    const tokens = stashPasteText
      .toUpperCase()
      .split(/[\s,，;；]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const matched = tokens.filter((t) => Boolean(pal.colorMap[t]));
    if (matched.length > 0) {
      persistStash(new Set(matched));
      setSetFilter('stash');
      setStashPasteText('');
    }
  };

  const fullBrandColors = useMemo(() => getPalette(brand).colors, [brand]);

  const availableColors = useMemo(
    () => getFilteredColors(brand, setFilter, undefined, ownedCodes),
    [brand, setFilter, ownedCodes]
  );

  const activeColor = useMemo(() => {
    const palette = getPalette(brand);
    return palette.colorMap[activeColorCode] ?? availableColors[0] ?? palette.colors[0];
  }, [brand, activeColorCode, availableColors]);

  const { totalBeads, bom } = useMemo(() => computeBomFromCells(cells), [cells]);
  const stats = useMemo(
    () => computeGridStats(width, height, totalBeads),
    [width, height, totalBeads]
  );

  const pushHistory = useCallback(
    (snapWidth: number, snapHeight: number, snapCells: Array<BeadColor | null>) => {
      setUndoStack((prev) => [
        ...prev.slice(-39),
        { width: snapWidth, height: snapHeight, cells: snapCells.slice() },
      ]);
      setRedoStack([]);
    },
    []
  );

  // Load initial pattern from URL query (?pattern=slug&brand=mard) or default sample
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const slug = params.get('pattern') || defaultPatternSlug;
    const qBrand = params.get('brand') as BrandId | null;
    const targetBrand: BrandId =
      qBrand && ['perler', 'artkal', 'hama', 'mard'].includes(qBrand)
        ? qBrand
        : 'perler';

    const chosen =
      (slug ? libraryPatterns.find((p) => p.slug === slug) : libraryPatterns[0]) ??
      null;

    if (chosen) {
      const resolved = resolvePatternForBrand(chosen, targetBrand);
      setBrand(targetBrand);
      setPdfSize(targetBrand === 'mard' ? 2.6 : 5);
      setBoardSplit(targetBrand === 'mard' ? 52 : 29);
      setTitle(chosen.title[locale]);
      setWidth(chosen.width);
      setHeight(chosen.height);
      setCells(resolved.cells);
      if (resolved.bom[0]) setActiveColorCode(resolved.bom[0].color.code);
    }
  }, [libraryPatterns, locale, isZh, defaultPatternSlug]);

  // Re-run image conversion whenever sourceImage or conversion parameters change
  useEffect(() => {
    if (!sourceImage) return;
    const nextCells = convertImageToBeads(sourceImage, {
      targetWidth: width,
      targetHeight: height,
      brand,
      setFilter,
      ownedCodes,
      maxColors,
      dither,
      denoise,
      brightness,
      contrast,
      saturation,
      bgRemovalMode,
      bgColorHex,
      bgTolerance,
      alphaThreshold: 120,
    });
    setCells(nextCells);
    setSpotlightCode(null);
  }, [
    sourceImage,
    width,
    height,
    brand,
    setFilter,
    ownedCodes,
    maxColors,
    dither,
    denoise,
    brightness,
    contrast,
    saturation,
    bgRemovalMode,
    bgColorHex,
    bgTolerance,
  ]);

  const applyLoadedImage = useCallback((img: HTMLImageElement, fileTitle: string) => {
    const aspect = img.width / Math.max(1, img.height);
    setImageAspect(aspect);
    setSourceImage(img);
    setReferenceImage(img);
    setRefOpacity(0);
    setTitle(fileTitle);
    setBrightness(0);
    setContrast(0);
    setSaturation(0);
    setUrlError(null);

    const base = 29;
    if (aspect >= 1) {
      const w = Math.min(58, Math.max(14, base));
      const h = Math.max(8, Math.round(w / aspect));
      setWidth(w);
      setHeight(h);
    } else {
      const h = Math.min(58, Math.max(14, base));
      const w = Math.max(8, Math.round(h * aspect));
      setWidth(w);
      setHeight(h);
    }
    setUndoStack([]);
    setRedoStack([]);
    onTrackEvent?.('upload_image', { brand, locale });
  }, [brand, locale, onTrackEvent]);

  const loadImageFile = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => applyLoadedImage(img, file.name.replace(/\.[^.]+$/, ''));
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    },
    [applyLoadedImage]
  );

  const loadImageFromUrl = () => {
    const trimmed = imageUrlInput.trim();
    if (!trimmed) return;
    setUrlError(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const name = trimmed.split('/').pop()?.split('?')[0]?.replace(/\.[^.]+$/, '') || 'web-image';
      applyLoadedImage(img, name);
      setShowUrlBar(false);
      setImageUrlInput('');
    };
    img.onerror = () => {
      setUrlError(
        isZh
          ? '无法跨域读取该图片链接，请右键复制图片后直接 Ctrl/Cmd+V 粘贴到页面。'
          : 'This URL blocks cross-origin loading. Right-click copy the image and press Ctrl/Cmd+V instead.'
      );
    };
    img.src = trimmed;
  };

  // Support pasting an image directly from clipboard (Ctrl+V / Cmd+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) loadImageFile(file);
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [loadImageFile]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setSourceImage(null);
    setRedoStack((r) => [...r.slice(-39), { width, height, cells: cells.slice() }]);
    setUndoStack((u) => u.slice(0, -1));
    setWidth(prev.width);
    setHeight(prev.height);
    setCells(prev.cells);
  }, [undoStack, width, height, cells]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setSourceImage(null);
    setUndoStack((u) => [...u.slice(-39), { width, height, cells: cells.slice() }]);
    setRedoStack((r) => r.slice(0, -1));
    setWidth(next.width);
    setHeight(next.height);
    setCells(next.cells);
  }, [redoStack, width, height, cells]);

  // Keyboard shortcuts (B/E/G/I/R + Undo/Redo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'b') setTool('pencil');
      else if (key === 'e') setTool('eraser');
      else if (key === 'g') setTool('bucket');
      else if (key === 'r') setTool('replace');
      else if (key === 'i') setTool('eyedropper');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Switch brand while preserving hand-drawn / forked canvas via CIEDE2000 remap
  const handleBrandChange = (nextBrand: BrandId) => {
    if (nextBrand === brand) return;
    const nextColors = getFilteredColors(nextBrand, setFilter === 'stash' ? 'full' : setFilter);
    setBrand(nextBrand);
    if (setFilter === 'stash') setSetFilter('full');
    if (nextBrand === 'mard') {
      setPdfSize(2.6);
      setBoardSplit(52);
    } else {
      setPdfSize(5);
      setBoardSplit(29);
    }

    if (!sourceImage) {
      pushHistory(width, height, cells);
      const nextOpaque = nextColors.filter((c) => !c.isClear);
      const nextClear = getClearBead(nextBrand);
      const mapped = cells.map((c) => {
        if (!c) return null;
        if (c.isClear) return nextClear;
        return findClosestBead(c.lab, nextOpaque.length > 0 ? nextOpaque : nextColors);
      });
      setCells(mapped);
    }
    const nextPalette = getPalette(nextBrand);
    const closestBrush = findClosestBead(activeColor.lab, nextPalette.colors);
    setActiveColorCode(closestBrush.code);
    setSpotlightCode(null);
  };

  const handleLoadLibraryPattern = (p: FuseBeadPattern) => {
    setSourceImage(null);
    setReferenceImage(null);
    setRefOpacity(0);
    pushHistory(width, height, cells);
    const resolved = resolvePatternForBrand(p, brand);
    setTitle(p.title[locale]);
    setWidth(p.width);
    setHeight(p.height);
    setCells(resolved.cells);
    setSpotlightCode(null);
    if (resolved.bom[0]) setActiveColorCode(resolved.bom[0].color.code);
  };

  const handleBlankCanvas = (w: number, h: number) => {
    setSourceImage(null);
    pushHistory(width, height, cells);
    setWidth(w);
    setHeight(h);
    setCells(new Array(w * h).fill(null));
    setSpotlightCode(null);
  };

  const handleResizeDimensions = (nextW: number, nextH: number) => {
    const w = Math.max(6, Math.min(104, nextW));
    const h = Math.max(6, Math.min(104, nextH));
    if (sourceImage) {
      setWidth(w);
      setHeight(h);
      return;
    }
    pushHistory(width, height, cells);
    const nextCells: Array<BeadColor | null> = new Array(w * h).fill(null);
    const copyW = Math.min(width, w);
    const copyH = Math.min(height, h);
    for (let y = 0; y < copyH; y++) {
      for (let x = 0; x < copyW; x++) {
        nextCells[y * w + x] = cells[y * width + x];
      }
    }
    setWidth(w);
    setHeight(h);
    setCells(nextCells);
  };

  const hasClearBeads = useMemo(() => cells.some((c) => c?.isClear), [cells]);

  /**
   * One-click Clear Bead Reinforcement Outline:
   * Surrounds all opaque beads with a 1-bead perimeter of translucent Clear beads
   * (auto-expanding the canvas by 1 cell on any touching edge) so fragile hairclips,
   * window paper-cuts, and keychain ears won't snap after ironing.
   */
  const handleToggleClearOutline = () => {
    setSourceImage(null);
    pushHistory(width, height, cells);

    // If clear beads are already present, clicking strips them cleanly
    if (hasClearBeads) {
      setCells((prev) => prev.map((c) => (c?.isClear ? null : c)));
      return;
    }

    // Check if any bead touches outer border so we pad by 1 cell where needed
    let padTop = 0;
    let padBottom = 0;
    let padLeft = 0;
    let padRight = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const c = cells[y * width + x];
        if (!c || c.isClear) continue;
        if (y === 0) padTop = 1;
        if (y === height - 1) padBottom = 1;
        if (x === 0) padLeft = 1;
        if (x === width - 1) padRight = 1;
      }
    }

    const nextW = Math.min(104, width + padLeft + padRight);
    const nextH = Math.min(104, height + padTop + padBottom);
    const expanded = new Array<BeadColor | null>(nextW * nextH).fill(null);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const nx = x + padLeft;
        const ny = y + padTop;
        if (nx < nextW && ny < nextH) {
          expanded[ny * nextW + nx] = cells[y * width + x];
        }
      }
    }

    const clearBead = getClearBead(brand);
    const result = expanded.slice();
    const dirs = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];

    for (let y = 0; y < nextH; y++) {
      for (let x = 0; x < nextW; x++) {
        const idx = y * nextW + x;
        if (expanded[idx]) continue;
        // Add clear bead if adjacent (4-way) or touching >=2 opaque neighbors diagonally
        let orthoHits = 0;
        let diagHits = 0;
        for (let d = 0; d < dirs.length; d++) {
          const nx = x + dirs[d][0];
          const ny = y + dirs[d][1];
          if (nx < 0 || nx >= nextW || ny < 0 || ny >= nextH) continue;
          const nb = expanded[ny * nextW + nx];
          if (nb && !nb.isClear) {
            if (d < 4) orthoHits++;
            else diagHits++;
          }
        }
        if (orthoHits >= 1 || diagHits >= 2) {
          result[idx] = clearBead;
        }
      }
    }

    setWidth(nextW);
    setHeight(nextH);
    setCells(result);
  };

  const handleFlipHorizontal = () => {
    setSourceImage(null);
    pushHistory(width, height, cells);
    const next = new Array<BeadColor | null>(width * height).fill(null);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        next[y * width + (width - 1 - x)] = cells[y * width + x];
      }
    }
    setCells(next);
  };

  const handleInlineBomSwap = (fromCode: string) => {
    if (fromCode === activeColor.code) return;
    setSourceImage(null);
    pushHistory(width, height, cells);
    setCells((prev) =>
      prev.map((c) => (c && c.code === fromCode ? activeColor : c))
    );
    if (spotlightCode === fromCode) setSpotlightCode(activeColor.code);
  };

  // Track workbench container width so mobile/tablet canvases fit cleanly without horizontal overflow
  useEffect(() => {
    const el = canvasContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => setContainerWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Compute canvas pixel geometry (supports responsive auto-fit, free zoom 25%–250%, AND true CSS 1:1 physical mm scale!)
  const baseCell = useMemo(() => {
    const maxDim = Math.max(width, height);
    let ideal = 11;
    if (maxDim <= 18) ideal = 28;
    else if (maxDim <= 30) ideal = 22;
    else if (maxDim <= 54) ideal = 15;

    if (containerWidth > 0) {
      const avail = Math.max(160, containerWidth - 28 - 24);
      const fitCell = Math.max(6, Math.floor(avail / Math.max(1, width)));
      return Math.min(ideal, fitCell);
    }
    return ideal;
  }, [width, height, containerWidth]);

  // Standard CSS physical density: 96 CSS px = 25.4 mm => 1 mm ≈ 3.7795 CSS px
  const realScaleCellPx = useMemo(() => (pdfSize * 96) / 25.4, [pdfSize]);

  const cellSize = realScaleMode
    ? realScaleCellPx
    : Math.max(4, Math.round(baseCell * zoom));
  const ruler = realScaleMode ? 0 : 24;

  const handleFitToContainer = useCallback(() => {
    const container = canvasContainerRef.current;
    if (!container) {
      setRealScaleMode(false);
      setZoom(1);
      return;
    }
    const availW = Math.max(200, container.clientWidth - 40 - 24);
    const availH = Math.max(200, container.clientHeight - 40 - 24);
    const fitCell = Math.min(availW / width, availH / height);
    const targetZoom = Math.max(0.25, Math.min(2.5, Math.round((fitCell / baseCell) * 100) / 100));
    setRealScaleMode(false);
    setZoom(targetZoom);
  }, [width, height, baseCell]);

  // Render Studio Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const logicalW = ruler + width * cellSize + 4;
    const logicalH = ruler + height * cellSize + 4;

    canvas.width = logicalW * dpr;
    canvas.height = logicalH * dpr;
    canvas.style.width = `${logicalW}px`;
    canvas.style.height = `${logicalH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#FAFAF9';
    ctx.fillRect(0, 0, logicalW, logicalH);

    // Coordinate numbers (hidden in clean 1:1 real-scale physical preview)
    if (ruler > 0) {
      ctx.fillStyle = '#71717A';
      ctx.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let x = 0; x < width; x++) {
        if (x === 0 || (x + 1) % 5 === 0 || x === width - 1) {
          ctx.fillText(String(x + 1), ruler + x * cellSize + cellSize / 2, ruler / 2);
        }
      }
      for (let y = 0; y < height; y++) {
        if (y === 0 || (y + 1) % 5 === 0 || y === height - 1) {
          ctx.fillText(String(y + 1), ruler / 2, ruler + y * cellSize + cellSize / 2);
        }
      }
    }

    // Background plate
    ctx.fillStyle = renderMode === 'grid' ? '#FFFFFF' : '#F4F4F5';
    ctx.fillRect(ruler, ruler, width * cellSize, height * cellSize);

    const showUnderlay = Boolean(referenceImage) && refLayer === 'under' && !peekingRef && refOpacity > 0;
    const showOverlay = Boolean(referenceImage) && (peekingRef || (refLayer === 'over' && refOpacity > 0));

    // Underlay Mode: Reference photo sits UNDER the grid so empty cells stay transparent for tracing!
    if (showUnderlay && referenceImage) {
      ctx.save();
      ctx.globalAlpha = refOpacity;
      ctx.drawImage(referenceImage, ruler, ruler, width * cellSize, height * cellSize);
      ctx.restore();
    }

    // Cells
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const bead = cells[y * width + x];
        const px = ruler + x * cellSize;
        const py = ruler + y * cellSize;

        if (!bead) {
          if (renderMode === 'grid') {
            if (showUnderlay) {
              // Transparent cell with light tracing gridline so the underlay photo stays crisp
              ctx.strokeStyle = 'rgba(24,24,27,0.16)';
              ctx.lineWidth = 0.5;
              ctx.strokeRect(px + 0.25, py + 0.25, cellSize - 0.5, cellSize - 0.5);
            } else {
              ctx.fillStyle = (x + y) % 2 === 0 ? '#FFFFFF' : '#F4F4F5';
              ctx.fillRect(px, py, cellSize, cellSize);
            }
          }
          continue;
        }

        const dimmed = spotlightCode !== null && bead.code !== spotlightCode;
        ctx.save();
        if (dimmed) ctx.globalAlpha = 0.14;
        drawBeadCell(
          ctx,
          bead,
          px,
          py,
          cellSize,
          renderMode,
          showCodes,
          spotlightCode === bead.code,
          renderMode === 'flat-melt' ? getNeighbors(cells, x, y, width, height) : undefined
        );
        ctx.restore();
      }
    }

    // Overlay Mode (or Hold-to-Peek): Reference photo sits ON TOP of beads for instant accuracy comparison
    if (showOverlay && referenceImage) {
      ctx.save();
      ctx.globalAlpha = peekingRef ? 0.85 : refOpacity;
      ctx.drawImage(referenceImage, ruler, ruler, width * cellSize, height * cellSize);
      ctx.restore();
    }

    // 5-cell & Pegboard divider lines
    if (showBoardLines) {
      for (let x = 1; x < width; x++) {
        if (x % boardSplit === 0) {
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 3]);
        } else if (x % 5 === 0 && renderMode === 'grid') {
          ctx.strokeStyle = 'rgba(24,24,27,0.24)';
          ctx.lineWidth = 1;
          ctx.setLineDash([]);
        } else continue;

        ctx.beginPath();
        ctx.moveTo(ruler + x * cellSize, ruler);
        ctx.lineTo(ruler + x * cellSize, ruler + height * cellSize);
        ctx.stroke();
      }

      for (let y = 1; y < height; y++) {
        if (y % boardSplit === 0) {
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 3]);
        } else if (y % 5 === 0 && renderMode === 'grid') {
          ctx.strokeStyle = 'rgba(24,24,27,0.24)';
          ctx.lineWidth = 1;
          ctx.setLineDash([]);
        } else continue;

        ctx.beginPath();
        ctx.moveTo(ruler, ruler + y * cellSize);
        ctx.lineTo(ruler + width * cellSize, ruler + y * cellSize);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    ctx.strokeStyle = '#27272A';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(ruler, ruler, width * cellSize, height * cellSize);
  }, [
    cells,
    width,
    height,
    cellSize,
    renderMode,
    showCodes,
    showBoardLines,
    boardSplit,
    spotlightCode,
    referenceImage,
    refOpacity,
    refLayer,
    peekingRef,
  ]);

  const getCellFromPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((clientX - rect.left - ruler) / cellSize);
    const y = Math.floor((clientY - rect.top - ruler) / cellSize);
    if (x < 0 || y < 0 || x >= width || y >= height) return null;
    return { x, y, idx: y * width + x };
  };

  const applyToolAt = (x: number, y: number, isInitialClick: boolean) => {
    const idx = y * width + x;

    if (tool === 'pick-bg') {
      const picked = cells[idx];
      if (picked) {
        setBgColorHex(picked.hex);
        setBgRemovalMode('custom');
      }
      setTool('pencil');
      return;
    }

    if (tool === 'eyedropper') {
      const picked = cells[idx];
      if (picked) {
        setActiveColorCode(picked.code);
        setTool('pencil');
      }
      return;
    }

    // Freeze live auto-reconversion once user manually edits pixels
    if (sourceImage) setSourceImage(null);

    if (tool === 'pencil' || tool === 'eraser') {
      const nextVal = tool === 'pencil' ? activeColor : null;
      if (cells[idx]?.code === nextVal?.code) return;
      if (!strokeSavedRef.current) {
        pushHistory(width, height, cells);
        strokeSavedRef.current = true;
      }
      setCells((prev) => {
        const copy = prev.slice();
        copy[idx] = nextVal;
        return copy;
      });
      return;
    }

    if (!isInitialClick) return;

    if (tool === 'bucket') {
      const targetCode = cells[idx]?.code ?? null;
      if (targetCode === activeColor.code) return;
      pushHistory(width, height, cells);
      const copy = cells.slice();
      const queue: Array<[number, number]> = [[x, y]];
      const visited = new Uint8Array(width * height);
      visited[idx] = 1;

      while (queue.length > 0) {
        const [cx, cy] = queue.shift()!;
        const ci = cy * width + cx;
        copy[ci] = activeColor;
        const neighbors: Array<[number, number]> = [
          [cx - 1, cy],
          [cx + 1, cy],
          [cx, cy - 1],
          [cx, cy + 1],
        ];
        for (const [nx, ny] of neighbors) {
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
          const ni = ny * width + nx;
          if (visited[ni]) continue;
          if ((copy[ni]?.code ?? null) === targetCode) {
            visited[ni] = 1;
            queue.push([nx, ny]);
          }
        }
      }
      setCells(copy);
      return;
    }

    if (tool === 'replace') {
      const target = cells[idx];
      if (!target || target.code === activeColor.code) return;
      pushHistory(width, height, cells);
      setCells((prev) =>
        prev.map((c) => (c && c.code === target.code ? activeColor : c))
      );
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    isPaintingRef.current = true;
    strokeSavedRef.current = false;
    const hit = getCellFromPointer(e.clientX, e.clientY);
    if (hit) applyToolAt(hit.x, hit.y, true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const hit = getCellFromPointer(e.clientX, e.clientY);
    if (!hit) {
      setHoverInfo(null);
      return;
    }
    setHoverInfo({ x: hit.x + 1, y: hit.y + 1, bead: cells[hit.idx] });
    if (isPaintingRef.current && (tool === 'pencil' || tool === 'eraser')) {
      applyToolAt(hit.x, hit.y, false);
    }
  };

  const handlePointerUp = () => {
    isPaintingRef.current = false;
    strokeSavedRef.current = false;
  };

  const handleExportProjectJson = () => {
    const payload = {
      format: 'fusebeads-project-v1',
      title,
      brand,
      width,
      height,
      codes: cells.map((c) => (c ? c.code : null)),
      exportedAt: new Date().toISOString(),
    };
    const safeName = title.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, '-') || 'pattern';
    const bytes = new TextEncoder().encode(JSON.stringify(payload, null, 2));
    void saveExportFile({
      filename: `${safeName}.fusebeads.json`,
      bytes,
      mimeType: 'application/json',
      filterName: 'FuseBeads Project (JSON)',
      extensions: ['json'],
      locale,
    });
  };

  const handleImportProjectJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (
          parsed?.format === 'fusebeads-project-v1' &&
          typeof parsed.width === 'number' &&
          typeof parsed.height === 'number' &&
          Array.isArray(parsed.codes)
        ) {
          const targetBrand: BrandId = ['perler', 'artkal', 'hama', 'mard'].includes(
            parsed.brand
          )
            ? parsed.brand
            : brand;
          const pal = getPalette(targetBrand);
          setSourceImage(null);
          setBrand(targetBrand);
          setTitle(parsed.title || title);
          setWidth(parsed.width);
          setHeight(parsed.height);
          setCells(
            parsed.codes.map((code: string | null) =>
              code ? pal.colorMap[code] ?? null : null
            )
          );
          emitStudioToast(
            isZh ? `已导入工程文件：${file.name}` : `Loaded project ${file.name}`,
            'success'
          );
        } else {
          emitStudioToast(
            isZh ? '文件格式无效，请选择 .fusebeads.json 工程文件' : 'Invalid project file format',
            'error'
          );
        }
      } catch {
        emitStudioToast(
          isZh ? '读取工程文件失败' : 'Failed to read project JSON',
          'error'
        );
      }
    };
    reader.readAsText(file);
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      await exportTrueScalePdf({
        title,
        width,
        height,
        brand,
        cells,
        beadSizeMm: pdfSize,
        locale,
      });
      onTrackEvent?.('export_pattern', {
        source: 'studio',
        format: 'pdf',
        brand,
        bead_mm: pdfSize,
        render_mode: renderMode,
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const toolButtons: Array<{
    id: ToolMode;
    icon: React.ReactNode;
    label: string;
    shortcut: string;
  }> = [
    { id: 'pencil', icon: <Pencil className="h-3.5 w-3.5" />, label: isZh ? '画笔' : 'Draw', shortcut: 'B' },
    { id: 'eraser', icon: <Eraser className="h-3.5 w-3.5" />, label: isZh ? '橡皮' : 'Erase', shortcut: 'E' },
    { id: 'bucket', icon: <PaintBucket className="h-3.5 w-3.5" />, label: isZh ? '填充' : 'Fill', shortcut: 'G' },
    { id: 'replace', icon: <Replace className="h-3.5 w-3.5" />, label: isZh ? '全局换色' : 'Swap', shortcut: 'R' },
    { id: 'eyedropper', icon: <Pipette className="h-3.5 w-3.5" />, label: isZh ? '吸管' : 'Pick', shortcut: 'I' },
  ];

  const modeButtons: Array<{ id: BeadRenderMode; icon: React.ReactNode; label: string }> = [
    { id: 'grid', icon: <Grid3X3 className="h-3 w-3" />, label: isZh ? '网格' : 'Grid' },
    { id: 'beads', icon: <Sparkles className="h-3 w-3" />, label: isZh ? '未烫' : 'Raw' },
    { id: 'light-melt', icon: <Flame className="h-3 w-3 text-amber-500" />, label: isZh ? '轻融' : 'Light' },
    { id: 'medium-melt', icon: <Flame className="h-3 w-3 text-orange-500" />, label: isZh ? '半融' : 'Medium' },
    { id: 'flat-melt', icon: <Flame className="h-3 w-3 text-rose-500" />, label: isZh ? '全融' : 'Flat' },
  ];

  const renderModeTip = getRenderModeTip(renderMode, locale);

  return (
    <div className="grid gap-4 sm:gap-5 lg:grid-cols-12">
      {/* LEFT PANEL: Upload, Brand/Stash, Board Presets & Image Fine-Tune (below canvas on mobile/tablet!) */}
      <aside className="order-2 flex min-w-0 flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xs sm:p-4 lg:order-1 lg:col-span-3">
        {/* Image Upload Dropzone + URL Loader */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const file = e.dataTransfer.files?.[0];
            if (file && file.type.startsWith('image/')) loadImageFile(file);
          }}
          className={`rounded-xl border-2 border-dashed p-3.5 text-center transition ${
            dragActive
              ? 'border-rose-500 bg-rose-50/70'
              : 'border-zinc-200 bg-zinc-50 hover:border-zinc-300'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) loadImageFile(f);
              e.target.value = '';
            }}
          />
          <ImagePlus className="mx-auto h-5 w-5 text-rose-500" />
          <p className="mt-1 text-xs font-bold text-zinc-900">
            {isZh ? '拖拽、粘贴或上传图片转拼豆' : 'Drop, paste, or upload any image'}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            {isZh ? '100% 浏览器本地处理，绝不上传' : '100% browser-local · never uploaded'}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-800"
            >
              <Upload className="h-3.5 w-3.5" />
              {isZh ? '选图' : 'Upload'}
            </button>
            <button
              type="button"
              onClick={() => setShowBeadPhotoModal(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
              title={
                isZh
                  ? '上传拼豆成品实拍图，自动识别豆距反推精确图纸'
                  : 'Reconstruct an exact pattern from a finished fuse-bead photo'
              }
            >
              <Camera className="h-3.5 w-3.5" />
              {isZh ? '实物转图纸' : 'Bead Photo'}
            </button>
            <button
              type="button"
              onClick={() => setShowUrlBar((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
            >
              <Link2 className="h-3.5 w-3.5" />
              URL
            </button>
          </div>

          {showUrlBar && (
            <div className="mt-2.5 space-y-1.5 text-left">
              <div className="flex gap-1">
                <input
                  type="url"
                  value={imageUrlInput}
                  onChange={(e) => setImageUrlInput(e.target.value)}
                  placeholder="https://.../image.png"
                  className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[11px] outline-none focus:border-zinc-900"
                />
                <button
                  type="button"
                  onClick={loadImageFromUrl}
                  className="rounded-lg bg-rose-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-600"
                >
                  {isZh ? '载入' : 'Load'}
                </button>
              </div>
              {urlError && <p className="text-[10px] leading-snug text-rose-600">{urlError}</p>}
            </div>
          )}
        </div>

        {/* Pattern Name */}
        <div>
          <label className="text-[11px] font-bold text-zinc-500 uppercase">
            {isZh ? '图纸名称' : 'Pattern Title'}
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-semibold text-zinc-900 outline-none focus:border-zinc-900 focus:bg-white"
          />
        </div>

        {/* Brand + Starter Kit + My Stash */}
        <div className="space-y-2 border-t border-zinc-100 pt-3">
          <div className="text-[11px] font-bold text-zinc-500 uppercase">
            {isZh ? '拼豆品牌与色库范围' : 'Brand & Owned Stash'}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {PALETTE_LIST.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleBrandChange(p.id)}
                className={`rounded-lg px-2 py-1.5 text-xs font-bold transition ${
                  brand === p.id
                    ? 'bg-zinc-900 text-white'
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

          <div className="grid grid-cols-3 gap-1 pt-0.5">
            {(
              [
                { id: 'full', en: 'All', zh: '全色卡' },
                { id: 'starter-24', en: '24 Kit', zh: '24新手' },
                { id: 'stash', en: `Stash (${ownedCodes.size})`, zh: `豆库(${ownedCodes.size})` },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setSetFilter(s.id);
                  if (s.id === 'stash') setShowStashManager(true);
                }}
                className={`rounded-lg border px-1.5 py-1 text-[11px] font-semibold transition ${
                  setFilter === s.id
                    ? 'border-rose-500 bg-rose-50 text-rose-700'
                    : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                }`}
              >
                {isZh ? s.zh : s.en}
              </button>
            ))}
          </div>

          {/* My Colors Stash Manager */}
          <button
            type="button"
            onClick={() => setShowStashManager((v) => !v)}
            className="flex w-full items-center justify-between rounded-lg bg-zinc-50 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100"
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
                  onClick={() =>
                    persistStash(new Set(fullBrandColors.map((c) => c.code)))
                  }
                  className="text-rose-600 hover:underline"
                >
                  {isZh ? '全选' : 'All'}
                </button>
              </div>
              <div className="studio-scroll grid max-h-28 grid-cols-6 gap-1 overflow-y-auto">
                {fullBrandColors.map((c) => {
                  const owned = ownedCodes.has(c.code);
                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => toggleStashCode(c.code)}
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
              <div className="flex gap-1">
                <input
                  type="text"
                  value={stashPasteText}
                  onChange={(e) => setStashPasteText(e.target.value)}
                  placeholder={isZh ? '粘贴色号如 H1, H7, F5...' : 'Paste codes: P01, P05...'}
                  className="min-w-0 flex-1 rounded border border-zinc-200 bg-white px-2 py-1 font-mono text-[10px] outline-none"
                />
                <button
                  type="button"
                  onClick={applyPastedStashCodes}
                  className="rounded bg-zinc-900 px-2 py-1 text-[10px] font-bold text-white"
                >
                  {isZh ? '导入' : 'Apply'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Grid Size & Pegboard Presets (incl. 52x52 Mini Board!) */}
        <div className="space-y-2 border-t border-zinc-100 pt-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-zinc-500 uppercase">
              {isZh ? '尺寸与豆板预设' : 'Grid & Pegboard Presets'}
            </span>
            <button
              type="button"
              onClick={() => handleBlankCanvas(width, height)}
              className="text-[11px] font-semibold text-rose-600 hover:underline"
            >
              {isZh ? '空白画布' : 'Blank'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {BOARD_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  if (preset.w === 52) setBoardSplit(52);
                  else if (preset.w === 29 || preset.w === 58) setBoardSplit(29);
                  if (sourceImage && lockAspect) {
                    const nextW = preset.w;
                    const nextH = Math.max(8, Math.round(nextW / imageAspect));
                    handleResizeDimensions(nextW, nextH);
                  } else {
                    handleResizeDimensions(preset.w, preset.h);
                  }
                }}
                className="rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-left transition hover:border-zinc-400 hover:bg-white"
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

          {/* Practical Craft Presets (Hairclip / Mini Couplet / Coaster) */}
          <div className="pt-1">
            <div className="mb-1 text-[10px] font-bold text-rose-600 uppercase">
              {isZh ? '实用手作配件预设' : 'Practical Craft Sizes'}
            </div>
            <div className="grid grid-cols-3 gap-1">
              {CRAFT_PRESETS.map((cp) => (
                <button
                  key={cp.label}
                  type="button"
                  onClick={() => {
                    setPdfSize(cp.beadMm);
                    handleResizeDimensions(cp.w, cp.h);
                  }}
                  className="rounded-lg border border-rose-200/70 bg-rose-50/50 px-1.5 py-1 text-center transition hover:border-rose-400 hover:bg-rose-50"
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
                    sourceImage && lockAspect
                      ? Math.max(6, Math.round(nextW / imageAspect))
                      : height;
                  handleResizeDimensions(nextW, nextH);
                }}
                className="mt-0.5 w-full rounded-lg border border-zinc-200 px-2 py-1 font-mono text-xs font-bold"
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
                    sourceImage && lockAspect
                      ? Math.max(6, Math.round(nextH * imageAspect))
                      : width;
                  handleResizeDimensions(nextW, nextH);
                }}
                className="mt-0.5 w-full rounded-lg border border-zinc-200 px-2 py-1 font-mono text-xs font-bold"
              />
            </div>
          </div>

          <div className="rounded-xl bg-zinc-50 p-2.5 text-[11px] text-zinc-600">
            <div className="flex justify-between">
              <span>{isZh ? '2.6mm 迷你豆：' : '2.6mm Mini:'}</span>
              <strong className="font-mono text-zinc-900">
                {stats.sizeCmMini.width}×{stats.sizeCmMini.height}cm · {stats.boards52.total}
                {isZh ? '块52板' : '×52bd'}
              </strong>
            </div>
            <div className="mt-0.5 flex justify-between">
              <span>{isZh ? '5.0mm 标准豆：' : '5.0mm Midi:'}</span>
              <strong className="font-mono text-zinc-900">
                {stats.sizeCmMidi.width}×{stats.sizeCmMidi.height}cm · {stats.boards29.total}
                {isZh ? '块29板' : '×29bd'}
              </strong>
            </div>
          </div>
        </div>

        {/* Image Fine-Tune Panel (Active when image is loaded) */}
        {sourceImage && (
          <div className="space-y-2.5 border-t border-zinc-100 pt-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 uppercase">
                <Sliders className="h-3.5 w-3.5" />
                {isZh ? '图像预处理与算法调优' : 'Image Fine-Tune'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setBrightness(0);
                  setContrast(0);
                  setSaturation(0);
                  setMaxColors(16);
                  setBgRemovalMode('white');
                  setBgTolerance(28);
                  setDither(false);
                  setDenoise(true);
                }}
                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-zinc-500 hover:text-zinc-900"
              >
                <RotateCcw className="h-3 w-3" />
                {isZh ? '重置' : 'Reset'}
              </button>
            </div>

            {/* Brightness / Contrast / Saturation */}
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
                  onChange={(e) => setBrightness(Number(e.target.value))}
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
                  onChange={(e) => setContrast(Number(e.target.value))}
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
                  onChange={(e) => setSaturation(Number(e.target.value))}
                  className="w-full accent-zinc-900"
                />
              </div>
            </div>

            {/* Max Colors */}
            <div>
              <div className="flex justify-between text-[11px] font-semibold text-zinc-700">
                <span>{isZh ? '最大色数限制' : 'Max Colors'}</span>
                <span className="font-mono">
                  {maxColors === 0 ? (isZh ? '不限' : 'All') : maxColors}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={32}
                step={2}
                value={maxColors}
                onChange={(e) => setMaxColors(Number(e.target.value))}
                className="mt-0.5 w-full accent-rose-500"
              />
            </div>

            {/* Background Removal (Off / White / Custom Eyedropper) */}
            <div className="space-y-1.5 rounded-xl bg-zinc-50 p-2.5">
              <div className="text-[11px] font-semibold text-zinc-700">
                {isZh ? '边缘背景抠除' : 'Background Cutout'}
              </div>
              <div className="grid grid-cols-3 gap-1">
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
                    onClick={() => setBgRemovalMode(m.id)}
                    className={`rounded-md py-1 text-[10px] font-bold transition ${
                      bgRemovalMode === m.id
                        ? 'bg-zinc-900 text-white'
                        : 'bg-white text-zinc-600 ring-1 ring-zinc-200'
                    }`}
                  >
                    {isZh ? m.zh : m.en}
                  </button>
                ))}
              </div>

              {bgRemovalMode === 'custom' && (
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    type="color"
                    value={bgColorHex}
                    onChange={(e) => setBgColorHex(e.target.value)}
                    className="h-7 w-9 cursor-pointer rounded border border-zinc-200 bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setTool('pick-bg')}
                    className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold transition ${
                      tool === 'pick-bg'
                        ? 'bg-rose-500 text-white'
                        : 'bg-white text-zinc-700 ring-1 ring-zinc-200 hover:bg-zinc-100'
                    }`}
                  >
                    <Pipette className="h-3 w-3" />
                    {tool === 'pick-bg'
                      ? isZh
                        ? '点击画布背景取色...'
                        : 'Click canvas bg...'
                      : isZh
                        ? '吸管点选背景色'
                        : 'Pick from canvas'}
                  </button>
                </div>
              )}

              {bgRemovalMode !== 'off' && (
                <div>
                  <div className="flex justify-between text-[10px] text-zinc-500">
                    <span>{isZh ? '抠图容差' : 'Tolerance'}</span>
                    <span className="font-mono">{bgTolerance}</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={95}
                    value={bgTolerance}
                    onChange={(e) => setBgTolerance(Number(e.target.value))}
                    className="w-full accent-rose-500"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1.5 text-xs text-zinc-700">
              <label className="flex items-center justify-between">
                <span>{isZh ? '锁定宽高比' : 'Lock aspect ratio'}</span>
                <input
                  type="checkbox"
                  checked={lockAspect}
                  onChange={(e) => setLockAspect(e.target.checked)}
                  className="accent-rose-500"
                />
              </label>
              <label className="flex items-center justify-between">
                <span>{isZh ? '清理孤立杂色噪点' : 'Denoise isolated specks'}</span>
                <input
                  type="checkbox"
                  checked={denoise}
                  onChange={(e) => setDenoise(e.target.checked)}
                  className="accent-rose-500"
                />
              </label>
              <label className="flex items-center justify-between">
                <span>{isZh ? 'Floyd-Steinberg 抖动' : 'Floyd-Steinberg dither'}</span>
                <input
                  type="checkbox"
                  checked={dither}
                  onChange={(e) => setDither(e.target.checked)}
                  className="accent-rose-500"
                />
              </label>
            </div>
          </div>
        )}

        {/* Quick Templates */}
        <div className="border-t border-zinc-100 pt-3">
          <div className="text-[11px] font-bold text-zinc-500 uppercase">
            {isZh ? '快速试玩示例图纸' : 'Try Sample Pattern'}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {libraryPatterns.slice(0, 6).map((p) => (
              <button
                key={p.slug}
                type="button"
                onClick={() => handleLoadLibraryPattern(p)}
                className="rounded-lg bg-zinc-100 px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-200"
              >
                {p.title[locale]}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* CENTER STAGE: Editor Toolbar + Interactive Canvas + Export Bar (FIRST on mobile/tablet!) */}
      <section className="order-1 flex min-w-0 flex-col gap-3 sm:gap-3.5 lg:order-2 lg:col-span-6">
        {/* Mobile & Tablet Quick Upload / Brand Strip above canvas so first screen is immediately actionable */}
        <div className="flex items-center justify-between gap-1.5 rounded-2xl border border-zinc-200 bg-white px-2.5 py-2 shadow-xs lg:hidden">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-rose-700"
            >
              <Upload className="h-3.5 w-3.5" />
              {isZh ? '传图' : 'Upload'}
            </button>
            <button
              type="button"
              onClick={() => setShowBeadPhotoModal(true)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <Camera className="h-3.5 w-3.5" />
              {isZh ? '实物转图' : 'Bead Photo'}
            </button>
          </div>
          <select
            value={brand}
            onChange={(e) => handleBrandChange(e.target.value as BrandId)}
            aria-label={isZh ? '选择拼豆品牌' : 'Select bead brand'}
            className="min-w-0 shrink rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-xs font-bold text-zinc-900 outline-none"
          >
            {PALETTE_LIST.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === 'mard' ? 'MARD 2.6mm' : p.id === 'artkal' ? 'Artkal S/C' : p.id === 'hama' ? 'Hama Midi' : 'Perler 5mm'}
              </option>
            ))}
          </select>
        </div>

        {/* Editor Toolbar with Keyboard Shortcuts */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-200 bg-white p-2.5 shadow-xs">
          <div className="flex flex-wrap items-center gap-1">
            {toolButtons.map((tb) => (
              <button
                key={tb.id}
                type="button"
                title={`${tb.label} (${tb.shortcut})`}
                onClick={() => setTool(tb.id)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  tool === tb.id
                    ? 'bg-zinc-900 text-white'
                    : 'text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                {tb.icon}
                <span className="hidden sm:inline">{tb.label}</span>
                <kbd
                  className={`hidden rounded px-1 font-mono text-[9px] xl:inline ${
                    tool === tb.id
                      ? 'bg-white/20 text-white'
                      : 'bg-zinc-100 text-zinc-400'
                  }`}
                >
                  {tb.shortcut}
                </kbd>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <input
              ref={refFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const reader = new FileReader();
                reader.onload = () => {
                  const img = new Image();
                  img.onload = () => {
                    setReferenceImage(img);
                    setRefLayer('under');
                    setRefOpacity((prev) => (prev > 0 ? prev : 0.45));
                    emitStudioToast(
                      isZh
                        ? '已垫入参考底图（可切换垫底临摹 / 叠上对比）'
                        : 'Reference image loaded (switch Underlay / Overlay anytime)',
                      'info'
                    );
                  };
                  img.src = String(reader.result);
                };
                reader.readAsDataURL(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => refFileInputRef.current?.click()}
              title={
                isZh
                  ? '垫入一张参考底图进行临摹或修图（不会清空当前画布）'
                  : 'Load a reference image behind/over the grid without clearing beads'
              }
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition ${
                referenceImage
                  ? 'border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-amber-400 hover:text-amber-800'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{isZh ? '垫参考图' : 'Ref Image'}</span>
            </button>
            <button
              type="button"
              onClick={handleToggleClearOutline}
              title={
                hasClearBeads
                  ? isZh
                    ? '移除全部透明加固豆'
                    : 'Remove all Clear reinforcement beads'
                  : isZh
                    ? '一键在图形外缘包裹一圈透明豆防断裂（发夹/窗花/挂件必备）'
                    : 'Wrap pattern perimeter with Clear beads to prevent snapping'
              }
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition ${
                hasClearBeads
                  ? 'border-sky-500 bg-sky-50 text-sky-700 hover:bg-sky-100'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-sky-400 hover:text-sky-700'
              }`}
            >
              <ShieldPlus className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">
                {hasClearBeads
                  ? isZh
                    ? '移除透明边'
                    : 'Strip Clear'
                  : isZh
                    ? '透明豆加固'
                    : 'Clear Edge'}
              </span>
            </button>
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              title={isZh ? '撤销 (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
              className="rounded-lg p-1.5 text-zinc-700 hover:bg-zinc-100 disabled:opacity-35"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              title={isZh ? '重做 (Ctrl+Y)' : 'Redo (Ctrl+Y)'}
              className="rounded-lg p-1.5 text-zinc-700 hover:bg-zinc-100 disabled:opacity-35"
            >
              <Redo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleFlipHorizontal}
              title={isZh ? '水平镜像' : 'Flip Horizontal'}
              className="rounded-lg p-1.5 text-zinc-700 hover:bg-zinc-100"
            >
              <FlipHorizontal2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => handleBlankCanvas(width, height)}
              title={isZh ? '清空画布' : 'Clear Canvas'}
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 5-State Ironing Preview Switcher + Board Lines + 1:1 Real Scale + Zoom */}
        <div className="flex flex-col gap-2 rounded-xl border border-zinc-200/80 bg-zinc-50 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Ironing & Grid Modes */}
            <div className="inline-flex flex-wrap items-center rounded-lg border border-zinc-200 bg-white p-0.5">
              {modeButtons.map((mb) => (
                <button
                  key={mb.id}
                  type="button"
                  onClick={() => setRenderMode(mb.id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                    renderMode === mb.id
                      ? 'bg-zinc-900 text-white'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {mb.icon}
                  {mb.label}
                </button>
              ))}
            </div>

            {/* Zoom + Fit + 1:1 Real Physical Scale (Codes button stays mounted to prevent reflow) */}
            <div className="flex flex-wrap items-center gap-1">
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
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                  renderMode !== 'grid'
                    ? 'cursor-not-allowed border-zinc-200 bg-zinc-50 text-zinc-400 opacity-50'
                    : showCodes
                      ? 'border-zinc-900 bg-zinc-900 text-white'
                      : 'border-zinc-200 bg-white text-zinc-700'
                }`}
              >
                <Eye className="h-3 w-3" />
                {isZh ? '色号' : 'Codes'}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!showBoardLines) setShowBoardLines(true);
                  else if (boardSplit === 29) setBoardSplit(52);
                  else {
                    setBoardSplit(29);
                    setShowBoardLines(false);
                  }
                }}
                title={isZh ? '点击切换 29×29 / 52×52 / 隐藏分板线' : 'Cycle 29×29 / 52×52 / Off'}
                className={`rounded-lg border px-2 py-1 font-mono text-[10.5px] font-bold ${
                  showBoardLines
                    ? 'border-rose-300 bg-rose-50 text-rose-700'
                    : 'border-zinc-200 bg-white text-zinc-500'
                }`}
              >
                {showBoardLines ? `${boardSplit}×${boardSplit}` : isZh ? '分板关' : 'Off'}
              </button>

              <div className="inline-flex items-center gap-0.5 rounded-lg border border-zinc-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setRealScaleMode(false);
                    setZoom((z) => Math.max(0.25, Math.round((z - 0.15) * 100) / 100));
                  }}
                  className="rounded p-1 hover:bg-zinc-100"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[34px] text-center font-mono text-[10px] font-bold">
                  {realScaleMode ? '1:1' : `${Math.round(zoom * 100)}%`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRealScaleMode(false);
                    setZoom((z) => Math.min(2.5, Math.round((z + 0.15) * 100) / 100));
                  }}
                  className="rounded p-1 hover:bg-zinc-100"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleFitToContainer}
                title={isZh ? '一键缩放适配当前窗口' : 'Fit entire pattern in view'}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100"
              >
                <Maximize2 className="h-3 w-3" />
                {isZh ? '适配' : 'Fit'}
              </button>

              <button
                type="button"
                onClick={() => setRealScaleMode((v) => !v)}
                title={
                  isZh
                    ? `一键按 ${pdfSize}mm 实物物理尺寸 1:1 显示`
                    : `Toggle true 1:1 physical screen size (${pdfSize}mm beads)`
                }
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                  realScaleMode
                    ? 'border-teal-600 bg-teal-600 text-white'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                <Ruler className="h-3 w-3" />
                {isZh ? `1:1 实际(${pdfSize}mm)` : `1:1 (${pdfSize}mm)`}
              </button>
            </div>
          </div>

          {/* Live Status / Ironing Tip Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/70 pt-1.5 text-[11px]">
            <div className="text-zinc-600">
              {realScaleMode ? (
                <span className="font-semibold text-teal-700">
                  {isZh
                    ? `📐 1:1 屏幕实物比例已开启（${pdfSize}mm 豆 · 成品约 ${
                        pdfSize === 2.6
                          ? `${stats.sizeCmMini.width}×${stats.sizeCmMini.height}`
                          : `${stats.sizeCmMidi.width}×${stats.sizeCmMidi.height}`
                      } cm，可在左下角切换 2.6mm / 5mm）`
                    : `📐 1:1 Physical Scale ON (${pdfSize}mm beads ≈ ${
                        pdfSize === 2.6
                          ? `${stats.sizeCmMini.width}×${stats.sizeCmMini.height}`
                          : `${stats.sizeCmMidi.width}×${stats.sizeCmMidi.height}`
                      } cm — switch 2.6mm/5mm below)`}
                </span>
              ) : renderModeTip ? (
                <span>🔥 {renderModeTip}</span>
              ) : (
                <span className="text-zinc-400">
                  {isZh
                    ? '提示：点击顶部「轻融 / 半融 / 全融」提前预览不同熨烫成品效果'
                    : 'Tip: Switch Light / Medium / Flat Melt above to preview real ironing finishes'}
                </span>
              )}
            </div>

            <div className="shrink-0 font-mono text-[11px] text-zinc-500">
              {hoverInfo ? (
                <span>
                  ({hoverInfo.x},{hoverInfo.y}){' '}
                  {hoverInfo.bead ? (
                    <strong className="text-zinc-900">
                      {hoverInfo.bead.code} {hoverInfo.bead.name[locale]}
                    </strong>
                  ) : (
                    <span>{isZh ? '空' : 'Empty'}</span>
                  )}
                </span>
              ) : (
                <span>
                  {width}×{height} · {totalBeads} {isZh ? '颗' : 'beads'}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Reference Tracing Underlay / Overlay Bar (appears when any reference image is loaded) */}
        {referenceImage && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs">
            <span className="inline-flex shrink-0 items-center gap-1 font-bold text-amber-950">
              <Layers className="h-3.5 w-3.5 text-amber-700" />
              {isZh ? '参考图' : 'Ref'}
            </span>

            {/* Underlay vs Overlay toggle */}
            <div className="inline-flex rounded-lg border border-amber-200 bg-white p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setRefLayer('under')}
                className={`rounded-md px-2 py-0.5 transition ${
                  refLayer === 'under'
                    ? 'bg-amber-600 text-white'
                    : 'text-amber-900 hover:bg-amber-50'
                }`}
              >
                {isZh ? '垫底临摹' : 'Underlay'}
              </button>
              <button
                type="button"
                onClick={() => setRefLayer('over')}
                className={`rounded-md px-2 py-0.5 transition ${
                  refLayer === 'over'
                    ? 'bg-amber-600 text-white'
                    : 'text-amber-900 hover:bg-amber-50'
                }`}
              >
                {isZh ? '叠上修图' : 'Overlay'}
              </button>
            </div>

            <div className="flex min-w-[110px] flex-1 items-center gap-2">
              <input
                type="range"
                min={0}
                max={0.9}
                step={0.05}
                value={refOpacity}
                onChange={(e) => setRefOpacity(Number(e.target.value))}
                aria-label={isZh ? '参考图透明度' : 'Reference opacity'}
                className="min-w-0 flex-1 accent-amber-600"
              />
              <span className="w-8 text-right font-mono text-[11px] font-bold text-amber-900">
                {Math.round(refOpacity * 100)}%
              </span>
            </div>

            {/* Hold-to-Peek original image button */}
            <button
              type="button"
              onPointerDown={() => setPeekingRef(true)}
              onPointerUp={() => setPeekingRef(false)}
              onPointerLeave={() => setPeekingRef(false)}
              onPointerCancel={() => setPeekingRef(false)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold select-none transition ${
                peekingRef
                  ? 'border-amber-700 bg-amber-700 text-white'
                  : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-100'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              {isZh ? '按住看原图' : 'Hold to Peek'}
            </button>

            <button
              type="button"
              onClick={() => refFileInputRef.current?.click()}
              className="shrink-0 rounded-lg border border-amber-200 bg-white px-2 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
            >
              {isZh ? '换图' : 'Swap'}
            </button>
            <button
              type="button"
              onClick={() => {
                setReferenceImage(null);
                setRefOpacity(0);
                setPeekingRef(false);
              }}
              title={isZh ? '移除参考图' : 'Remove reference image'}
              className="shrink-0 rounded-lg px-1.5 py-1 text-[11px] font-bold text-amber-700 hover:bg-amber-200/70"
            >
              ✕
            </button>
          </div>
        )}

        {/* Scrollable Workbench Canvas */}
        <div
          ref={canvasContainerRef}
          className="bg-pegboard studio-scroll flex min-h-[280px] w-full flex-1 items-center justify-center overflow-auto rounded-2xl border border-zinc-200 p-2.5 shadow-inner sm:min-h-[420px] sm:p-4"
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              isPaintingRef.current = false;
              setHoverInfo(null);
            }}
            className="touch-none cursor-crosshair rounded-md shadow-xs"
          />
        </div>

        {/* Export Action Bar (PNG + SVG + 1:1 PDF + JSON) */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                exportPatternPng({
                  title,
                  width,
                  height,
                  brand,
                  cells,
                  renderMode,
                  showCodes,
                  boardSplit,
                  locale,
                });
                onTrackEvent?.('export_pattern', {
                  source: 'studio',
                  format: 'png',
                  brand,
                  render_mode: renderMode,
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-zinc-800"
            >
              <Download className="h-3.5 w-3.5" />
              PNG
            </button>

            <button
              type="button"
              onClick={() => {
                exportPatternSvg({
                  title,
                  width,
                  height,
                  brand,
                  cells,
                  renderMode,
                  showCodes,
                  boardSplit,
                  locale,
                });
                onTrackEvent?.('export_pattern', {
                  source: 'studio',
                  format: 'svg',
                  brand,
                  render_mode: renderMode,
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-bold text-zinc-900 hover:bg-zinc-100"
            >
              <FileCode2 className="h-3.5 w-3.5 text-teal-600" />
              SVG
            </button>

            <div className="inline-flex items-center overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50">
              <select
                value={pdfSize}
                onChange={(e) => setPdfSize(Number(e.target.value) as 2.6 | 5)}
                aria-label="PDF bead size"
                className="bg-transparent px-2 py-2 text-xs font-bold text-zinc-700 outline-none"
              >
                <option value={2.6}>2.6mm</option>
                <option value={5}>5mm</option>
              </select>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1.5 border-l border-zinc-200 bg-white px-3 py-2 text-xs font-bold text-zinc-900 hover:bg-zinc-100 disabled:opacity-50"
              >
                <FileDown className="h-3.5 w-3.5 text-rose-500" />
                {exportingPdf
                  ? isZh
                    ? '生成中...'
                    : 'Generating...'
                  : isZh
                    ? '1:1 PDF'
                    : '1:1 PDF'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportProjectJson(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={handleExportProjectJson}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100"
            >
              <FileJson className="h-3.5 w-3.5" />
              {isZh ? '保存' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100"
            >
              {isZh ? '打开' : 'Open'}
            </button>
          </div>
        </div>
      </section>

      {/* RIGHT PANEL: Active Brush Color Picker & Live BOM with Inline Color Swap */}
      <aside className="order-3 flex min-w-0 flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xs sm:p-4 lg:col-span-3">
        {/* Brush Swatch Selector */}
        <div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-zinc-500 uppercase">
              {isZh ? '当前画笔色号' : 'Active Brush'}
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-zinc-900">
              <span
                className="inline-block h-3.5 w-3.5 rounded-sm border border-black/15"
                style={{ backgroundColor: activeColor.hex }}
              />
              {activeColor.code} {activeColor.name[locale]}
            </span>
          </div>

          <div className="studio-scroll mt-2 grid max-h-[176px] grid-cols-6 gap-1.5 overflow-y-auto p-0.5">
            {availableColors.map((c) => {
              const selected = c.code === activeColor.code;
              return (
                <button
                  key={c.code}
                  type="button"
                  title={`${c.code} ${c.name[locale]}`}
                  onClick={() => {
                    setActiveColorCode(c.code);
                    if (tool === 'eraser') setTool('pencil');
                  }}
                  className={`flex h-8 items-center justify-center rounded-lg border font-mono text-[9px] font-extrabold transition ${
                    selected
                      ? 'scale-105 border-zinc-900 ring-2 ring-zinc-900'
                      : 'border-black/10 hover:scale-105'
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
        </div>

        {/* Live BOM List with Inline One-Click Swap */}
        <div className="flex flex-1 flex-col border-t border-zinc-100 pt-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xs font-extrabold text-zinc-900 uppercase">
                {isZh ? '实时用量清单 (BOM)' : 'Live Bead List (BOM)'}
              </h2>
              <p className="text-[11px] text-zinc-500">
                {isZh
                  ? `${bom.length} 色 · ${totalBeads} 颗（点 ⇄ 换成当前画笔色）`
                  : `${bom.length} colors · ${totalBeads} beads (⇄ swaps to brush)`}
              </p>
            </div>
            {spotlightCode && (
              <button
                type="button"
                onClick={() => setSpotlightCode(null)}
                className="text-[11px] font-bold text-rose-600 hover:underline"
              >
                {isZh ? '取消高亮' : 'Clear'}
              </button>
            )}
          </div>

          <div
            className="studio-scroll mt-2.5 flex-1 space-y-1 overflow-y-auto pr-1"
            style={{ maxHeight: 360 }}
          >
            {bom.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-200 p-6 text-center text-xs text-zinc-400">
                {isZh
                  ? '在画布上绘画或上传图片即可统计豆量'
                  : 'Upload an image or draw on the canvas to count beads'}
              </div>
            ) : (
              bom.map((item) => {
                const isSpot = spotlightCode === item.color.code;
                return (
                  <div
                    key={item.color.code}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 transition ${
                      isSpot
                        ? 'border-zinc-900 bg-zinc-900/5 ring-1 ring-zinc-900'
                        : 'border-zinc-100 bg-white hover:border-zinc-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSpotlightCode((prev) =>
                          prev === item.color.code ? null : item.color.code
                        );
                        setActiveColorCode(item.color.code);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className="h-5 w-5 shrink-0 rounded-md border border-black/10"
                        style={{ backgroundColor: item.color.hex }}
                      />
                      <span className="font-mono text-xs font-extrabold text-zinc-900">
                        {item.color.code}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-xs text-zinc-600">
                        {item.color.name[locale]}
                      </span>
                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-zinc-800">
                        ×{item.count}
                      </span>
                    </button>

                    {item.color.code !== activeColor.code && (
                      <button
                        type="button"
                        onClick={() => handleInlineBomSwap(item.color.code)}
                        title={
                          isZh
                            ? `将全部 ${item.color.code} 替换为当前画笔色 ${activeColor.code}`
                            : `Replace all ${item.color.code} with ${activeColor.code}`
                        }
                        className="rounded-md p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Replace className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>
      <BeadPhotoImporter
        open={showBeadPhotoModal}
        locale={locale}
        brand={brand}
        setFilter={setFilter}
        ownedCodes={ownedCodes}
        onClose={() => setShowBeadPhotoModal(false)}
        onImport={(res: BeadPhotoReconstructResult, suggestedTitle?: string) => {
          pushHistory(width, height, cells);
          setSourceImage(null);
          setWidth(res.width);
          setHeight(res.height);
          setCells(res.cells);
          setSpotlightCode(null);
          if (suggestedTitle) setTitle(suggestedTitle);

          // Auto-attach the 1:1 aligned deskewed craft photo underneath/over for instant designer touch-up!
          if (res.alignedReferenceDataUrl) {
            const refImg = new Image();
            refImg.onload = () => {
              setReferenceImage(refImg);
              setRefLayer('under');
              setRefOpacity(0.45);
            };
            refImg.src = res.alignedReferenceDataUrl;
          } else {
            setReferenceImage(null);
            setRefOpacity(0);
          }

          onTrackEvent?.('bead_photo_reconstruct', {
            brand,
            width: res.width,
            height: res.height,
            beads: res.beadCount,
            colors: res.colorCount,
          });
          emitStudioToast(
            isZh
              ? `已反推 ${res.width}×${res.height} 图纸，并自动垫入 1:1 对齐参考底图方便精修`
              : `Reconstructed ${res.width}×${res.height} pattern with 1:1 aligned reference underlay`,
            'success'
          );
        }}
      />
      <ExportToast />
    </div>
  );
}
