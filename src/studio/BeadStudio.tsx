import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Download,
  Eraser,
  Eye,
  FileCode2,
  FileDown,
  FileJson,
  Flame,
  FlipHorizontal2,
  FolderOpen,
  Grid3X3,
  Hand,
  ImagePlus,
  Layers,
  Link2,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Moon,
  MoreHorizontal,
  PaintBucket,
  Palette,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Pipette,
  Play,
  Plus,
  Redo2,
  Replace,
  Ruler,
  ShieldPlus,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  getClearBead,
  getFilteredColors,
  getMixedBrandColors,
  getPalette,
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
import {
  computeBoardGrid,
  computePatternSignature,
  computePlayStats,
  computeRunLengthBadges,
  getColorIndicesInSlice,
} from '../core/play-mode';
import {
  exportPatternPng,
  renderPatternPngDataUrl,
  shareOrSavePatternPng,
} from '../core/export-png';
import { exportPatternSvg } from '../core/export-svg';
import { exportTrueScalePdf } from '../core/export-pdf';
import { emitStudioToast, saveExportFile } from '../core/save-file';
import type { Locale } from '../core/types';
import type { BeadPhotoReconstructResult } from '../core/bead-photo-reconstruct';
import ExportToast from './ExportToast';
import BeadPhotoImporter from './BeadPhotoImporter';
import StudioSettingsPopover from './StudioSettingsPopover';
import ImageTuneDrawer from './ImageTuneDrawer';
import PlayModePanel from './PlayModePanel';
import PatternSwitcherModal, {
  deserializeCodesToCells,
  loadLastDraftPattern,
  loadSavedLocalPatterns,
  persistSavedLocalPatterns,
  saveLastDraftPattern,
  serializeCellsToCodes,
  type SavedLocalPattern,
} from './PatternSwitcherModal';
import { useAnimatedPresence } from './useAnimatedPresence';
import { useSwipeDownToDismiss } from './useSwipeDownToDismiss';
import './motion.css';

type ToolMode = 'pencil' | 'eraser' | 'bucket' | 'eyedropper' | 'replace' | 'pick-bg' | 'pan';
type WorkspaceMode = 'edit' | 'preview' | 'play';
type RightTab = 'palette' | 'bom';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
}

export type StudioTrackEventFn = (
  eventName: string,
  params?: Record<string, string | number | boolean>
) => void;

export interface BeadStudioProps {
  locale: Locale;
  libraryPatterns?: FuseBeadPattern[];
  /** Optional default pattern slug when embedded */
  defaultPatternSlug?: string;
  /** Fill parent flex viewport edge-to-edge (ideal for native mobile/desktop apps) */
  fillViewport?: boolean;
  /** Optional analytics callback (e.g. GA4 on fusebeads.io) */
  onTrackEvent?: StudioTrackEventFn;
}

interface HistorySnapshot {
  width: number;
  height: number;
  cells: Array<BeadColor | null>;
}

const SCREEN_SCALE_KEY = 'fusebeads:screen-scale-factor';

function brandShortLabel(brand: BrandId): string {
  if (brand === 'mard') return 'MARD';
  if (brand === 'artkal') return 'Artkal';
  if (brand === 'hama') return 'Hama';
  return 'Perler';
}

export default function BeadStudio({
  locale,
  libraryPatterns = [],
  defaultPatternSlug,
  fillViewport = false,
  onTrackEvent,
}: BeadStudioProps) {
  const isZh = locale === 'zh';

  // Workspace mode & responsive chrome state
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('edit');
  const [rightTab, setRightTab] = useState<RightTab>('palette');
  const [desktopRightOpen, setDesktopRightOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showImportMenu, setShowImportMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showMoreToolsMenu, setShowMoreToolsMenu] = useState(false);
  const [showPatternSwitcher, setShowPatternSwitcher] = useState(false);
  const [savedPatterns, setSavedPatterns] = useState<SavedLocalPattern[]>(() =>
    typeof window !== 'undefined' ? loadSavedLocalPatterns() : []
  );
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const draftHydratedRef = useRef(false);

  // Core studio state
  const [title, setTitle] = useState(isZh ? '我的拼豆图纸' : 'My Fuse Bead Pattern');
  const [brand, setBrand] = useState<BrandId>('perler');
  const [mixBrands, setMixBrands] = useState<BrandId[]>([]);
  const [setFilter, setSetFilter] = useState<SetFilter>('full');
  const [width, setWidth] = useState(29);
  const [height, setHeight] = useState(29);
  const [lockAspect] = useState(true);
  const [cells, setCells] = useState<Array<BeadColor | null>>(() =>
    new Array(29 * 29).fill(null)
  );

  // My Colors Stash (persisted per brand in localStorage)
  const [ownedCodes, setOwnedCodes] = useState<Set<string>>(new Set());

  // Image conversion & reference underlay/overlay state
  const [sourceImage, setSourceImage] = useState<HTMLImageElement | null>(null);
  const [referenceImage, setReferenceImage] = useState<HTMLImageElement | null>(null);
  const [refOpacity, setRefOpacity] = useState(0);
  const [refLayer, setRefLayer] = useState<'under' | 'over'>('under');
  const [peekingRef, setPeekingRef] = useState(false);
  const [imageAspect, setImageAspect] = useState(1);
  const [maxColors, setMaxColors] = useState(16);
  const [dither, setDither] = useState(false);
  const [denoise, setDenoise] = useState(true);
  const [pixelExact, setPixelExact] = useState(false);
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);
  const [saturation, setSaturation] = useState(0);
  const [bgRemovalMode, setBgRemovalMode] = useState<BgRemovalMode>('white');
  const [bgColorHex, setBgColorHex] = useState('#FFFFFF');
  const [bgTolerance, setBgTolerance] = useState(28);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [showBeadPhotoModal, setShowBeadPhotoModal] = useState(false);

  // Drawing & view state
  const [tool, setTool] = useState<ToolMode>('pencil');
  const [activeColorCode, setActiveColorCode] = useState<string>(
    getPalette('perler').colors[4]?.code ?? 'P05'
  );
  const [renderMode, setRenderMode] = useState<BeadRenderMode>('grid');
  const [lastPreviewMode, setLastPreviewMode] = useState<BeadRenderMode>('light-melt');
  const [showCodes, setShowCodes] = useState(true);
  const [boardSplit, setBoardSplit] = useState<29 | 52>(29);
  const [showBoardLines, setShowBoardLines] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [realScaleMode, setRealScaleMode] = useState(false);
  const [screenScaleFactor, setScreenScaleFactor] = useState<number>(() => {
    if (typeof window === 'undefined') return 1;
    try {
      const saved = Number(localStorage.getItem(SCREEN_SCALE_KEY));
      if (saved >= 0.7 && saved <= 1.5) return saved;
    } catch {
      // ignore
    }
    return 1;
  });
  const [spotlightCode, setSpotlightCode] = useState<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    y: number;
    bead: BeadColor | null;
  } | null>(null);

  // Play Mode state (board slice, check-off persistence, pan vs tap, wake lock, run badges, lightbox lock)
  const [activeBoardIndex, setActiveBoardIndex] = useState<number | null>(null);
  const [checkedCells, setCheckedCells] = useState<Set<number>>(new Set());
  const [playPanMode, setPlayPanMode] = useState(false);
  const [showRunBadges, setShowRunBadges] = useState(true);
  const [playLocked, setPlayLocked] = useState(false);
  const [lightboxDark, setLightboxDark] = useState(false);
  const [unlockHoldProgress, setUnlockHoldProgress] = useState(0);
  const unlockHoldRafRef = useRef<number | null>(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const wakeLockSupported =
    typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  // Dotpict-style Precision Cursor Mode (zero finger occlusion on small screens)
  const [cursorMode, setCursorMode] = useState(false);
  const [cursorPos, setCursorPos] = useState({ x: 8, y: 8 });
  const cursorPosRef = useRef(cursorPos);
  cursorPosRef.current = cursorPos;
  const cursorTrackpadRef = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
    carryX: number;
    carryY: number;
  } | null>(null);
  const cursorContinuousRef = useRef<'dot' | 'erase' | null>(null);

  // Multi-touch gesture arbitration (50-180ms accidental dot rollback, pinch-zoom, 2/3-finger tap undo/redo)
  const activePointersRef = useRef<
    Map<number, { x: number; y: number; startX: number; startY: number }>
  >(new Map());
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    lastMidX: number;
    lastMidY: number;
  } | null>(null);
  const multiTapRef = useRef<{
    maxPointers: number;
    startTime: number;
    moved: boolean;
  } | null>(null);
  const pendingStrokeRef = useRef<{
    startedAt: number;
    snapshot: HistorySnapshot;
  } | null>(null);

  // Export & DnD state
  const [pdfSize, setPdfSize] = useState<2.6 | 5>(5);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [savingPng, setSavingPng] = useState(false);
  const [mobileSavePreviewUrl, setMobileSavePreviewUrl] = useState<string | null>(null);
  const lastMobileSaveUrlRef = useRef<string | null>(null);
  if (mobileSavePreviewUrl) lastMobileSaveUrlRef.current = mobileSavePreviewUrl;
  const [dragActive, setDragActive] = useState(false);
  const playTrackedRef = useRef(false);

  // Smooth entry/exit presence states for drawers, sheets & popovers
  const mobileDrawerPresence = useAnimatedPresence(mobileDrawerOpen, 260);
  const mobileExportPresence = useAnimatedPresence(Boolean(mobileSavePreviewUrl), 260);
  const importMenuPresence = useAnimatedPresence(showImportMenu, 170);
  const exportMenuPresence = useAnimatedPresence(showExportMenu, 170);
  const moreToolsPresence = useAnimatedPresence(showMoreToolsMenu, 170);

  const closeMobileDrawer = useCallback(() => setMobileDrawerOpen(false), []);
  const closeMobileExport = useCallback(() => setMobileSavePreviewUrl(null), []);
  const mobileDrawerSwipe = useSwipeDownToDismiss({
    open: mobileDrawerOpen,
    onClose: closeMobileDrawer,
    maxViewportWidth: 768,
  });
  const mobileExportSwipe = useSwipeDownToDismiss({
    open: Boolean(mobileSavePreviewUrl),
    onClose: closeMobileExport,
    maxViewportWidth: 640,
  });

  // Undo / Redo history
  const [undoStack, setUndoStack] = useState<HistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState({ w: 0, h: 0 });
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const refFileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const isPaintingRef = useRef(false);
  const strokeSavedRef = useRef(false);
  const playDragTargetRef = useRef<boolean | null>(null);
  const panStartRef = useRef<{ x: number; y: number; sl: number; st: number } | null>(null);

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

  const handleScreenScaleChange = (factor: number) => {
    const clamped = Math.max(0.7, Math.min(1.5, Math.round(factor * 100) / 100));
    setScreenScaleFactor(clamped);
    try {
      localStorage.setItem(SCREEN_SCALE_KEY, String(clamped));
    } catch {
      // ignore
    }
  };

  const fullBrandColors = useMemo(() => getPalette(brand).colors, [brand]);

  const availableColors = useMemo(
    () => getMixedBrandColors(brand, mixBrands, setFilter, undefined, ownedCodes),
    [brand, mixBrands, setFilter, ownedCodes]
  );

  const activeColor = useMemo(() => {
    const inMixed = availableColors.find((c) => c.code === activeColorCode);
    if (inMixed) return inMixed;
    const palette = getPalette(brand);
    return palette.colorMap[activeColorCode] ?? availableColors[0] ?? palette.colors[0];
  }, [brand, activeColorCode, availableColors]);

  const { totalBeads, bom } = useMemo(() => computeBomFromCells(cells), [cells]);
  const stats = useMemo(
    () => computeGridStats(width, height, totalBeads),
    [width, height, totalBeads]
  );

  // Play Mode board grid & signature persistence
  const boardGrid = useMemo(
    () => computeBoardGrid(width, height, boardSplit, cells),
    [width, height, boardSplit, cells]
  );

  const activeBoardSlice = useMemo(() => {
    if (workspaceMode !== 'play' || activeBoardIndex === null) return null;
    return boardGrid.boards[activeBoardIndex] ?? null;
  }, [workspaceMode, activeBoardIndex, boardGrid]);

  // Clamp activeBoardIndex if grid resized
  useEffect(() => {
    if (activeBoardIndex !== null && activeBoardIndex >= boardGrid.totalBoards) {
      setActiveBoardIndex(null);
    }
  }, [activeBoardIndex, boardGrid.totalBoards]);

  const patternSignature = useMemo(
    () => computePatternSignature(width, height, brand, cells),
    [width, height, brand, cells]
  );

  // Restore saved Play Mode progress when pattern changes
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`fusebeads:play:${patternSignature}`);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          setCheckedCells(new Set(arr.filter((n): n is number => typeof n === 'number')));
          return;
        }
      }
    } catch {
      // ignore
    }
    setCheckedCells(new Set());
  }, [patternSignature]);

  const persistCheckedCells = useCallback(
    (next: Set<number>) => {
      setCheckedCells(next);
      try {
        const key = `fusebeads:play:${patternSignature}`;
        if (next.size === 0) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(Array.from(next)));
      } catch {
        // ignore
      }
    },
    [patternSignature]
  );

  const playStats = useMemo(
    () => computePlayStats(width, height, cells, checkedCells, activeBoardSlice),
    [width, height, cells, checkedCells, activeBoardSlice]
  );

  // Clamp cursorPos when grid dimensions change
  useEffect(() => {
    setCursorPos((prev) => ({
      x: Math.max(0, Math.min(width - 1, prev.x)),
      y: Math.max(0, Math.min(height - 1, prev.y)),
    }));
  }, [width, height]);

  const runLengthBadges = useMemo(() => {
    if (workspaceMode !== 'play' || !showRunBadges || !spotlightCode) return [];
    return computeRunLengthBadges(
      width,
      height,
      cells,
      spotlightCode,
      checkedCells,
      activeBoardSlice,
      4
    );
  }, [workspaceMode, showRunBadges, spotlightCode, width, height, cells, checkedCells, activeBoardSlice]);

  // Wake Lock management: auto-request in Play Mode, release when leaving
  const releaseWakeLock = useCallback(async () => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    setWakeLockActive(false);
    if (sentinel && !sentinel.released) {
      try {
        await sentinel.release();
      } catch {
        // ignore
      }
    }
  }, []);

  const requestWakeLock = useCallback(async () => {
    if (!wakeLockSupported) return;
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };
      const sentinel = await nav.wakeLock?.request('screen');
      if (sentinel) {
        wakeLockRef.current = sentinel;
        setWakeLockActive(true);
        sentinel.addEventListener?.('release', () => {
          setWakeLockActive(false);
          wakeLockRef.current = null;
        });
      }
    } catch {
      setWakeLockActive(false);
    }
  }, [wakeLockSupported]);

  const toggleWakeLock = useCallback(() => {
    if (wakeLockActive) void releaseWakeLock();
    else void requestWakeLock();
  }, [wakeLockActive, releaseWakeLock, requestWakeLock]);

  useEffect(() => {
    if (workspaceMode === 'play') {
      void requestWakeLock();
    } else {
      setPlayLocked(false);
      void releaseWakeLock();
    }
    return () => {
      void releaseWakeLock();
    };
  }, [workspaceMode, requestWakeLock, releaseWakeLock]);

  const cancelUnlockHold = useCallback(() => {
    if (unlockHoldRafRef.current !== null) {
      cancelAnimationFrame(unlockHoldRafRef.current);
      unlockHoldRafRef.current = null;
    }
    setUnlockHoldProgress(0);
  }, []);

  const startUnlockHold = useCallback(() => {
    cancelUnlockHold();
    const start = performance.now();
    const durationMs = 1150;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs);
      setUnlockHoldProgress(p);
      if (p >= 1) {
        unlockHoldRafRef.current = null;
        setUnlockHoldProgress(0);
        setPlayLocked(false);
        emitStudioToast(
          isZh ? '已解除防误触锁屏' : 'Screen lock released',
          'info'
        );
        return;
      }
      unlockHoldRafRef.current = requestAnimationFrame(step);
    };
    unlockHoldRafRef.current = requestAnimationFrame(step);
  }, [cancelUnlockHold, isZh]);

  useEffect(() => {
    return () => {
      if (unlockHoldRafRef.current !== null) cancelAnimationFrame(unlockHoldRafRef.current);
    };
  }, []);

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

  // Load initial pattern once on mount: URL query (?pattern= / ?w=&h=) -> last local draft -> default sample
  useEffect(() => {
    if (typeof window === 'undefined' || draftHydratedRef.current) return;
    draftHydratedRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const slug = params.get('pattern');
    const qBrand = params.get('brand') as BrandId | null;
    const targetBrand: BrandId =
      qBrand && ['perler', 'artkal', 'hama', 'mard'].includes(qBrand)
        ? qBrand
        : 'perler';

    const qW = Number(params.get('w'));
    const qH = Number(params.get('h'));
    if (!slug && Number.isFinite(qW) && Number.isFinite(qH) && qW >= 6 && qH >= 6) {
      const clampedW = Math.max(6, Math.min(104, Math.round(qW)));
      const clampedH = Math.max(6, Math.min(104, Math.round(qH)));
      setBrand(targetBrand);
      setPdfSize(targetBrand === 'mard' ? 2.6 : 5);
      setBoardSplit(targetBrand === 'mard' ? 52 : 29);
      setWidth(clampedW);
      setHeight(clampedH);
      setCells(new Array(clampedW * clampedH).fill(null));
      setTitle(
        isZh
          ? `${clampedW}×${clampedH} 自定义拼豆画布`
          : `${clampedW}×${clampedH} Custom Bead Canvas`
      );
      return;
    }

    // Restore last in-progress local draft if no explicit URL pattern was requested
    if (!slug) {
      const lastDraft = loadLastDraftPattern();
      if (lastDraft && lastDraft.totalBeads > 0) {
        const restoredCells = deserializeCodesToCells(
          lastDraft.codes,
          lastDraft.width,
          lastDraft.height,
          lastDraft.brand
        );
        setBrand(lastDraft.brand);
        setMixBrands(lastDraft.mixBrands ?? []);
        setPdfSize(lastDraft.brand === 'mard' ? 2.6 : 5);
        setBoardSplit(lastDraft.brand === 'mard' ? 52 : 29);
        setTitle(lastDraft.title);
        setWidth(lastDraft.width);
        setHeight(lastDraft.height);
        setCells(restoredCells);
        if (lastDraft.id && !lastDraft.id.startsWith('draft')) {
          setActiveSavedId(lastDraft.id);
        }
        const firstBead = restoredCells.find(Boolean);
        if (firstBead) setActiveColorCode(firstBead.code);
        return;
      }
    }

    const effectiveSlug = slug || defaultPatternSlug;
    const chosen =
      (effectiveSlug ? libraryPatterns.find((p) => p.slug === effectiveSlug) : libraryPatterns[0]) ??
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

  // Debounced auto-save of the current canvas into private app storage so progress survives app restarts
  useEffect(() => {
    if (typeof window === 'undefined' || !draftHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      const total = cells.reduce((acc, c) => acc + (c ? 1 : 0), 0);
      if (total === 0) return;
      saveLastDraftPattern({
        id: activeSavedId || 'draft-current',
        title,
        width,
        height,
        brand,
        mixBrands: mixBrands.length > 0 ? mixBrands : undefined,
        codes: serializeCellsToCodes(cells, brand),
        totalBeads: total,
        updatedAt: Date.now(),
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [title, width, height, brand, mixBrands, cells, activeSavedId]);

  // Re-run image conversion whenever sourceImage or conversion parameters change
  useEffect(() => {
    if (!sourceImage) return;
    const nextCells = convertImageToBeads(sourceImage, {
      targetWidth: width,
      targetHeight: height,
      brand,
      mixBrands,
      setFilter,
      ownedCodes,
      maxColors,
      dither,
      denoise,
      pixelExact,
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
    mixBrands,
    setFilter,
    ownedCodes,
    maxColors,
    dither,
    denoise,
    pixelExact,
    brightness,
    contrast,
    saturation,
    bgRemovalMode,
    bgColorHex,
    bgTolerance,
  ]);

  const applyLoadedImage = useCallback(
    (img: HTMLImageElement, fileTitle: string) => {
      const aspect = img.width / Math.max(1, img.height);
      const isNativeSprite =
        img.width >= 6 && img.width <= 64 && img.height >= 6 && img.height <= 64;
      setImageAspect(aspect);
      setSourceImage(img);
      setReferenceImage(img);
      setRefOpacity(0);
      setTitle(fileTitle);
      setBrightness(0);
      setContrast(0);
      setSaturation(0);
      setUrlError(null);
      setWorkspaceMode('edit');
      setRenderMode('grid');
      setPixelExact(isNativeSprite);

      if (isNativeSprite) {
        setWidth(img.width);
        setHeight(img.height);
        setDither(false);
        setDenoise(false);
        setMaxColors(0);
        emitStudioToast(
          isZh
            ? `检测到 ${img.width}×${img.height} 原像素图，已自动开启 1:1 无损转色号模式`
            : `Detected ${img.width}×${img.height} pixel sprite — enabled 1:1 lossless mode`,
          'info'
        );
      } else {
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
      }
      setUndoStack([]);
      setRedoStack([]);
      onTrackEvent?.('upload_image', {
        brand,
        locale,
        sprite_mode: isNativeSprite,
      });
    },
    [brand, locale, isZh, onTrackEvent]
  );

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
      const name =
        trimmed.split('/').pop()?.split('?')[0]?.replace(/\.[^.]+$/, '') || 'web-image';
      applyLoadedImage(img, name);
      setShowImportMenu(false);
      setImageUrlInput('');
    };
    img.onerror = () => {
      setUrlError(
        isZh
          ? '无法跨域读取该图片链接，请右键复制图片后直接 Ctrl/Cmd+V 粘贴到页面。'
          : 'This URL blocks cross-origin loading. Copy the image and press Ctrl/Cmd+V instead.'
      );
    };
    img.src = trimmed;
  };

  // Paste image directly from clipboard (Ctrl+V / Cmd+V)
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

  // Safety net: always clear file-drop overlay if drag cancels or finishes anywhere in the window
  useEffect(() => {
    if (!dragActive) return;
    const clearDrag = () => setDragActive(false);
    window.addEventListener('dragend', clearDrag);
    window.addEventListener('drop', clearDrag);
    window.addEventListener('blur', clearDrag);
    return () => {
      window.removeEventListener('dragend', clearDrag);
      window.removeEventListener('drop', clearDrag);
      window.removeEventListener('blur', clearDrag);
    };
  }, [dragActive]);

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

  // Lock body scroll & optionally trigger native fullscreen for true edge-to-edge immersive crafting
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (!fullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [fullscreen]);

  const toggleFullscreen = useCallback(() => {
    setFullscreen((prev) => {
      const next = !prev;
      onTrackEvent?.('toggle_fullscreen', {
        enabled: next,
        mode: workspaceMode,
      });
      return next;
    });
  }, [onTrackEvent, workspaceMode]);

  // Keyboard shortcuts (B/E/G/I/R/H + Undo/Redo + Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowImportMenu(false);
        setShowExportMenu(false);
        setShowMoreToolsMenu(false);
        setShowSettingsModal(false);
        setShowPatternSwitcher(false);
        setMobileDrawerOpen(false);
        if (fullscreen) setFullscreen(false);
        return;
      }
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
      else if (key === 'h') setTool('pan');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, fullscreen]);

  const switchWorkspaceMode = (next: WorkspaceMode) => {
    setWorkspaceMode(next);
    setShowImportMenu(false);
    setShowExportMenu(false);
    setShowMoreToolsMenu(false);
    if (next !== 'edit') setCursorMode(false);
    if (next === 'edit') {
      setRenderMode('grid');
      setActiveBoardIndex(null);
    } else if (next === 'preview') {
      setRenderMode(lastPreviewMode === 'grid' ? 'light-melt' : lastPreviewMode);
      setActiveBoardIndex(null);
    } else if (next === 'play') {
      setSourceImage(null);
      setRenderMode('grid');
      setShowCodes(true);
      onTrackEvent?.('enter_play_mode', { brand, width, height, beads: totalBeads });
    }
  };

  // Switch brand while preserving hand-drawn / forked canvas via CIEDE2000 remap
  const handleBrandChange = (nextBrand: BrandId) => {
    if (nextBrand === brand) return;
    const nextMix = mixBrands.filter((b) => b !== nextBrand);
    const nextColors = getMixedBrandColors(
      nextBrand,
      nextMix,
      setFilter === 'stash' ? 'full' : setFilter
    );
    setBrand(nextBrand);
    setMixBrands(nextMix);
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
    onTrackEvent?.('switch_brand', {
      brand: nextBrand,
      mixed_count: nextMix.length,
    });
  };

  const handleToggleMixBrand = (extraBrand: BrandId) => {
    if (extraBrand === brand) return;
    const exists = mixBrands.includes(extraBrand);
    const nextMix = exists
      ? mixBrands.filter((b) => b !== extraBrand)
      : [...mixBrands, extraBrand];
    setMixBrands(nextMix);
    onTrackEvent?.('toggle_mix_brand', {
      primary: brand,
      extra: extraBrand,
      enabled: !exists,
    });
    emitStudioToast(
      !exists
        ? isZh
          ? `已开启多品牌混拼：${brandShortLabel(brand)} + ${brandShortLabel(extraBrand)}`
          : `Multi-brand mix enabled: ${brandShortLabel(brand)} + ${brandShortLabel(extraBrand)}`
        : isZh
          ? `已取消混拼 ${brandShortLabel(extraBrand)}`
          : `Removed ${brandShortLabel(extraBrand)} from mix`,
      'info'
    );
  };

  const handleTogglePixelExact = (enabled: boolean) => {
    setPixelExact(enabled);
    if (enabled && sourceImage && sourceImage.width <= 104 && sourceImage.height <= 104) {
      setWidth(sourceImage.width);
      setHeight(sourceImage.height);
      setDither(false);
      setDenoise(false);
    }
    onTrackEvent?.('toggle_pixel_exact', { enabled });
  };

  const handleLoadLibraryPattern = (p: FuseBeadPattern) => {
    setSourceImage(null);
    setReferenceImage(null);
    setRefOpacity(0);
    pushHistory(width, height, cells);
    const resolved = resolvePatternForBrand(p, brand);
    setActiveSavedId(null);
    setTitle(p.title[locale]);
    setWidth(p.width);
    setHeight(p.height);
    setCells(resolved.cells);
    setSpotlightCode(null);
    setActiveBoardIndex(null);
    if (resolved.bom[0]) setActiveColorCode(resolved.bom[0].color.code);
    setShowImportMenu(false);
  };

  const handleSavePatternLocally = useCallback(
    (customTitle?: string, asNewCopy = false) => {
      const nextTitle = (customTitle ?? title).trim() || (isZh ? '我的拼豆图纸' : 'My Fuse Bead Pattern');
      const now = Date.now();
      const targetId =
        !asNewCopy && activeSavedId && savedPatterns.some((p) => p.id === activeSavedId)
          ? activeSavedId
          : `local-${now}`;
      const record: SavedLocalPattern = {
        id: targetId,
        title: nextTitle,
        width,
        height,
        brand,
        mixBrands: mixBrands.length > 0 ? mixBrands : undefined,
        codes: serializeCellsToCodes(cells, brand),
        totalBeads: cells.reduce((acc, c) => acc + (c ? 1 : 0), 0),
        updatedAt: now,
      };
      const nextList = [record, ...savedPatterns.filter((p) => p.id !== targetId)];
      if (persistSavedLocalPatterns(nextList)) {
        setSavedPatterns(nextList);
        setActiveSavedId(targetId);
        setTitle(nextTitle);
        emitStudioToast(
          isZh ? `已保存到「我的图纸」：${nextTitle}` : `Saved to My Patterns: ${nextTitle}`,
          'success'
        );
      } else {
        emitStudioToast(
          isZh ? '本地存储空间不足，请先清理旧图纸' : 'Local storage full — please remove old patterns',
          'error'
        );
      }
    },
    [title, isZh, activeSavedId, savedPatterns, width, height, brand, mixBrands, cells]
  );

  const handleSelectSavedPattern = (p: SavedLocalPattern) => {
    setSourceImage(null);
    setReferenceImage(null);
    setRefOpacity(0);
    pushHistory(width, height, cells);
    setBrand(p.brand);
    setMixBrands(p.mixBrands ?? []);
    setTitle(p.title);
    setWidth(p.width);
    setHeight(p.height);
    const nextCells = deserializeCodesToCells(p.codes, p.width, p.height, p.brand);
    setCells(nextCells);
    setActiveSavedId(p.id);
    setSpotlightCode(null);
    setActiveBoardIndex(null);
    const firstBead = nextCells.find(Boolean);
    if (firstBead) setActiveColorCode(firstBead.code);
    emitStudioToast(
      isZh ? `已切换图纸：${p.title}` : `Switched to: ${p.title}`,
      'info'
    );
  };

  const handleDeleteSavedPattern = (id: string) => {
    const nextList = savedPatterns.filter((p) => p.id !== id);
    persistSavedLocalPatterns(nextList);
    setSavedPatterns(nextList);
    if (activeSavedId === id) setActiveSavedId(null);
    emitStudioToast(isZh ? '已删除图纸' : 'Pattern deleted', 'info');
  };

  const handleBlankCanvas = (w: number, h: number) => {
    setSourceImage(null);
    setActiveSavedId(null);
    pushHistory(width, height, cells);
    setWidth(w);
    setHeight(h);
    setCells(new Array(w * h).fill(null));
    setSpotlightCode(null);
    setActiveBoardIndex(null);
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

  const handleToggleClearOutline = () => {
    setSourceImage(null);
    pushHistory(width, height, cells);
    if (hasClearBeads) {
      setCells((prev) => prev.map((c) => (c?.isClear ? null : c)));
      return;
    }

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
    setCells((prev) => prev.map((c) => (c && c.code === fromCode ? activeColor : c)));
    if (spotlightCode === fromCode) setSpotlightCode(activeColor.code);
  };

  const handleToggleColorDone = (code: string, markDone: boolean) => {
    const indices = getColorIndicesInSlice(width, height, cells, code, activeBoardSlice);
    const next = new Set(checkedCells);
    for (const idx of indices) {
      if (markDone) next.add(idx);
      else next.delete(idx);
    }
    persistCheckedCells(next);
  };

  // Track canvas stage size so canvas always scales generously to fill the larger stage!
  useEffect(() => {
    const el = canvasContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => setContainerSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fullscreen, desktopRightOpen, workspaceMode]);

  // Visible region (full grid or single board slice in Play Mode)
  const viewX0 = activeBoardSlice ? activeBoardSlice.x0 : 0;
  const viewY0 = activeBoardSlice ? activeBoardSlice.y0 : 0;
  const viewW = activeBoardSlice ? activeBoardSlice.width : width;
  const viewH = activeBoardSlice ? activeBoardSlice.height : height;

  const baseCell = useMemo(() => {
    const maxDim = Math.max(viewW, viewH);
    let ideal = 16;
    if (maxDim <= 18) ideal = 34;
    else if (maxDim <= 30) ideal = 26;
    else if (maxDim <= 54) ideal = 18;

    if (containerSize.w > 0) {
      const availW = Math.max(180, containerSize.w - 18 - 26);
      const availH =
        containerSize.h > 140
          ? Math.max(180, containerSize.h - 56 - 26)
          : availW;
      const fitW = Math.floor(availW / Math.max(1, viewW));
      const fitH = Math.floor(availH / Math.max(1, viewH));
      return Math.max(7, Math.min(ideal, fitW, fitH));
    }
    return ideal;
  }, [viewW, viewH, containerSize]);

  // True physical scale (96 CSS px = 25.4mm) multiplied by optional user 50mm ruler calibration
  const realScaleCellPx = useMemo(
    () => ((pdfSize * 96) / 25.4) * screenScaleFactor,
    [pdfSize, screenScaleFactor]
  );

  const cellSize = realScaleMode
    ? realScaleCellPx
    : Math.max(5, Math.round(baseCell * zoom));
  const ruler = realScaleMode ? 0 : 24;

  const handleFitToContainer = useCallback(() => {
    const container = canvasContainerRef.current;
    if (!container) {
      setRealScaleMode(false);
      setZoom(1);
      return;
    }
    const availW = Math.max(200, container.clientWidth - 40 - 24);
    const availH = Math.max(200, container.clientHeight - 76 - 24);
    const fitCell = Math.min(availW / Math.max(1, viewW), availH / Math.max(1, viewH));
    const targetZoom = Math.max(
      0.25,
      Math.min(2.5, Math.round((fitCell / Math.max(1, baseCell)) * 100) / 100)
    );
    setRealScaleMode(false);
    setZoom(targetZoom);
  }, [viewW, viewH, baseCell]);

  // Render Studio Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const logicalW = ruler + viewW * cellSize + 4;
    const logicalH = ruler + viewH * cellSize + 4;

    canvas.width = logicalW * dpr;
    canvas.height = logicalH * dpr;
    canvas.style.width = `${logicalW}px`;
    canvas.style.height = `${logicalH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isDarkLightbox = workspaceMode === 'play' && lightboxDark;
    ctx.fillStyle = isDarkLightbox ? '#09090B' : '#FAFAF9';
    ctx.fillRect(0, 0, logicalW, logicalH);

    // Coordinate numbers (shows global 1-based bead coordinates even when sliced to a single board!)
    if (ruler > 0) {
      ctx.fillStyle = isDarkLightbox ? '#A1A1AA' : '#71717A';
      ctx.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let lx = 0; lx < viewW; lx++) {
        const gx = viewX0 + lx;
        if (lx === 0 || (gx + 1) % 5 === 0 || lx === viewW - 1) {
          ctx.fillText(String(gx + 1), ruler + lx * cellSize + cellSize / 2, ruler / 2);
        }
      }
      for (let ly = 0; ly < viewH; ly++) {
        const gy = viewY0 + ly;
        if (ly === 0 || (gy + 1) % 5 === 0 || ly === viewH - 1) {
          ctx.fillText(String(gy + 1), ruler / 2, ruler + ly * cellSize + cellSize / 2);
        }
      }
    }

    ctx.fillStyle = isDarkLightbox
      ? '#111114'
      : renderMode === 'grid'
        ? '#FFFFFF'
        : '#F4F4F5';
    ctx.fillRect(ruler, ruler, viewW * cellSize, viewH * cellSize);

    const allowRef = workspaceMode !== 'play' && Boolean(referenceImage);
    const showUnderlay = allowRef && refLayer === 'under' && !peekingRef && refOpacity > 0;
    const showOverlay = allowRef && (peekingRef || (refLayer === 'over' && refOpacity > 0));

    if (showUnderlay && referenceImage) {
      ctx.save();
      ctx.globalAlpha = refOpacity;
      ctx.drawImage(referenceImage, ruler, ruler, viewW * cellSize, viewH * cellSize);
      ctx.restore();
    }

    // Draw beads in visible slice
    for (let ly = 0; ly < viewH; ly++) {
      const gy = viewY0 + ly;
      for (let lx = 0; lx < viewW; lx++) {
        const gx = viewX0 + lx;
        const idx = gy * width + gx;
        const bead = cells[idx];
        const px = ruler + lx * cellSize;
        const py = ruler + ly * cellSize;

        if (!bead) {
          if (renderMode === 'grid') {
            if (showUnderlay) {
              ctx.strokeStyle = 'rgba(24,24,27,0.16)';
              ctx.lineWidth = 0.5;
              ctx.strokeRect(px + 0.25, py + 0.25, cellSize - 0.5, cellSize - 0.5);
            } else {
              ctx.fillStyle = isDarkLightbox
                ? (gx + gy) % 2 === 0
                  ? '#111114'
                  : '#18181B'
                : (gx + gy) % 2 === 0
                  ? '#FFFFFF'
                  : '#F4F4F5';
              ctx.fillRect(px, py, cellSize, cellSize);
            }
          }
          continue;
        }

        const isChecked = workspaceMode === 'play' && checkedCells.has(idx);
        const dimmed = spotlightCode !== null && bead.code !== spotlightCode;
        ctx.save();
        if (dimmed) ctx.globalAlpha = 0.14;
        else if (isChecked) ctx.globalAlpha = 0.38;

        drawBeadCell(
          ctx,
          bead,
          px,
          py,
          cellSize,
          renderMode,
          showCodes && !isChecked,
          spotlightCode === bead.code,
          renderMode === 'flat-melt' ? getNeighbors(cells, gx, gy, width, height) : undefined
        );
        ctx.restore();

        // Crisp Play Mode completion checkmark overlay
        if (isChecked) {
          ctx.save();
          ctx.fillStyle = 'rgba(16, 185, 129, 0.28)';
          ctx.fillRect(px, py, cellSize, cellSize);
          if (cellSize >= 10) {
            ctx.strokeStyle = '#065F46';
            ctx.lineWidth = Math.max(1.5, cellSize * 0.12);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(px + cellSize * 0.24, py + cellSize * 0.52);
            ctx.lineTo(px + cellSize * 0.43, py + cellSize * 0.72);
            ctx.lineTo(px + cellSize * 0.76, py + cellSize * 0.30);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }

    if (showOverlay && referenceImage) {
      ctx.save();
      ctx.globalAlpha = peekingRef ? 0.85 : refOpacity;
      ctx.drawImage(referenceImage, ruler, ruler, viewW * cellSize, viewH * cellSize);
      ctx.restore();
    }

    // 5-cell & Pegboard divider lines
    if (showBoardLines) {
      for (let lx = 1; lx < viewW; lx++) {
        const gx = viewX0 + lx;
        if (gx % boardSplit === 0) {
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 3]);
        } else if (gx % 5 === 0 && renderMode === 'grid') {
          ctx.strokeStyle = 'rgba(24,24,27,0.22)';
          ctx.lineWidth = 1;
          ctx.setLineDash([]);
        } else continue;

        ctx.beginPath();
        ctx.moveTo(ruler + lx * cellSize, ruler);
        ctx.lineTo(ruler + lx * cellSize, ruler + viewH * cellSize);
        ctx.stroke();
      }

      for (let ly = 1; ly < viewH; ly++) {
        const gy = viewY0 + ly;
        if (gy % boardSplit === 0) {
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 3]);
        } else if (gy % 5 === 0 && renderMode === 'grid') {
          ctx.strokeStyle = 'rgba(24,24,27,0.22)';
          ctx.lineWidth = 1;
          ctx.setLineDash([]);
        } else continue;

        ctx.beginPath();
        ctx.moveTo(ruler, ruler + ly * cellSize);
        ctx.lineTo(ruler + viewW * cellSize, ruler + ly * cellSize);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    ctx.strokeStyle = isDarkLightbox ? '#3F3F46' : '#27272A';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(ruler, ruler, viewW * cellSize, viewH * cellSize);

    // Play Mode Run-Length Count Badges (e.g. "6" centered over contiguous 4+ spotlight runs)
    if (workspaceMode === 'play' && showRunBadges && runLengthBadges.length > 0 && cellSize >= 10) {
      ctx.save();
      for (const b of runLengthBadges) {
        // Subtle span outline along the contiguous run
        const rx = ruler + b.startX * cellSize;
        const ry = ruler + b.startY * cellSize;
        const rw = (b.axis === 'h' ? b.length : 1) * cellSize;
        const rh = (b.axis === 'v' ? b.length : 1) * cellSize;
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.75)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(rx + 0.75, ry + 0.75, rw - 1.5, rh - 1.5);

        // High-contrast floating count pill centered on the run
        const cx = ruler + b.centerX * cellSize;
        const cy = ruler + b.centerY * cellSize;
        const label = String(b.length);
        const fontSize = Math.max(9.5, Math.min(13, Math.round(cellSize * 0.56)));
        ctx.font = `800 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
        const textW = ctx.measureText(label).width;
        const pillW = Math.max(fontSize + 7, textW + 9);
        const pillH = fontSize + 5;

        ctx.fillStyle = '#18181B';
        ctx.beginPath();
        ctx.roundRect(cx - pillW / 2, cy - pillH / 2, pillW, pillH, pillH / 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.25;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, cx, cy + 0.5);
      }
      ctx.restore();
    }

    // Dotpict-style Precision Cursor Reticle (zero finger occlusion in Edit Mode)
    if (workspaceMode === 'edit' && cursorMode) {
      const lx = cursorPos.x - viewX0;
      const ly = cursorPos.y - viewY0;
      if (lx >= 0 && lx < viewW && ly >= 0 && ly < viewH) {
        const px = ruler + lx * cellSize;
        const py = ruler + ly * cellSize;
        ctx.save();
        // Faint row & column guide rails
        ctx.fillStyle = 'rgba(225, 29, 72, 0.08)';
        ctx.fillRect(ruler, py, viewW * cellSize, cellSize);
        ctx.fillRect(px, ruler, cellSize, viewH * cellSize);

        // Double-ring high-contrast reticle box around target cell
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3.5;
        ctx.strokeRect(px - 1, py - 1, cellSize + 2, cellSize + 2);
        ctx.strokeStyle = '#E11D48';
        ctx.lineWidth = 2;
        ctx.strokeRect(px - 1, py - 1, cellSize + 2, cellSize + 2);

        // Floating coordinate tag above (or below if on top row)
        const tag = `${cursorPos.x + 1},${cursorPos.y + 1}`;
        ctx.font = '700 9.5px "JetBrains Mono", ui-monospace, monospace';
        const tw = ctx.measureText(tag).width + 8;
        const th = 15;
        const tx = Math.max(ruler, Math.min(logicalW - tw - 2, px + cellSize / 2 - tw / 2));
        const ty = py - th - 4 >= 2 ? py - th - 4 : py + cellSize + 4;
        ctx.fillStyle = '#E11D48';
        ctx.beginPath();
        ctx.roundRect(tx, ty, tw, th, 4);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, tx + tw / 2, ty + th / 2 + 0.5);
        ctx.restore();
      }
    }
  }, [
    cells,
    width,
    height,
    viewX0,
    viewY0,
    viewW,
    viewH,
    cellSize,
    ruler,
    renderMode,
    showCodes,
    showBoardLines,
    boardSplit,
    spotlightCode,
    referenceImage,
    refOpacity,
    refLayer,
    peekingRef,
    workspaceMode,
    checkedCells,
    lightboxDark,
    showRunBadges,
    runLengthBadges,
    cursorMode,
    cursorPos,
  ]);

  const getCellFromPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const lx = Math.floor((clientX - rect.left - ruler) / cellSize);
    const ly = Math.floor((clientY - rect.top - ruler) / cellSize);
    if (lx < 0 || ly < 0 || lx >= viewW || ly >= viewH) return null;
    const gx = viewX0 + lx;
    const gy = viewY0 + ly;
    return { x: gx, y: gy, idx: gy * width + gx };
  };

  const applyToolAt = (x: number, y: number, isInitialClick: boolean) => {
    const idx = y * width + x;

    // Play Mode: tap or drag to check/uncheck beads
    if (workspaceMode === 'play') {
      const bead = cells[idx];
      if (!bead) return;
      if (spotlightCode && bead.code !== spotlightCode) return;
      if (isInitialClick) {
        playDragTargetRef.current = !checkedCells.has(idx);
      }
      const target = playDragTargetRef.current;
      if (target === null) return;
      if (checkedCells.has(idx) === target) return;
      const next = new Set(checkedCells);
      if (target) next.add(idx);
      else next.delete(idx);
      persistCheckedCells(next);
      if (target && !playTrackedRef.current) {
        playTrackedRef.current = true;
        onTrackEvent?.('play_first_check', { brand, total_beads: totalBeads });
      }
      return;
    }

    if (tool === 'pick-bg') {
      let pickedHex: string | null = null;
      if (sourceImage) {
        const tmp = document.createElement('canvas');
        tmp.width = width;
        tmp.height = height;
        const tctx = tmp.getContext('2d', { willReadFrequently: true });
        if (tctx) {
          if (pixelExact) {
            tctx.imageSmoothingEnabled = false;
          } else {
            tctx.imageSmoothingEnabled = true;
            tctx.imageSmoothingQuality = 'high';
          }
          tctx.drawImage(sourceImage, 0, 0, width, height);
          const px = tctx.getImageData(x, y, 1, 1).data;
          const toHex = (n: number) => n.toString(16).padStart(2, '0');
          pickedHex = `#${toHex(px[0])}${toHex(px[1])}${toHex(px[2])}`;
        }
      }
      if (!pickedHex) {
        const picked = cells[idx];
        if (picked) pickedHex = picked.hex;
      }
      if (pickedHex) {
        setBgColorHex(pickedHex);
        setBgRemovalMode('custom');
        emitStudioToast(
          isZh ? `已吸取背景色 ${pickedHex.toUpperCase()}` : `Picked bg color ${pickedHex.toUpperCase()}`,
          'info'
        );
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

  const applyCursorAction = useCallback(
    (action: 'dot' | 'erase' | 'pick', isInitial: boolean) => {
      const { x, y } = cursorPosRef.current;
      const idx = y * width + x;
      if (idx < 0 || idx >= cells.length) return;

      if (action === 'pick') {
        const picked = cells[idx];
        if (picked) {
          setActiveColorCode(picked.code);
          emitStudioToast(
            isZh ? `已吸取 ${picked.code} ${picked.name[locale]}` : `Picked ${picked.code}`,
            'info'
          );
        }
        return;
      }

      if (sourceImage) setSourceImage(null);

      if (action === 'dot' && isInitial && (tool === 'bucket' || tool === 'replace')) {
        applyToolAt(x, y, true);
        return;
      }

      const nextVal = action === 'dot' ? activeColor : null;
      if (cells[idx]?.code === nextVal?.code) return;
      if (isInitial || !strokeSavedRef.current) {
        pushHistory(width, height, cells);
        strokeSavedRef.current = true;
      }
      setCells((prev) => {
        const copy = prev.slice();
        copy[idx] = nextVal;
        return copy;
      });
    },
    [width, cells, sourceImage, tool, activeColor, pushHistory, isZh, locale]
  );

  const isPanActive =
    (workspaceMode === 'play' && playPanMode) ||
    (workspaceMode !== 'play' && !cursorMode && tool === 'pan');

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // Locked lightbox mode in Play Mode blocks all canvas taps/pans/pinches cleanly
    if (workspaceMode === 'play' && playLocked) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
    });

    const pointerCount = activePointersRef.current.size;

    // Multi-touch gesture arbitration (pinch-zoom + 2-finger pan + accidental dot rollback + 2/3-finger tap undo/redo)
    if (pointerCount >= 2) {
      isPaintingRef.current = false;
      panStartRef.current = null;
      cursorTrackpadRef.current = null;

      // Rollback any accidental 1st-finger bead stroke started within the last 180ms!
      const pending = pendingStrokeRef.current;
      if (pending && performance.now() - pending.startedAt <= 180) {
        pendingStrokeRef.current = null;
        strokeSavedRef.current = false;
        setWidth(pending.snapshot.width);
        setHeight(pending.snapshot.height);
        setCells(pending.snapshot.cells);
        setUndoStack((u) => (u.length > 0 ? u.slice(0, -1) : u));
      }

      if (!multiTapRef.current) {
        multiTapRef.current = {
          maxPointers: pointerCount,
          startTime: performance.now(),
          moved: false,
        };
      } else {
        multiTapRef.current.maxPointers = Math.max(
          multiTapRef.current.maxPointers,
          pointerCount
        );
      }

      if (pointerCount === 2) {
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        pinchRef.current = {
          startDist: Math.max(10, dist),
          startZoom: zoom,
          lastMidX: (pts[0].x + pts[1].x) / 2,
          lastMidY: (pts[0].y + pts[1].y) / 2,
        };
      }
      return;
    }

    // Single-finger Dotpict Precision Cursor trackpad movement (never paints under finger!)
    if (workspaceMode === 'edit' && cursorMode) {
      cursorTrackpadRef.current = {
        pointerId: e.pointerId,
        lastX: e.clientX,
        lastY: e.clientY,
        carryX: 0,
        carryY: 0,
      };
      return;
    }

    if (isPanActive) {
      const el = canvasContainerRef.current;
      if (el) {
        panStartRef.current = {
          x: e.clientX,
          y: e.clientY,
          sl: el.scrollLeft,
          st: el.scrollTop,
        };
      }
      return;
    }
    if (workspaceMode === 'preview') return;

    isPaintingRef.current = true;
    strokeSavedRef.current = false;
    playDragTargetRef.current = null;
    pendingStrokeRef.current =
      workspaceMode === 'edit'
        ? {
            startedAt: performance.now(),
            snapshot: { width, height, cells: cells.slice() },
          }
        : null;
    const hit = getCellFromPointer(e.clientX, e.clientY);
    if (hit) applyToolAt(hit.x, hit.y, true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (workspaceMode === 'play' && playLocked) return;

    const tracked = activePointersRef.current.get(e.pointerId);
    if (tracked) {
      tracked.x = e.clientX;
      tracked.y = e.clientY;
      if (
        multiTapRef.current &&
        Math.hypot(e.clientX - tracked.startX, e.clientY - tracked.startY) > 12
      ) {
        multiTapRef.current.moved = true;
      }
    }

    // Active 2-finger pinch-zoom & smooth pan
    if (activePointersRef.current.size >= 2 && pinchRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;

      const ratio = dist / pinchRef.current.startDist;
      if (Math.abs(ratio - 1) > 0.04) {
        const nextZoom = Math.max(
          0.35,
          Math.min(2.5, Math.round(pinchRef.current.startZoom * ratio * 100) / 100)
        );
        setRealScaleMode(false);
        setZoom(nextZoom);
      }

      const el = canvasContainerRef.current;
      if (el) {
        el.scrollLeft -= midX - pinchRef.current.lastMidX;
        el.scrollTop -= midY - pinchRef.current.lastMidY;
      }
      pinchRef.current.lastMidX = midX;
      pinchRef.current.lastMidY = midY;
      return;
    }

    // Precision Cursor single-finger trackpad slide
    if (
      workspaceMode === 'edit' &&
      cursorMode &&
      cursorTrackpadRef.current?.pointerId === e.pointerId
    ) {
      const tp = cursorTrackpadRef.current;
      const stepPx = Math.max(14, Math.min(28, cellSize));
      tp.carryX += e.clientX - tp.lastX;
      tp.carryY += e.clientY - tp.lastY;
      tp.lastX = e.clientX;
      tp.lastY = e.clientY;

      const dxCells = Math.trunc(tp.carryX / stepPx);
      const dyCells = Math.trunc(tp.carryY / stepPx);
      if (dxCells !== 0 || dyCells !== 0) {
        tp.carryX -= dxCells * stepPx;
        tp.carryY -= dyCells * stepPx;
        const nextX = Math.max(0, Math.min(width - 1, cursorPosRef.current.x + dxCells));
        const nextY = Math.max(0, Math.min(height - 1, cursorPosRef.current.y + dyCells));
        if (nextX !== cursorPosRef.current.x || nextY !== cursorPosRef.current.y) {
          cursorPosRef.current = { x: nextX, y: nextY };
          setCursorPos({ x: nextX, y: nextY });
          if (cursorContinuousRef.current) {
            applyCursorAction(cursorContinuousRef.current, false);
          }
        }
      }
      return;
    }

    if (isPanActive && panStartRef.current) {
      const el = canvasContainerRef.current;
      if (el) {
        el.scrollLeft = panStartRef.current.sl - (e.clientX - panStartRef.current.x);
        el.scrollTop = panStartRef.current.st - (e.clientY - panStartRef.current.y);
      }
      return;
    }

    const hit = getCellFromPointer(e.clientX, e.clientY);
    if (!hit) {
      setHoverInfo(null);
      return;
    }
    setHoverInfo({ x: hit.x + 1, y: hit.y + 1, bead: cells[hit.idx] });
    if (
      isPaintingRef.current &&
      (workspaceMode === 'play' || tool === 'pencil' || tool === 'eraser')
    ) {
      applyToolAt(hit.x, hit.y, false);
    }
  };

  const handlePointerUp = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    if (e) {
      activePointersRef.current.delete(e.pointerId);
      if (cursorTrackpadRef.current?.pointerId === e.pointerId) {
        cursorTrackpadRef.current = null;
      }
    } else {
      activePointersRef.current.clear();
      cursorTrackpadRef.current = null;
    }

    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }

    // Complete 2-finger tap Undo / 3-finger tap Redo when all fingers lift
    if (activePointersRef.current.size === 0 && multiTapRef.current) {
      const mt = multiTapRef.current;
      multiTapRef.current = null;
      const elapsed = performance.now() - mt.startTime;
      if (!mt.moved && elapsed <= 300 && workspaceMode === 'edit') {
        if (mt.maxPointers === 2 && undoStack.length > 0) {
          handleUndo();
          emitStudioToast(isZh ? '双指轻点：已撤销' : '2-finger tap: Undo', 'info');
        } else if (mt.maxPointers >= 3 && redoStack.length > 0) {
          handleRedo();
          emitStudioToast(isZh ? '三指轻点：已重做' : '3-finger tap: Redo', 'info');
        }
      }
    }

    if (activePointersRef.current.size === 0) {
      isPaintingRef.current = false;
      strokeSavedRef.current = false;
      playDragTargetRef.current = null;
      panStartRef.current = null;
      pendingStrokeRef.current = null;
    }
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
    const safeName =
      title
        .toLowerCase()
        .replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, '-')
        .replace(/^-|-$/g, '') || 'pattern';
    const bytes = new TextEncoder().encode(JSON.stringify(payload, null, 2));
    void saveExportFile({
      filename: `${safeName}.fusebeads.io.json`,
      bytes,
      mimeType: 'application/json',
      filterName: 'FuseBeads Project (JSON)',
      extensions: ['json'],
      locale,
    });
    setShowExportMenu(false);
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
            isZh
              ? '文件格式无效，请选择 .fusebeads.io.json 工程文件'
              : 'Invalid project file format',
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

  const handleOpenMobileSaveCard = () => {
    const url = renderPatternPngDataUrl({
      title,
      width,
      height,
      brand,
      mixBrands,
      cells,
      renderMode,
      showCodes,
      boardSplit,
      locale,
    });
    if (url) {
      setMobileSavePreviewUrl(url);
      onTrackEvent?.('quick_save_mobile_png', {
        brand,
        render_mode: renderMode,
        beads: totalBeads,
      });
    }
  };

  const handleShareOrSaveMobilePng = async () => {
    if (savingPng) return;
    setSavingPng(true);
    try {
      // Yield a paint frame so the "Saving..." spinner appears immediately before canvas export
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => window.setTimeout(resolve, 0))
      );
      const res = await shareOrSavePatternPng({
        title,
        width,
        height,
        brand,
        mixBrands,
        cells,
        renderMode,
        showCodes,
        boardSplit,
        locale,
      });
      if (res !== 'failed') {
        onTrackEvent?.('export_pattern', {
          source: 'studio_mobile_card',
          format: 'png',
          brand,
          render_mode: renderMode,
        });
      }
    } finally {
      setSavingPng(false);
    }
  };

  const handleExportPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => window.setTimeout(resolve, 0))
      );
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
      setShowExportMenu(false);
    }
  };

  const toolButtons: Array<{
    id: ToolMode;
    icon: React.ReactNode;
    label: string;
    shortcut: string;
  }> = [
    { id: 'pencil', icon: <Pencil className="h-4 w-4" />, label: isZh ? '画笔' : 'Draw', shortcut: 'B' },
    { id: 'eraser', icon: <Eraser className="h-4 w-4" />, label: isZh ? '橡皮' : 'Erase', shortcut: 'E' },
    { id: 'bucket', icon: <PaintBucket className="h-4 w-4" />, label: isZh ? '填充' : 'Fill', shortcut: 'G' },
    { id: 'replace', icon: <Replace className="h-4 w-4" />, label: isZh ? '换色' : 'Swap', shortcut: 'R' },
    { id: 'eyedropper', icon: <Pipette className="h-4 w-4" />, label: isZh ? '吸管' : 'Pick', shortcut: 'I' },
    { id: 'pan', icon: <Hand className="h-4 w-4" />, label: isZh ? '拖动' : 'Pan', shortcut: 'H' },
  ];

  const modeButtons: Array<{ id: BeadRenderMode; icon: React.ReactNode; label: string }> = [
    { id: 'grid', icon: <Grid3X3 className="h-3.5 w-3.5" />, label: isZh ? '网格' : 'Grid' },
    { id: 'beads', icon: <Sparkles className="h-3.5 w-3.5" />, label: isZh ? '未烫' : 'Raw' },
    { id: 'light-melt', icon: <Flame className="h-3.5 w-3.5 text-amber-500" />, label: isZh ? '轻融' : 'Light' },
    { id: 'medium-melt', icon: <Flame className="h-3.5 w-3.5 text-orange-500" />, label: isZh ? '半融' : 'Medium' },
    { id: 'flat-melt', icon: <Flame className="h-3.5 w-3.5 text-rose-500" />, label: isZh ? '全融' : 'Flat' },
  ];

  const renderModeTip = getRenderModeTip(renderMode, locale);

  // Reusable Right Panel content (shared between Desktop sidebar, Tablet slide-over, and Mobile Bottom Sheet!)
  const renderInspectorBody = () => {
    if (workspaceMode === 'play') {
      return (
        <PlayModePanel
          locale={locale}
          playStats={playStats}
          boardGrid={boardGrid}
          activeBoardIndex={activeBoardIndex}
          boardSplit={boardSplit}
          onSelectBoard={(idx) => setActiveBoardIndex(idx)}
          onToggleBoardSplit={() => setBoardSplit((b) => (b === 29 ? 52 : 29))}
          spotlightCode={spotlightCode}
          onToggleSpotlight={(code) => setSpotlightCode(code)}
          onToggleColorDone={handleToggleColorDone}
          onResetProgress={() => persistCheckedCells(new Set())}
          wakeLockSupported={wakeLockSupported}
          wakeLockActive={wakeLockActive}
          onToggleWakeLock={toggleWakeLock}
          realScaleMode={realScaleMode}
          pdfSize={pdfSize}
          screenScaleFactor={screenScaleFactor}
          onToggleRealScale={() => setRealScaleMode((v) => !v)}
          onChangePdfSize={(mm) => setPdfSize(mm)}
          onChangeScreenScaleFactor={handleScreenScaleChange}
          showRunBadges={showRunBadges}
          onToggleRunBadges={() => setShowRunBadges((v) => !v)}
          playLocked={playLocked}
          onTogglePlayLock={() => {
            setPlayLocked((v) => {
              const next = !v;
              if (next) {
                setMobileDrawerOpen(false);
                emitStudioToast(
                  isZh
                    ? '已开启防误触锁屏（长按底部解锁条 1 秒解锁）'
                    : 'Canvas locked for pegboard tracing (hold bottom bar 1s to unlock)',
                  'info'
                );
              }
              return next;
            });
          }}
          lightboxDark={lightboxDark}
          onToggleLightboxDark={() => setLightboxDark((v) => !v)}
        />
      );
    }

    return (
      <div className="flex h-full flex-col">
        {/* Clean 2-Tab Switcher: Palette vs BOM with smooth sliding pill */}
        <div className="relative mb-3 grid grid-cols-2 rounded-xl bg-zinc-100 p-0.5 text-xs font-bold">
          <span
            aria-hidden="true"
            className="studio-segment-pill pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc((100%-4px)/2)] rounded-lg bg-white shadow-2xs"
            style={{
              transform: `translate3d(${rightTab === 'palette' ? '0%' : '100%'}, 0, 0)`,
            }}
          />
          <button
            type="button"
            onClick={() => setRightTab('palette')}
            className={`relative z-10 rounded-lg py-1.5 transition-colors duration-200 ${
              rightTab === 'palette'
                ? 'text-zinc-900'
                : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            {isZh ? '色板选色' : 'Palette'}
          </button>
          <button
            type="button"
            onClick={() => setRightTab('bom')}
            className={`relative z-10 rounded-lg py-1.5 transition-colors duration-200 ${
              rightTab === 'bom'
                ? 'text-zinc-900'
                : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            {isZh ? `物料单 (${bom.length})` : `Bead List (${bom.length})`}
          </button>
        </div>

        {rightTab === 'palette' ? (
          <div key="palette-tab" className="studio-tab-enter flex min-h-0 flex-1 flex-col gap-3">
            {/* Active Brush Card */}
            <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-6 w-6 shrink-0 rounded-lg border border-black/15 shadow-2xs"
                  style={{ backgroundColor: activeColor.hex }}
                />
                <div className="min-w-0">
                  <div className="font-mono text-xs font-extrabold text-zinc-900">
                    {activeColor.code}
                  </div>
                  <div className="truncate text-[11px] text-zinc-500">
                    {activeColor.name[locale]}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSettingsModal(true)}
                className="shrink-0 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[10px] font-bold text-zinc-700 hover:bg-zinc-100"
              >
                {brandShortLabel(brand)} ▾
              </button>
            </div>

            {/* Used in Pattern Quick Swatches */}
            {bom.length > 0 && (
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[10.5px] font-bold text-zinc-500 uppercase">
                  <span>{isZh ? `本图已用 (${bom.length}色)` : `Used in Pattern (${bom.length})`}</span>
                  {spotlightCode && (
                    <button
                      type="button"
                      onClick={() => setSpotlightCode(null)}
                      className="text-rose-600 normal-case hover:underline"
                    >
                      {isZh ? '取消高亮' : 'Clear'}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {bom.map((item) => {
                    const selected = item.color.code === activeColor.code;
                    return (
                      <button
                        key={item.color.code}
                        type="button"
                        title={`${item.color.code} ${item.color.name[locale]} (×${item.count})`}
                        onClick={() => {
                          setActiveColorCode(item.color.code);
                          if (tool === 'eraser' || tool === 'pan') setTool('pencil');
                        }}
                        className={`flex h-7 min-w-[34px] items-center justify-center rounded-lg border px-1 font-mono text-[9.5px] font-extrabold transition ${
                          selected
                            ? 'scale-105 border-zinc-900 ring-2 ring-zinc-900'
                            : 'border-black/15 hover:scale-105'
                        }`}
                        style={{
                          backgroundColor: item.color.hex,
                          color: getContrastText(item.color.hex),
                        }}
                      >
                        {item.color.code}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Full Brand Palette Swatches */}
            <div className="flex min-h-0 flex-1 flex-col border-t border-zinc-100 pt-2.5">
              <div className="mb-1.5 flex items-center justify-between text-[10.5px] font-bold text-zinc-500 uppercase">
                <span>
                  {isZh
                    ? `品牌色卡 (${availableColors.length})`
                    : `Brand Swatches (${availableColors.length})`}
                </span>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(true)}
                  className="font-semibold text-rose-600 normal-case hover:underline"
                >
                  {isZh ? '豆库筛选' : 'Filter Stash'}
                </button>
              </div>
              <div className="studio-scroll grid flex-1 auto-rows-max grid-cols-6 gap-1.5 overflow-y-auto p-0.5">
                {availableColors.map((c) => {
                  const selected = c.code === activeColor.code;
                  return (
                    <button
                      key={c.code}
                      type="button"
                      title={`${c.code} ${c.name[locale]}`}
                      onClick={() => {
                        setActiveColorCode(c.code);
                        if (tool === 'eraser' || tool === 'pan') setTool('pencil');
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
          </div>
        ) : (
          /* Live BOM Tab with Inline One-Click Swap */
          <div key="bom-tab" className="studio-tab-enter flex min-h-0 flex-1 flex-col">
            <div className="mb-2 flex items-center justify-between text-[11px] text-zinc-500">
              <span>
                {isZh
                  ? `${bom.length} 色 · ${totalBeads} 颗（点 ⇄ 换为 ${activeColor.code}）`
                  : `${bom.length} colors · ${totalBeads} beads (⇄ → ${activeColor.code})`}
              </span>
              {spotlightCode && (
                <button
                  type="button"
                  onClick={() => setSpotlightCode(null)}
                  className="font-bold text-rose-600 hover:underline"
                >
                  {isZh ? '取消高亮' : 'Clear'}
                </button>
              )}
            </div>

            <div className="studio-scroll flex-1 space-y-1 overflow-y-auto pr-0.5">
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
                      className={`flex items-center gap-1.5 rounded-xl border px-2 py-1.5 transition ${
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
        )}
      </div>
    );
  };

  return (
    <div
      onDragOver={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        if (!dragActive) setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragActive(false);
        }
      }}
      onDrop={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) {
          setDragActive(false);
          return;
        }
        e.preventDefault();
        setDragActive(false);
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('image/')) loadImageFile(file);
      }}
      className={`flex flex-col overflow-hidden bg-white ${
        fullscreen
          ? 'studio-fs-enter fixed inset-0 z-50 h-[100dvh] rounded-none border-0 shadow-none pb-[env(safe-area-inset-bottom)]'
          : fillViewport
            ? 'relative min-h-0 flex-1 rounded-none border-0 shadow-none pb-[env(safe-area-inset-bottom)]'
            : 'relative rounded-xl border border-zinc-200/90 shadow-sm sm:rounded-2xl'
      }`}
    >
      {/* Hidden shared file inputs */}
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

      {/* Full-studio Drag-and-Drop Overlay */}
      {dragActive && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-rose-50/90 backdrop-blur-xs">
          <div className="rounded-2xl border-2 border-dashed border-rose-500 bg-white px-8 py-6 text-center shadow-lg">
            <ImagePlus className="mx-auto h-8 w-8 text-rose-500" />
            <p className="mt-2 text-sm font-extrabold text-zinc-900">
              {isZh ? '松手即可本地转成拼豆图纸' : 'Drop image to convert into fuse beads'}
            </p>
          </div>
        </div>
      )}

      {/* ==================== TOP COMPACT STUDIO BAR ==================== */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-1.5 border-b border-zinc-200/80 bg-white px-2 py-1.5 sm:gap-2 sm:px-3 sm:py-2">
        {/* Left: Primary Import + Bead Photo + Brand/Size Pill */}
        <div className="flex min-w-0 items-center gap-1 sm:gap-1.5">
          {/* + Import / New Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowImportMenu((v) => !v);
                setShowExportMenu(false);
                setShowMoreToolsMenu(false);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-zinc-900 px-2 py-1.5 text-[11px] font-bold text-white shadow-2xs transition hover:bg-zinc-800 sm:px-2.5 sm:text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isZh ? '导入' : 'Import'}</span>
              <ChevronDown className="hidden h-3 w-3 opacity-75 sm:inline" />
            </button>

            {importMenuPresence.mounted && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setShowImportMenu(false)}
                />
                <div
                  data-state={importMenuPresence.state}
                  className="studio-popover absolute top-full left-0 z-40 mt-1.5 w-72 rounded-2xl border border-zinc-200 bg-white p-2.5 shadow-xl"
                >
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setShowImportMenu(false);
                        fileInputRef.current?.click();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-bold text-zinc-900 hover:bg-zinc-100"
                    >
                      <Upload className="h-4 w-4 text-zinc-600" />
                      <div>
                        <div>{isZh ? '上传图片转图纸' : 'Upload Image to Pattern'}</div>
                        <div className="text-[10px] font-normal text-zinc-500">
                          {isZh ? '支持拖拽或 Ctrl+V 粘贴' : 'Or drag & drop / Ctrl+V'}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowImportMenu(false);
                        setShowBeadPhotoModal(true);
                        onTrackEvent?.('open_bead_photo_modal', { source: 'import_menu' });
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-bold text-rose-700 hover:bg-rose-50"
                    >
                      <Camera className="h-4 w-4 text-rose-600" />
                      <div>
                        <div>{isZh ? '实物成品照反推图纸' : 'Finished Bead Photo → Pattern'}</div>
                        <div className="text-[10px] font-normal text-rose-600/80">
                          {isZh ? '旋转拉直 + 框选单件 + 1:1 参考图' : 'Straighten, crop & auto pitch lock'}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowImportMenu(false);
                        refFileInputRef.current?.click();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                    >
                      <Layers className="h-4 w-4 text-amber-600" />
                      <div>
                        <div>{isZh ? '垫入参考底图临摹' : 'Load Reference Image Underlay'}</div>
                        <div className="text-[10px] font-normal text-zinc-500">
                          {isZh ? '不清空画布，垫底描豆' : 'Trace without clearing beads'}
                        </div>
                      </div>
                    </button>

                    <div className="grid grid-cols-2 gap-1 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShowImportMenu(false);
                          setShowPatternSwitcher(true);
                        }}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        {isZh
                          ? `切换图纸${savedPatterns.length > 0 ? ` (${savedPatterns.length})` : ''}`
                          : `Patterns${savedPatterns.length > 0 ? ` (${savedPatterns.length})` : ''}`}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowImportMenu(false);
                          handleBlankCanvas(width, height);
                        }}
                        className="rounded-lg border border-zinc-200 px-2 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                      >
                        {isZh ? '空白画布' : 'Blank Canvas'}
                      </button>
                    </div>
                  </div>

                  {/* Quick URL Loader (desktop/web helper) */}
                  <div className="mt-2.5 hidden border-t border-zinc-100 pt-2 sm:block">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="flex items-center gap-1 text-[10px] font-bold text-zinc-400 uppercase">
                        <Link2 className="h-3 w-3" />
                        {isZh ? '图片链接导入' : 'Load Image URL'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowImportMenu(false);
                          jsonInputRef.current?.click();
                        }}
                        className="text-[10px] font-semibold text-zinc-500 underline hover:text-zinc-900"
                      >
                        {isZh ? '打开 .json' : 'Open .json'}
                      </button>
                    </div>
                    <div className="flex gap-1">
                      <input
                        type="url"
                        value={imageUrlInput}
                        onChange={(e) => setImageUrlInput(e.target.value)}
                        placeholder="https://.../img.png"
                        className="min-w-0 flex-1 rounded-lg border border-zinc-200 px-2 py-1 text-[11px] outline-none focus:border-zinc-900"
                      />
                      <button
                        type="button"
                        onClick={loadImageFromUrl}
                        className="rounded-lg bg-rose-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-600"
                      >
                        {isZh ? '载入' : 'Go'}
                      </button>
                    </div>
                    {urlError && (
                      <p className="mt-1 text-[10px] leading-snug text-rose-600">{urlError}</p>
                    )}
                  </div>

                  {/* Quick Sample Patterns */}
                  {libraryPatterns.length > 0 && (
                    <div className="mt-2.5 border-t border-zinc-100 pt-2">
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-[10px] font-bold text-zinc-400 uppercase">
                          {isZh ? '快速切换图纸' : 'Quick Switch'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setShowImportMenu(false);
                            setShowPatternSwitcher(true);
                          }}
                          className="text-[10px] font-bold text-rose-600 hover:underline"
                        >
                          {isZh ? '查看全部 →' : 'All →'}
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {libraryPatterns.slice(0, 6).map((p) => (
                          <button
                            key={p.slug}
                            type="button"
                            onClick={() => handleLoadLibraryPattern(p)}
                            className="rounded-lg bg-zinc-100 px-2 py-1 text-[10.5px] font-semibold text-zinc-700 hover:bg-zinc-200"
                          >
                            {p.title[locale]}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Direct 1-click Bead Photo Button (flagship differentiator!) */}
          <button
            type="button"
            onClick={() => {
              setShowBeadPhotoModal(true);
              onTrackEvent?.('open_bead_photo_modal', { source: 'topbar' });
            }}
            aria-label={isZh ? '实物转图' : 'Bead Photo'}
            title={
              isZh
                ? '上传拼豆成品实拍图，自动识别豆距反推精确图纸'
                : 'Reconstruct an exact pattern from a finished fuse-bead photo'
            }
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-1.5 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 sm:px-2.5"
          >
            <Camera className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {isZh ? '实物转图' : 'Bead Photo'}
            </span>
          </button>

          {/* Compact Canvas Size + Brand Settings Pill (replaces giant left sidebar!) */}
          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            title={isZh ? '修改画布尺寸、拼豆品牌与我的豆库' : 'Configure canvas size, brand & bead stash'}
            className="inline-flex min-w-0 items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 px-1.5 py-1.5 text-[11px] font-bold text-zinc-800 transition hover:border-zinc-400 hover:bg-white sm:px-2.5 sm:text-xs"
          >
            <SlidersHorizontal className="hidden h-3 w-3 text-zinc-500 sm:inline" />
            <span className="font-mono">
              {width}×{height}
            </span>
            <span className="text-zinc-300">·</span>
            <span className="truncate">
              {brandShortLabel(brand)}
              {mixBrands.length > 0 ? `+${mixBrands.length}` : ''}
            </span>
            <ChevronDown className="hidden h-3 w-3 shrink-0 text-zinc-400 sm:inline" />
          </button>
        </div>

        {/* Center: 3-Mode Primary Switcher (Edit | Preview | Play) with smooth sliding pill */}
        <div className="relative order-3 grid w-full grid-cols-3 rounded-xl border border-zinc-200 bg-zinc-100/80 p-0.5 text-xs font-bold md:order-2 md:w-[276px]">
          <span
            aria-hidden="true"
            className={`studio-segment-pill pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded-lg shadow-2xs ${
              workspaceMode === 'play' ? 'bg-emerald-600' : 'bg-white'
            }`}
            style={{
              transform: `translate3d(${
                workspaceMode === 'edit' ? '0%' : workspaceMode === 'preview' ? '100%' : '200%'
              }, 0, 0)`,
            }}
          />
          <button
            type="button"
            onClick={() => switchWorkspaceMode('edit')}
            className={`relative z-10 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 transition-colors duration-200 ${
              workspaceMode === 'edit'
                ? 'text-zinc-900'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <Pencil className="h-3.5 w-3.5" />
            {isZh ? '编辑' : 'Edit'}
          </button>
          <button
            type="button"
            onClick={() => switchWorkspaceMode('preview')}
            className={`relative z-10 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 transition-colors duration-200 ${
              workspaceMode === 'preview'
                ? 'text-zinc-900'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <Flame className="h-3.5 w-3.5 text-amber-500" />
            {isZh ? '预览' : 'Preview'}
          </button>
          <button
            type="button"
            onClick={() => switchWorkspaceMode('play')}
            className={`relative z-10 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 transition-colors duration-200 ${
              workspaceMode === 'play'
                ? 'text-white'
                : 'text-emerald-700 hover:text-emerald-900'
            }`}
          >
            <Play className="h-3 w-3 fill-current" />
            {isZh ? '开始拼豆' : 'Play'}
            {playStats.done > 0 && (
              <span
                className={`rounded-full px-1 font-mono text-[9.5px] transition-colors ${
                  workspaceMode === 'play'
                    ? 'bg-white/20 text-white'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {playStats.percent}%
              </span>
            )}
          </button>
        </div>

        {/* Right: Single Unified Export + Prominent Fullscreen + Panel Toggle */}
        <div className="order-2 flex shrink-0 items-center gap-1 sm:gap-1.5 md:order-3">
          {/* Unified Export Button (Mobile → HD Blueprint Sheet; Tablet/Desktop → Clean Format Menu) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowImportMenu(false);
                setShowMoreToolsMenu(false);
                if (typeof window !== 'undefined' && window.innerWidth < 640) {
                  onTrackEvent?.('open_export_menu', { brand, beads: totalBeads, mobile: true });
                  handleOpenMobileSaveCard();
                  return;
                }
                const next = !showExportMenu;
                setShowExportMenu(next);
                if (next) onTrackEvent?.('open_export_menu', { brand, beads: totalBeads });
              }}
              aria-label={isZh ? '导出图纸' : 'Export pattern'}
              className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2 py-1.5 text-[11px] font-bold text-zinc-900 transition hover:bg-zinc-100 sm:px-2.5 sm:text-xs"
            >
              <Download className="h-3.5 w-3.5 text-rose-600" />
              <span>{isZh ? '导出' : 'Export'}</span>
              <ChevronDown className="hidden h-3 w-3 text-zinc-400 sm:inline" />
            </button>

            {exportMenuPresence.mounted && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setShowExportMenu(false)}
                />
                <div
                  data-state={exportMenuPresence.state}
                  className="studio-popover absolute top-full right-0 z-40 mt-1.5 w-64 rounded-2xl border border-zinc-200 bg-white p-2 shadow-xl"
                >
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        exportPatternPng({
                          title,
                          width,
                          height,
                          brand,
                          mixBrands,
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
                        setShowExportMenu(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-zinc-900 hover:bg-zinc-100"
                    >
                      <Download className="h-4 w-4 text-rose-600" />
                      {isZh ? '导出高清 PNG 图纸' : 'Export High-Res PNG'}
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
                        setShowExportMenu(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-zinc-900 hover:bg-zinc-100"
                    >
                      <FileCode2 className="h-4 w-4 text-teal-600" />
                      {isZh ? '导出矢量 SVG' : 'Export Vector SVG'}
                    </button>

                    <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-2">
                      <div className="mb-1.5 flex items-center justify-between text-[10.5px] font-bold text-zinc-600">
                        <span>{isZh ? '1:1 打印 PDF' : '1:1 Printable PDF'}</span>
                        <div className="inline-flex rounded-md border border-zinc-200 bg-white p-0.5 text-[10px]">
                          {([2.6, 5] as const).map((mm) => (
                            <button
                              key={mm}
                              type="button"
                              onClick={() => setPdfSize(mm)}
                              className={`rounded px-1.5 py-0.5 font-mono font-bold ${
                                pdfSize === mm
                                  ? 'bg-zinc-900 text-white'
                                  : 'text-zinc-600'
                              }`}
                            >
                              {mm}mm
                            </button>
                          ))}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={exportingPdf}
                        onClick={handleExportPdf}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-rose-600 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        {exportingPdf
                          ? isZh
                            ? '生成 PDF 中...'
                            : 'Generating...'
                          : isZh
                            ? `下载 ${pdfSize}mm 1:1 PDF`
                            : `Download ${pdfSize}mm PDF`}
                      </button>
                    </div>

                    <div className="border-t border-zinc-100 pt-1">
                      <button
                        type="button"
                        onClick={handleExportProjectJson}
                        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
                      >
                        <FileJson className="h-3.5 w-3.5 text-zinc-500" />
                        {isZh ? '保存工程文件 (.json)' : 'Save Project (.json)'}
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* 1-Tap Immersive Fullscreen Focus Toggle (prominent Indigo CTA on ALL screens!) */}
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={
              fullscreen
                ? isZh
                  ? '退出全屏'
                  : 'Exit Fullscreen'
                : isZh
                  ? '沉浸全屏'
                  : 'Fullscreen Focus'
            }
            title={
              fullscreen
                ? isZh
                  ? '退出沉浸全屏 (Esc)'
                  : 'Exit Immersive Fullscreen (Esc)'
                : isZh
                  ? '一键全屏沉浸拼豆'
                  : 'Enter Immersive Fullscreen Mode'
            }
            className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-bold shadow-2xs transition sm:px-2.5 sm:text-xs ${
              fullscreen
                ? 'bg-zinc-900 text-white hover:bg-zinc-800'
                : 'bg-indigo-600 text-white hover:bg-indigo-700'
            }`}
          >
            {fullscreen ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" />
                <span>{isZh ? '退出全屏' : 'Exit'}</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" />
                <span className="sm:hidden">{isZh ? '全屏' : 'Full'}</span>
                <span className="hidden sm:inline">{isZh ? '沉浸全屏' : 'Full Screen'}</span>
              </>
            )}
          </button>

          {/* Tablet Drawer Trigger (md only; phones use bottom Thumb Dock so top bar never overflows 360px!) */}
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            title={
              workspaceMode === 'play'
                ? isZh
                  ? '打开拼豆进度与分板面板'
                  : 'Open Play Checklist & Boards'
                : isZh
                  ? '打开色板与物料单'
                  : 'Open Palette & Bead List'
            }
            className="hidden items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100 md:inline-flex lg:hidden"
          >
            {workspaceMode === 'play' ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span className="font-mono text-[11px]">{playStats.percent}%</span>
              </>
            ) : (
              <>
                <span
                  className="h-3.5 w-3.5 rounded-full border border-black/20"
                  style={{ backgroundColor: activeColor.hex }}
                />
                <span className="hidden font-mono text-[11px] sm:inline">
                  {activeColor.code}
                </span>
              </>
            )}
          </button>

          {/* Desktop Right Inspector Collapse Toggle */}
          <button
            type="button"
            onClick={() => setDesktopRightOpen((v) => !v)}
            title={
              desktopRightOpen
                ? isZh
                  ? '收起右侧面板，放大画布'
                  : 'Collapse right panel'
                : isZh
                  ? '展开右侧面板'
                  : 'Expand right panel'
            }
            className="hidden rounded-xl border border-zinc-200 bg-white p-1.5 text-zinc-700 transition hover:bg-zinc-100 lg:inline-flex"
          >
            {desktopRightOpen ? (
              <PanelRightClose className="h-4 w-4" />
            ) : (
              <PanelRightOpen className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* ==================== CONTEXTUAL BARS (only visible when relevant!) ==================== */}
      {/* 1. Image Conversion Fine-Tune Drawer (only while converting a freshly uploaded image) */}
      {sourceImage && workspaceMode !== 'play' && (
        <div className="studio-strip-enter border-b border-zinc-200/80 bg-rose-50/40 px-2 py-1.5 sm:px-3 sm:py-2.5">
          <ImageTuneDrawer
            locale={locale}
            brightness={brightness}
            contrast={contrast}
            saturation={saturation}
            maxColors={maxColors}
            bgRemovalMode={bgRemovalMode}
            bgColorHex={bgColorHex}
            bgTolerance={bgTolerance}
            dither={dither}
            denoise={denoise}
            pixelExact={pixelExact}
            sourceWidth={sourceImage.width}
            sourceHeight={sourceImage.height}
            isPickingBg={tool === 'pick-bg'}
            onBrightness={setBrightness}
            onContrast={setContrast}
            onSaturation={setSaturation}
            onMaxColors={setMaxColors}
            onBgRemovalMode={setBgRemovalMode}
            onBgColorHex={setBgColorHex}
            onBgTolerance={setBgTolerance}
            onDither={setDither}
            onDenoise={setDenoise}
            onTogglePixelExact={handleTogglePixelExact}
            onPickBgColor={() => setTool('pick-bg')}
            onReset={() => {
              setBrightness(0);
              setContrast(0);
              setSaturation(0);
              setMaxColors(16);
              setBgRemovalMode('white');
              setBgTolerance(28);
              setDither(false);
              setDenoise(true);
              setPixelExact(false);
            }}
            onCommitAndClose={() => setSourceImage(null)}
          />
        </div>
      )}

      {/* 2. Preview Mode Ironing Switcher Strip (md+ only; mobile uses bottom dock) */}
      {workspaceMode === 'preview' && (
        <div className="studio-strip-enter hidden flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 bg-zinc-50 px-3 py-2 text-xs md:flex">
          <div className="inline-flex flex-wrap items-center rounded-xl border border-zinc-200 bg-white p-0.5">
            {modeButtons.map((mb) => (
              <button
                key={mb.id}
                type="button"
                onClick={() => {
                  setRenderMode(mb.id);
                  if (mb.id !== 'grid') setLastPreviewMode(mb.id);
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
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
          {renderModeTip && (
            <span className="text-[11px] font-medium text-zinc-600">
              🔥 {renderModeTip}
            </span>
          )}
        </div>
      )}

      {/* 3. Reference Image Underlay / Overlay Bar (only when reference image attached) */}
      {referenceImage && workspaceMode !== 'play' && (
        <div className="studio-strip-enter flex flex-wrap items-center gap-2 border-b border-amber-200/80 bg-amber-50/80 px-3 py-1.5 text-xs">
          <span className="inline-flex shrink-0 items-center gap-1 font-bold text-amber-950">
            <Layers className="h-3.5 w-3.5 text-amber-700" />
            {isZh ? '参考图' : 'Ref'}
          </span>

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

          <div className="flex min-w-[100px] max-w-[200px] flex-1 items-center gap-2">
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

      {/* 4. Play Mode Compact Top Strip (Board switcher + Tap/Pan + Awake on mobile/tablet) */}
      {workspaceMode === 'play' && (
        <div className="studio-strip-enter flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/80 bg-emerald-50/80 px-3 py-1.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 font-extrabold text-emerald-900">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              {playStats.done}/{playStats.total} ({playStats.percent}%)
            </span>

            {boardGrid.totalBoards > 1 && (
              <div className="inline-flex items-center gap-0.5 rounded-lg border border-emerald-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setActiveBoardIndex(null)}
                  className={`rounded px-1.5 py-0.5 text-[10.5px] font-bold ${
                    activeBoardIndex === null
                      ? 'bg-emerald-600 text-white'
                      : 'text-emerald-900 hover:bg-emerald-50'
                  }`}
                >
                  {isZh ? '全图' : 'All'}
                </button>
                <button
                  type="button"
                  disabled={activeBoardIndex === null || activeBoardIndex <= 0}
                  onClick={() =>
                    setActiveBoardIndex(
                      activeBoardIndex === null ? 0 : Math.max(0, activeBoardIndex - 1)
                    )
                  }
                  className="rounded p-0.5 text-emerald-800 disabled:opacity-30"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="px-1 font-mono text-[10.5px] font-bold text-emerald-950">
                  {activeBoardIndex === null
                    ? `${boardGrid.totalBoards}bd`
                    : `#${activeBoardIndex + 1}/${boardGrid.totalBoards}`}
                </span>
                <button
                  type="button"
                  disabled={
                    activeBoardIndex !== null &&
                    activeBoardIndex >= boardGrid.totalBoards - 1
                  }
                  onClick={() =>
                    setActiveBoardIndex(
                      activeBoardIndex === null
                        ? 0
                        : Math.min(boardGrid.totalBoards - 1, activeBoardIndex + 1)
                    )
                  }
                  className="rounded p-0.5 text-emerald-800 disabled:opacity-30"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-emerald-200 bg-white p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setPlayPanMode(false)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                  !playPanMode ? 'bg-emerald-600 text-white' : 'text-emerald-900'
                }`}
              >
                <Check className="h-3 w-3" />
                {isZh ? '点选打钩' : 'Check'}
              </button>
              <button
                type="button"
                onClick={() => setPlayPanMode(true)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                  playPanMode ? 'bg-zinc-900 text-white' : 'text-emerald-900'
                }`}
              >
                <Hand className="h-3 w-3" />
                {isZh ? '拖动画布' : 'Pan'}
              </button>
            </div>

            {wakeLockSupported && (
              <button
                type="button"
                onClick={toggleWakeLock}
                title={isZh ? '保持屏幕常亮不息屏' : 'Keep screen awake while beading'}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold lg:hidden ${
                  wakeLockActive
                    ? 'border-amber-400 bg-amber-100 text-amber-950'
                    : 'border-emerald-200 bg-white text-emerald-900'
                }`}
              >
                <Sun className="h-3 w-3" />
                <span className="hidden sm:inline">{isZh ? '常亮' : 'Awake'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setLightboxDark((v) => !v)}
              aria-label={isZh ? '暗底透光' : 'Dark lightbox'}
              title={isZh ? '切换暗底高对比透光（垫透明豆板推荐）' : 'Toggle dark high-contrast lightbox'}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold lg:hidden ${
                lightboxDark
                  ? 'border-indigo-600 bg-indigo-950 text-indigo-100'
                  : 'border-emerald-200 bg-white text-emerald-900'
              }`}
            >
              <Moon className="h-3 w-3" />
              <span className="hidden sm:inline">{isZh ? '暗底' : 'Dark'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPlayLocked((v) => {
                  const next = !v;
                  if (next) {
                    emitStudioToast(
                      isZh
                        ? '已开启防误触锁屏（长按底部解锁条 1 秒解锁）'
                        : 'Screen locked for pegboard tracing (hold bottom bar 1s to unlock)',
                      'info'
                    );
                  }
                  return next;
                });
              }}
              aria-label={isZh ? '防误触锁屏' : 'Lock screen'}
              title={isZh ? '锁屏防误触（压透明豆板不跑偏）' : 'Lock screen gestures for clear pegboard'}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold ${
                playLocked
                  ? 'border-amber-500 bg-amber-500 text-white'
                  : 'border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-100/60'
              }`}
            >
              <Lock className="h-3 w-3" />
              <span>{playLocked ? (isZh ? '已锁' : 'Locked') : isZh ? '锁屏' : 'Lock'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ==================== MAIN CANVAS WORKSPACE (75%–85% CANVAS!) ==================== */}
      <div
        className={`relative flex min-h-0 ${
          fullscreen || fillViewport
            ? 'h-0 flex-1'
            : 'h-[58dvh] min-h-[400px] sm:h-[540px] lg:h-[640px]'
        }`}
      >
        {/* LEFT 52px VERTICAL TOOL RAIL (md+ only, auto-hidden in Play Mode!) */}
        {workspaceMode !== 'play' && (
          <aside className="hidden w-[54px] shrink-0 flex-col items-center justify-between border-r border-zinc-200/80 bg-zinc-50/70 py-2.5 md:flex">
            <div className="flex flex-col items-center gap-1">
              {toolButtons.map((tb) => {
                const active = tool === tb.id && workspaceMode === 'edit';
                return (
                  <button
                    key={tb.id}
                    type="button"
                    title={`${tb.label} (${tb.shortcut})`}
                    onClick={() => {
                      if (workspaceMode !== 'edit') switchWorkspaceMode('edit');
                      setTool(tb.id);
                    }}
                    className={`group relative flex h-9 w-9 items-center justify-center rounded-xl transition ${
                      active
                        ? 'bg-zinc-900 text-white shadow-xs'
                        : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900'
                    }`}
                  >
                    {tb.icon}
                  </button>
                );
              })}

              <div className="my-1.5 h-px w-6 bg-zinc-200" />

              <button
                type="button"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                title={isZh ? '撤销 (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 disabled:opacity-30"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={redoStack.length === 0}
                onClick={handleRedo}
                title={isZh ? '重做 (Ctrl+Y)' : 'Redo (Ctrl+Y)'}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 disabled:opacity-30"
              >
                <Redo2 className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                onClick={() => refFileInputRef.current?.click()}
                title={
                  isZh
                    ? '垫入参考底图临摹/修图'
                    : 'Load reference underlay image'
                }
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                  referenceImage
                    ? 'bg-amber-100 text-amber-800'
                    : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900'
                }`}
              >
                <Layers className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleToggleClearOutline}
                title={
                  hasClearBeads
                    ? isZh
                      ? '移除全部透明加固豆'
                      : 'Remove Clear reinforcement outline'
                    : isZh
                      ? '外缘一键加透明豆加固防断裂'
                      : 'Add Clear bead perimeter outline'
                }
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                  hasClearBeads
                    ? 'bg-sky-100 text-sky-700'
                    : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900'
                }`}
              >
                <ShieldPlus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleFlipHorizontal}
                title={isZh ? '水平镜像' : 'Flip Horizontal'}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900"
              >
                <FlipHorizontal2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleBlankCanvas(width, height)}
                title={isZh ? '清空画布' : 'Clear Canvas'}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </aside>
        )}

        {/* CENTER SACRED CANVAS STAGE */}
        <div
          className={`relative flex min-w-0 flex-1 flex-col transition-colors duration-200 ${
            workspaceMode === 'play' && lightboxDark ? 'bg-zinc-950' : 'bg-stone-100/70'
          }`}
        >
          <div
            ref={canvasContainerRef}
            className={`studio-scroll flex min-h-0 w-full flex-1 items-center justify-center p-2 pb-14 sm:p-5 sm:pb-16 ${
              workspaceMode === 'play' && lightboxDark ? 'bg-zinc-950' : 'bg-pegboard'
            } ${workspaceMode === 'play' && playLocked ? 'overflow-hidden touch-none' : 'overflow-auto'}`}
          >
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onPointerLeave={() => {
                if (activePointersRef.current.size === 0) {
                  isPaintingRef.current = false;
                  panStartRef.current = null;
                  setHoverInfo(null);
                }
              }}
              className={`touch-none rounded-md shadow-sm ${
                workspaceMode === 'play' && playLocked
                  ? 'cursor-not-allowed'
                  : workspaceMode === 'edit' && cursorMode
                    ? 'cursor-move'
                    : isPanActive
                      ? 'cursor-grab active:cursor-grabbing'
                      : workspaceMode === 'preview'
                        ? 'cursor-default'
                        : 'cursor-crosshair'
              }`}
            />
          </div>

          {/* PLAY MODE ANTI-ACCIDENTAL LOCK OVERLAY PILL (Hold 1.15s to unlock — clear pegboard safe!) */}
          {workspaceMode === 'play' && playLocked && (
            <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex justify-center sm:justify-end">
              <button
                type="button"
                onPointerDown={startUnlockHold}
                onPointerUp={cancelUnlockHold}
                onPointerLeave={cancelUnlockHold}
                onPointerCancel={cancelUnlockHold}
                className="pointer-events-auto relative inline-flex select-none items-center gap-2 overflow-hidden rounded-2xl border border-amber-400/70 bg-zinc-950/90 px-4 py-2 text-xs font-bold text-amber-200 shadow-lg backdrop-blur-md"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 bg-amber-500/40"
                  style={{ width: `${Math.round(unlockHoldProgress * 100)}%` }}
                />
                <Lock className="relative z-10 h-3.5 w-3.5 text-amber-400" />
                <span className="relative z-10">
                  {isZh
                    ? '画布已锁防误触 · 长按 1 秒解锁'
                    : 'Locked for pegboard · Hold 1s to unlock'}
                </span>
              </button>
            </div>
          )}

          {/* DOTPICT-STYLE PRECISION CURSOR THUMB ACTION PAD (zero finger occlusion!) */}
          {workspaceMode === 'edit' && cursorMode && (
            <div className="studio-strip-enter pointer-events-none absolute right-2.5 bottom-2.5 left-2.5 z-20 flex items-center justify-between gap-1.5">
              <div className="pointer-events-auto flex items-center gap-1 rounded-2xl border border-zinc-200 bg-white/95 p-1 shadow-md backdrop-blur-md">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    strokeSavedRef.current = false;
                    cursorContinuousRef.current = 'dot';
                    applyCursorAction('dot', true);
                  }}
                  onPointerUp={() => {
                    cursorContinuousRef.current = null;
                    strokeSavedRef.current = false;
                  }}
                  onPointerCancel={() => {
                    cursorContinuousRef.current = null;
                    strokeSavedRef.current = false;
                  }}
                  onPointerLeave={() => {
                    cursorContinuousRef.current = null;
                    strokeSavedRef.current = false;
                  }}
                  className="inline-flex select-none items-center gap-1.5 rounded-xl bg-zinc-900 px-3 py-2 text-xs font-extrabold text-white shadow-xs transition active:scale-95"
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full border border-white/60"
                    style={{ backgroundColor: activeColor.hex }}
                  />
                  <span>{isZh ? '落豆' : 'Dot!'}</span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    strokeSavedRef.current = false;
                    cursorContinuousRef.current = 'erase';
                    applyCursorAction('erase', true);
                  }}
                  onPointerUp={() => {
                    cursorContinuousRef.current = null;
                    strokeSavedRef.current = false;
                  }}
                  onPointerCancel={() => {
                    cursorContinuousRef.current = null;
                    strokeSavedRef.current = false;
                  }}
                  onPointerLeave={() => {
                    cursorContinuousRef.current = null;
                    strokeSavedRef.current = false;
                  }}
                  className="inline-flex select-none items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs font-bold text-zinc-800 transition hover:bg-zinc-100 active:scale-95"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  <span>{isZh ? '擦除' : 'Erase'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyCursorAction('pick', true)}
                  aria-label={isZh ? '吸取准星颜色' : 'Pick color under cursor'}
                  className="inline-flex items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 p-2 text-zinc-700 transition hover:bg-zinc-100 active:scale-95"
                >
                  <Pipette className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setCursorMode(false)}
                className="pointer-events-auto inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white/95 px-2.5 py-2 text-[11px] font-bold text-rose-600 shadow-sm backdrop-blur-md transition hover:bg-rose-50 active:scale-95"
              >
                <X className="h-3.5 w-3.5" />
                <span>{isZh ? '退出准星' : 'Exit'}</span>
              </button>
            </div>
          )}

          {/* BOTTOM FLOATING VIEW CAPSULE (hidden while locked or in Precision Cursor thumb pad) */}
          {!(workspaceMode === 'play' && playLocked) && !(workspaceMode === 'edit' && cursorMode) && (
            <div className="pointer-events-none absolute right-2.5 bottom-2.5 left-2.5 z-10 flex items-center justify-between gap-2">
              {/* Bottom-left: Precision Cursor toggle (Edit Mode) + Coordinate badge (sm+) */}
              <div className="pointer-events-auto flex items-center gap-1.5">
                {workspaceMode === 'edit' && (
                  <button
                    type="button"
                    onClick={() => {
                      setCursorPos({
                        x: Math.floor(width / 2),
                        y: Math.floor(height / 2),
                      });
                      setCursorMode(true);
                      emitStudioToast(
                        isZh
                          ? '已开启防遮挡准星：画布任意处滑移定位，点「落豆」精准点绘'
                          : 'Precision Cursor ON: drag anywhere on canvas to aim, tap Dot! to place',
                        'info'
                      );
                    }}
                    aria-label={isZh ? '防遮挡准星模式' : 'Precision Cursor Mode'}
                    title={
                      isZh
                        ? '防手指遮挡精准准星（Dotpict 式滑移定位 + 落豆键）'
                        : 'Zero-occlusion precision cursor (drag to aim, tap Dot! to place)'
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white/95 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 shadow-sm backdrop-blur-md transition hover:bg-rose-50 active:scale-95"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>{isZh ? '准星' : 'Cursor'}</span>
                  </button>
                )}

                <div className="hidden rounded-xl border border-zinc-200/90 bg-white/90 px-2.5 py-1.5 font-mono text-[11px] text-zinc-600 shadow-xs backdrop-blur-md sm:block">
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

            {/* Bottom-right floating Zoom / Codes / Board Split / 1:1 pill */}
            <div className="pointer-events-auto ml-auto flex items-center gap-1 rounded-xl border border-zinc-200/90 bg-white/95 p-1 text-[11px] shadow-sm backdrop-blur-md">
              <button
                type="button"
                disabled={renderMode !== 'grid'}
                onClick={() => setShowCodes(!showCodes)}
                title={isZh ? '显示/隐藏色号' : 'Toggle bead codes'}
                className={`hidden items-center gap-1 rounded-lg px-2 py-1 font-bold transition sm:inline-flex ${
                  renderMode !== 'grid'
                    ? 'cursor-not-allowed text-zinc-300'
                    : showCodes
                      ? 'bg-zinc-900 text-white'
                      : 'text-zinc-600 hover:bg-zinc-100'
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
                title={isZh ? '切换 29×29 / 52×52 / 隐藏分板线' : 'Cycle 29×29 / 52×52 / Off'}
                className={`hidden rounded-lg px-2 py-1 font-mono text-[10.5px] font-bold transition sm:inline-flex ${
                  showBoardLines
                    ? 'bg-rose-50 text-rose-700'
                    : 'text-zinc-500 hover:bg-zinc-100'
                }`}
              >
                {showBoardLines ? `${boardSplit}×${boardSplit}` : isZh ? '无分板' : 'Off'}
              </button>

              <div className="inline-flex items-center gap-0.5 rounded-lg bg-zinc-100/80 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setRealScaleMode(false);
                    setZoom((z) => Math.max(0.25, Math.round((z - 0.15) * 100) / 100));
                  }}
                  aria-label="Zoom out"
                  className="rounded-md p-1 text-zinc-700 hover:bg-white"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[34px] text-center font-mono text-[10px] font-bold text-zinc-800">
                  {realScaleMode ? '1:1' : `${Math.round(zoom * 100)}%`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setRealScaleMode(false);
                    setZoom((z) => Math.min(2.5, Math.round((z + 0.15) * 100) / 100));
                  }}
                  aria-label="Zoom in"
                  className="rounded-md p-1 text-zinc-700 hover:bg-white"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleFitToContainer}
                title={isZh ? '适配当前窗口' : 'Fit pattern in view'}
                className="rounded-lg px-2 py-1 font-bold text-zinc-700 hover:bg-zinc-100"
              >
                {isZh ? '适配' : 'Fit'}
              </button>

              <button
                type="button"
                onClick={() => setRealScaleMode((v) => !v)}
                title={
                  isZh
                    ? `按 ${pdfSize}mm 实物物理尺寸 1:1 显示`
                    : `Toggle 1:1 physical screen size (${pdfSize}mm)`
                }
                className={`hidden items-center gap-1 rounded-lg px-2 py-1 font-bold transition md:inline-flex ${
                  realScaleMode
                    ? 'bg-teal-600 text-white'
                    : 'text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                <Ruler className="h-3 w-3" />
                1:1
              </button>
            </div>
          </div>
          )}
        </div>

        {/* DESKTOP RIGHT SIDEBAR (lg+, collapsible; switches automatically to PlayModePanel!) */}
        {desktopRightOpen && (
          <aside className="hidden w-[276px] shrink-0 flex-col border-l border-zinc-200/80 bg-white p-3 lg:flex">
            {renderInspectorBody()}
          </aside>
        )}
      </div>

      {/* ==================== MOBILE BOTTOM THUMB DOCK (<768px) ==================== */}
      <div className="relative z-20 border-t border-zinc-200 bg-white px-2 py-1.5 md:hidden">
        {workspaceMode === 'edit' && (
          <div className="space-y-1.5">
            {/* One-Handed Quick Used-Color Strip (swap active brush without opening drawer!) */}
            {bom.length > 0 && (
              <div
                className="studio-no-scrollbar flex items-center gap-1 overflow-x-auto pb-0.5"
                aria-label={isZh ? '本图在用色快捷条' : 'Quick used colors strip'}
              >
                {bom.map((item) => {
                  const selected = item.color.code === activeColor.code;
                  return (
                    <button
                      key={item.color.code}
                      type="button"
                      onClick={() => {
                        setActiveColorCode(item.color.code);
                        if (tool === 'eraser' || tool === 'pan') setTool('pencil');
                      }}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-1.5 py-0.5 font-mono text-[10px] font-bold transition active:scale-95 ${
                        selected
                          ? 'border-zinc-900 bg-zinc-900 text-white shadow-2xs'
                          : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100'
                      }`}
                    >
                      <span
                        className="h-3 w-3 rounded-full border border-black/20"
                        style={{ backgroundColor: item.color.hex }}
                      />
                      <span>{item.color.code}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between gap-1">
            {/* Active Color Picker Trigger → opens Palette/BOM Bottom Sheet */}
            <button
              type="button"
              onClick={() => {
                setRightTab('palette');
                setMobileDrawerOpen(true);
              }}
              aria-label={isZh ? '换色与物料清单' : 'Switch bead color & bead list'}
              title={isZh ? '点击展开色板与物料清单' : 'Tap to open palette & bead list'}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-2 py-1 text-xs font-bold text-zinc-900 shadow-xs transition hover:border-zinc-400 hover:bg-zinc-50 active:scale-95"
            >
              <span
                className="h-4 w-4 shrink-0 rounded-full border border-black/20 shadow-2xs"
                style={{ backgroundColor: activeColor.hex }}
              />
              <span className="flex flex-col items-start leading-none">
                <span className="font-mono text-[11px] font-extrabold text-zinc-900">
                  {activeColor.code}
                </span>
                <span className="mt-0.5 text-[9px] font-semibold text-zinc-500">
                  {isZh ? '换色' : 'Color'}
                </span>
              </span>
              <ChevronUp className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            </button>

            <div className="flex items-center gap-0.5">
              {(
                [
                  { id: 'pencil', icon: <Pencil className="h-4 w-4" />, label: isZh ? '画笔' : 'Draw' },
                  { id: 'eraser', icon: <Eraser className="h-4 w-4" />, label: isZh ? '橡皮' : 'Erase' },
                  { id: 'bucket', icon: <PaintBucket className="h-4 w-4" />, label: isZh ? '填充' : 'Fill' },
                  { id: 'eyedropper', icon: <Pipette className="h-4 w-4" />, label: isZh ? '吸管' : 'Pick' },
                  { id: 'pan', icon: <Hand className="h-4 w-4" />, label: isZh ? '拖动' : 'Pan' },
                ] as const
              ).map((tb) => (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => setTool(tb.id)}
                  aria-label={tb.label}
                  className={`flex h-8 w-8 items-center justify-center rounded-xl transition sm:h-9 sm:w-9 ${
                    tool === tb.id
                      ? 'bg-zinc-900 text-white'
                      : 'text-zinc-600 hover:bg-zinc-100'
                  }`}
                >
                  {tb.icon}
                </button>
              ))}

              <button
                type="button"
                disabled={undoStack.length === 0}
                onClick={handleUndo}
                aria-label={isZh ? '撤销' : 'Undo'}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-600 disabled:opacity-30 sm:h-9 sm:w-9"
              >
                <Undo2 className="h-4 w-4" />
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowMoreToolsMenu((v) => !v)}
                  aria-label={isZh ? '更多工具' : 'More tools'}
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-600 hover:bg-zinc-100 sm:h-9 sm:w-9"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
                {moreToolsPresence.mounted && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setShowMoreToolsMenu(false)}
                    />
                    <div
                      data-state={moreToolsPresence.state}
                      className="studio-popover-up absolute right-0 bottom-full z-40 mb-2 w-48 rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-xl"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setTool('replace');
                          setShowMoreToolsMenu(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-zinc-800 hover:bg-zinc-100"
                      >
                        <Replace className="h-3.5 w-3.5" />
                        {isZh ? '全局换色 (R)' : 'Swap Color (R)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreToolsMenu(false);
                          refFileInputRef.current?.click();
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-amber-800 hover:bg-amber-50"
                      >
                        <Layers className="h-3.5 w-3.5" />
                        {isZh ? '垫入参考图' : 'Reference Image'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleToggleClearOutline();
                          setShowMoreToolsMenu(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-sky-700 hover:bg-sky-50"
                      >
                        <ShieldPlus className="h-3.5 w-3.5" />
                        {hasClearBeads
                          ? isZh
                            ? '移除透明加固边'
                            : 'Strip Clear Edge'
                          : isZh
                            ? '外缘透明豆加固'
                            : 'Clear Edge'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleFlipHorizontal();
                          setShowMoreToolsMenu(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-zinc-700 hover:bg-zinc-100"
                      >
                        <FlipHorizontal2 className="h-3.5 w-3.5" />
                        {isZh ? '水平镜像' : 'Flip Horizontal'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRightTab('bom');
                          setMobileDrawerOpen(true);
                          setShowMoreToolsMenu(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-bold text-zinc-700 hover:bg-zinc-100"
                      >
                        <Palette className="h-3.5 w-3.5" />
                        {isZh ? `物料清单 (${bom.length}色)` : `Bead List (${bom.length})`}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
            </div>
          </div>
        )}

        {workspaceMode === 'preview' && (
          <div className="flex items-center justify-between gap-1 overflow-x-auto">
            {modeButtons.map((mb) => (
              <button
                key={mb.id}
                type="button"
                onClick={() => {
                  setRenderMode(mb.id);
                  if (mb.id !== 'grid') setLastPreviewMode(mb.id);
                }}
                className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold ${
                  renderMode === mb.id
                    ? 'bg-zinc-900 text-white'
                    : 'bg-zinc-100 text-zinc-600'
                }`}
              >
                {mb.icon}
                {mb.label}
              </button>
            ))}
          </div>
        )}

        {workspaceMode === 'play' && (
          <div className="flex items-center gap-1.5">
            <div className="relative min-w-0 flex-1">
              <div className="studio-no-scrollbar flex items-center gap-1.5 overflow-x-auto py-0.5 pr-4">
                {playStats.byColor.map((item) => {
                  const isSpot = spotlightCode === item.color.code;
                  const isComplete = item.done >= item.total && item.total > 0;
                  return (
                    <button
                      key={item.color.code}
                      type="button"
                      onClick={() =>
                        setSpotlightCode(isSpot ? null : item.color.code)
                      }
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition active:scale-95 ${
                        isSpot
                          ? 'border-zinc-900 bg-zinc-900 text-white'
                          : isComplete
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 opacity-75'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-900'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-black/20"
                        style={{ backgroundColor: item.color.hex }}
                      />
                      <span className="font-mono">{item.color.code}</span>
                      <span className="font-mono text-[10px] opacity-80">
                        {item.done}/{item.total}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-5 bg-gradient-to-l from-white to-transparent"
              />
            </div>
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-2xs"
            >
              <span>{isZh ? '清单' : 'List'}</span>
              <ChevronUp className="h-3.5 w-3.5 opacity-90" />
            </button>
          </div>
        )}
      </div>

      {/* ==================== MOBILE BOTTOM SHEET / TABLET SLIDE-OVER DRAWER ==================== */}
      {mobileDrawerPresence.mounted && (
        <div
          data-state={mobileDrawerPresence.state}
          style={mobileDrawerSwipe.backdropStyle}
          className="studio-backdrop fixed inset-0 z-50 flex items-end justify-end bg-zinc-950/45 backdrop-blur-[2px] md:items-stretch lg:hidden"
          onClick={closeMobileDrawer}
        >
          <div
            data-state={mobileDrawerPresence.state}
            style={mobileDrawerSwipe.sheetStyle}
            className="studio-drawer-responsive flex h-[72dvh] w-full flex-col rounded-t-3xl bg-white p-4 pt-0 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl md:h-full md:w-[320px] md:rounded-none md:rounded-l-2xl md:p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              {...mobileDrawerSwipe.handleProps}
              className="touch-none select-none cursor-grab pt-2.5 active:cursor-grabbing md:cursor-auto md:pt-0"
            >
              <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-zinc-300 md:hidden" />
              <div className="mb-2 flex items-center justify-between border-b border-zinc-100 pb-2">
                <span className="text-xs font-extrabold text-zinc-900">
                  {workspaceMode === 'play'
                    ? isZh
                      ? '拼豆进度、分板与 1:1 透光校准'
                      : 'Play Progress, Boards & 1:1 Lightbox'
                    : isZh
                      ? '色板与实时物料单'
                      : 'Color Palette & Bead List'}
                </span>
                <button
                  type="button"
                  onClick={closeMobileDrawer}
                  aria-label={isZh ? '关闭' : 'Close'}
                  className="rounded-lg p-1 text-zinc-500 transition hover:bg-zinc-100 active:scale-95"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1">{renderInspectorBody()}</div>
          </div>
        </div>
      )}

      {/* ==================== SETTINGS POPOVER / BOTTOM SHEET ==================== */}
      <StudioSettingsPopover
        open={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        locale={locale}
        title={title}
        onTitleChange={setTitle}
        brand={brand}
        onBrandChange={handleBrandChange}
        mixBrands={mixBrands}
        onToggleMixBrand={handleToggleMixBrand}
        setFilter={setFilter}
        onSetFilterChange={setSetFilter}
        fullBrandColors={fullBrandColors}
        ownedCodes={ownedCodes}
        onToggleStashCode={toggleStashCode}
        onPersistStash={persistStash}
        width={width}
        height={height}
        lockAspect={lockAspect}
        hasSourceImage={Boolean(sourceImage)}
        imageAspect={imageAspect}
        onResize={handleResizeDimensions}
        onSetBoardSplit={setBoardSplit}
        onSetPdfSize={setPdfSize}
        onBlankCanvas={() => handleBlankCanvas(width, height)}
        sizeSummary={{
          miniW: stats.sizeCmMini.width,
          miniH: stats.sizeCmMini.height,
          boards52: stats.boards52.total,
          midiW: stats.sizeCmMidi.width,
          midiH: stats.sizeCmMidi.height,
          boards29: stats.boards29.total,
        }}
      />

      {/* ==================== BEAD PHOTO RECONSTRUCTOR MODAL ==================== */}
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
          setActiveBoardIndex(null);
          setWorkspaceMode('edit');
          setRenderMode('grid');
          if (suggestedTitle) setTitle(suggestedTitle);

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
      {/* ==================== MOBILE EXPORT BOTTOM SHEET ==================== */}
      {mobileExportPresence.mounted && lastMobileSaveUrlRef.current && (
        <div
          data-state={mobileExportPresence.state}
          style={mobileExportSwipe.backdropStyle}
          className="studio-backdrop fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={closeMobileExport}
          role="dialog"
          aria-modal="true"
          aria-label={isZh ? '导出图纸' : 'Export Pattern'}
        >
          <div
            data-state={mobileExportPresence.state}
            style={mobileExportSwipe.sheetStyle}
            className="studio-sheet-bottom flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              {...mobileExportSwipe.handleProps}
              className="touch-none select-none cursor-grab border-b border-zinc-100 px-4 pt-2.5 pb-2.5 active:cursor-grabbing sm:cursor-auto sm:py-3"
            >
              <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-zinc-300 sm:hidden" />
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-zinc-900">
                    {isZh ? '导出高清图纸' : 'Export Pattern'}
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    {isZh
                      ? '长按下方预览图可直接存相册，或点按钮保存'
                      : 'Long-press the preview to save to Photos, or tap below'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeMobileExport}
                  aria-label={isZh ? '关闭' : 'Close'}
                  className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-zinc-100 active:scale-95"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="studio-scroll flex-1 overflow-auto bg-zinc-100 p-3">
              <img
                src={mobileSavePreviewUrl ?? lastMobileSaveUrlRef.current}
                alt={title}
                className="mx-auto w-full rounded-xl border border-zinc-200 bg-white shadow-xs"
              />
            </div>
            <div className="space-y-2.5 border-t border-zinc-100 bg-white px-4 py-3">
              <button
                type="button"
                disabled={savingPng}
                onClick={() => void handleShareOrSaveMobilePng()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700 active:scale-[0.99] disabled:opacity-65"
              >
                {savingPng ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                {savingPng
                  ? isZh
                    ? '正在保存高清图片...'
                    : 'Saving HD Image...'
                  : isZh
                    ? '保存高清图片 (PNG)'
                    : 'Save HD Image (PNG)'}
              </button>

              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={() => void handleExportPdf()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 font-bold text-zinc-800 hover:bg-zinc-100 active:scale-[0.99] disabled:opacity-50"
                >
                  {exportingPdf ? (
                    <Loader2 className="h-4 w-4 animate-spin text-rose-600" />
                  ) : (
                    <FileDown className="h-4 w-4 text-rose-600" />
                  )}
                  {exportingPdf
                    ? isZh
                      ? '正在生成 PDF...'
                      : 'Saving PDF...'
                    : isZh
                      ? `保存 1:1 打印 PDF (${pdfSize}mm)`
                      : `Save 1:1 Print PDF (${pdfSize}mm)`}
                </button>
                <button
                  type="button"
                  onClick={() => setPdfSize((s) => (s === 5 ? 2.6 : 5))}
                  title={isZh ? '切换 2.6mm / 5mm 豆粒打印比例' : 'Toggle 2.6mm / 5mm PDF scale'}
                  className="shrink-0 rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono text-[11px] font-bold text-zinc-600 hover:bg-zinc-100"
                >
                  {isZh
                    ? pdfSize === 5
                      ? '切 2.6mm'
                      : '切 5mm'
                    : pdfSize === 5
                      ? '2.6mm'
                      : '5mm'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  handleSavePatternLocally();
                  setMobileSavePreviewUrl(null);
                  setShowPatternSwitcher(true);
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-bold text-zinc-700 hover:bg-zinc-50 active:scale-[0.99]"
              >
                <FolderOpen className="h-3.5 w-3.5 text-rose-500" />
                {isZh ? '存到「我的图纸」以便随时切换' : 'Save to My Patterns (In-App)'}
              </button>
            </div>
          </div>
        </div>
      )}

      <PatternSwitcherModal
        open={showPatternSwitcher}
        locale={locale}
        currentTitle={title}
        activeSavedId={activeSavedId}
        activeBrand={brand}
        savedPatterns={savedPatterns}
        libraryPatterns={libraryPatterns}
        onClose={() => setShowPatternSwitcher(false)}
        onSaveCurrent={(customTitle, asNewCopy) =>
          handleSavePatternLocally(customTitle, asNewCopy)
        }
        onSelectSaved={handleSelectSavedPattern}
        onDeleteSaved={handleDeleteSavedPattern}
        onSelectLibrary={handleLoadLibraryPattern}
        onNewBlank={() => handleBlankCanvas(width, height)}
      />

      <ExportToast />
    </div>
  );
}
