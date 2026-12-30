import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  CopyPlus,
  FolderOpen,
  PlusSquare,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { getPalette, type BeadColor, type BrandId } from '../core/palettes';
import { resolvePatternForBrand, type FuseBeadPattern } from '../core/pattern';
import type { Locale } from '../core/types';
import { useAnimatedPresence } from './useAnimatedPresence';
import { useSwipeDownToDismiss } from './useSwipeDownToDismiss';

export interface SavedLocalPattern {
  id: string;
  title: string;
  width: number;
  height: number;
  brand: BrandId;
  mixBrands?: BrandId[];
  codes: string[];
  totalBeads: number;
  updatedAt: number;
}

const SAVED_PATTERNS_KEY = 'fusebeads:my-patterns:v1';
const LAST_DRAFT_KEY = 'fusebeads:last-draft:v1';
const MAX_SAVED_PATTERNS = 60;

const VALID_BRANDS: BrandId[] = ['perler', 'artkal', 'hama', 'mard'];

export function serializeCellsToCodes(
  cells: Array<BeadColor | null>,
  primaryBrand: BrandId
): string[] {
  return cells.map((c) => {
    if (!c) return '';
    return c.brandId && c.brandId !== primaryBrand ? `${c.brandId}:${c.code}` : c.code;
  });
}

export function deserializeCodesToCells(
  codes: string[],
  width: number,
  height: number,
  primaryBrand: BrandId
): Array<BeadColor | null> {
  const total = width * height;
  const palCache = new Map<BrandId, Map<string, BeadColor>>();
  const getMap = (b: BrandId) => {
    let m = palCache.get(b);
    if (!m) {
      m = new Map(getPalette(b).colors.map((c) => [c.code, c]));
      palCache.set(b, m);
    }
    return m;
  };
  const primaryMap = getMap(primaryBrand);
  const out: Array<BeadColor | null> = new Array(total).fill(null);

  for (let i = 0; i < total && i < codes.length; i++) {
    const raw = codes[i];
    if (!raw) continue;
    const colonIdx = raw.indexOf(':');
    if (colonIdx > 0) {
      const b = raw.slice(0, colonIdx) as BrandId;
      const code = raw.slice(colonIdx + 1);
      if (VALID_BRANDS.includes(b)) {
        out[i] = getMap(b).get(code) ?? null;
        continue;
      }
    }
    out[i] = primaryMap.get(raw) ?? null;
  }
  return out;
}

export function loadSavedLocalPatterns(): SavedLocalPattern[] {
  try {
    const raw = localStorage.getItem(SAVED_PATTERNS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedLocalPattern =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.width === 'number' &&
        typeof item.height === 'number' &&
        VALID_BRANDS.includes(item.brand) &&
        Array.isArray(item.codes)
    );
  } catch {
    return [];
  }
}

export function persistSavedLocalPatterns(patterns: SavedLocalPattern[]): boolean {
  try {
    localStorage.setItem(
      SAVED_PATTERNS_KEY,
      JSON.stringify(patterns.slice(0, MAX_SAVED_PATTERNS))
    );
    return true;
  } catch {
    return false;
  }
}

export function loadLastDraftPattern(): SavedLocalPattern | null {
  try {
    const raw = localStorage.getItem(LAST_DRAFT_KEY);
    if (!raw) return null;
    const item = JSON.parse(raw);
    if (
      item &&
      typeof item.width === 'number' &&
      typeof item.height === 'number' &&
      VALID_BRANDS.includes(item.brand) &&
      Array.isArray(item.codes)
    ) {
      return item as SavedLocalPattern;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveLastDraftPattern(draft: SavedLocalPattern): void {
  try {
    localStorage.setItem(LAST_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // ignore quota errors
  }
}

function MiniPatternCanvas({
  width,
  height,
  cells,
}: {
  width: number;
  height: number;
  cells: Array<BeadColor | null>;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const size = 96;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, size, size);
    const pad = 6;
    const maxDim = Math.max(width, height, 1);
    const cellPx = (size - pad * 2) / maxDim;
    const offsetX = (size - width * cellPx) / 2;
    const offsetY = (size - height * cellPx) / 2;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const bead = cells[y * width + x];
        if (!bead) continue;
        ctx.fillStyle = bead.hex;
        const px = offsetX + x * cellPx;
        const py = offsetY + y * cellPx;
        ctx.fillRect(px, py, Math.ceil(cellPx), Math.ceil(cellPx));
      }
    }
  }, [width, height, cells]);

  return (
    <canvas
      ref={ref}
      className="h-full w-full object-contain"
      style={{ imageRendering: 'pixelated' }}
    />
  );
}

function brandShortLabel(b: BrandId): string {
  switch (b) {
    case 'perler':
      return 'Perler';
    case 'artkal':
      return 'Artkal';
    case 'hama':
      return 'Hama';
    case 'mard':
      return 'MARD';
  }
}

export interface PatternSwitcherModalProps {
  open: boolean;
  locale: Locale;
  currentTitle: string;
  activeSavedId: string | null;
  activeBrand: BrandId;
  savedPatterns: SavedLocalPattern[];
  libraryPatterns: FuseBeadPattern[];
  onClose: () => void;
  onSaveCurrent: (customTitle: string, asNewCopy: boolean) => void;
  onSelectSaved: (pattern: SavedLocalPattern) => void;
  onDeleteSaved: (id: string) => void;
  onSelectLibrary: (pattern: FuseBeadPattern) => void;
  onNewBlank: () => void;
}

export default function PatternSwitcherModal({
  open,
  locale,
  currentTitle,
  activeSavedId,
  activeBrand,
  savedPatterns,
  libraryPatterns,
  onClose,
  onSaveCurrent,
  onSelectSaved,
  onDeleteSaved,
  onSelectLibrary,
  onNewBlank,
}: PatternSwitcherModalProps) {
  const isZh = locale === 'zh';
  const presence = useAnimatedPresence(open, 220);
  const swipe = useSwipeDownToDismiss({ open, onClose });

  const [tab, setTab] = useState<'mine' | 'starter'>(
    savedPatterns.length > 0 ? 'mine' : 'starter'
  );
  const [draftTitle, setDraftTitle] = useState(currentTitle);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDraftTitle(currentTitle);
      setConfirmDeleteId(null);
      if (savedPatterns.length > 0) {
        setTab('mine');
      }
    }
  }, [open, currentTitle, savedPatterns.length]);

  const savedCellsMap = useMemo(() => {
    const map = new Map<string, Array<BeadColor | null>>();
    for (const p of savedPatterns) {
      map.set(p.id, deserializeCodesToCells(p.codes, p.width, p.height, p.brand));
    }
    return map;
  }, [savedPatterns]);

  const libraryCellsMap = useMemo(() => {
    const map = new Map<string, { cells: Array<BeadColor | null>; totalBeads: number }>();
    for (const p of libraryPatterns) {
      const resolved = resolvePatternForBrand(p, activeBrand);
      map.set(p.slug, { cells: resolved.cells, totalBeads: resolved.totalBeads });
    }
    return map;
  }, [libraryPatterns, activeBrand]);

  if (!presence.mounted) return null;

  const isEditingExisting = Boolean(
    activeSavedId && savedPatterns.some((p) => p.id === activeSavedId)
  );

  return (
    <div
      data-state={presence.state}
      style={swipe.backdropStyle}
      className="studio-backdrop fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isZh ? '切换图纸' : 'Switch Pattern'}
    >
      <div
        data-state={presence.state}
        style={swipe.sheetStyle}
        className="studio-sheet-bottom flex max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag Handle + Header */}
        <div
          {...swipe.handleProps}
          className="touch-none select-none cursor-grab border-b border-zinc-100 px-4 pt-2.5 pb-2.5 active:cursor-grabbing sm:cursor-auto sm:py-3"
        >
          <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-zinc-300 sm:hidden" />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-rose-600" />
              <h3 className="text-sm font-extrabold text-zinc-900">
                {isZh ? '切换图纸' : 'Switch Pattern'}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100"
              aria-label={isZh ? '关闭' : 'Close'}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Save Current Pattern into App Storage */}
        <div className="border-b border-zinc-100 bg-rose-50/40 px-4 py-2.5">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder={isZh ? '给当前图纸起个名字...' : 'Name this pattern...'}
              className="min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-900 outline-none focus:border-zinc-900"
            />
            <button
              type="button"
              onClick={() => {
                onSaveCurrent(draftTitle.trim() || currentTitle, false);
                setTab('mine');
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-zinc-800 active:scale-95"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              {isEditingExisting
                ? isZh
                  ? '更新保存'
                  : 'Update'
                : isZh
                  ? '保存图纸'
                  : 'Save'}
            </button>
            {isEditingExisting && (
              <button
                type="button"
                onClick={() => {
                  onSaveCurrent(draftTitle.trim() || currentTitle, true);
                  setTab('mine');
                }}
                title={isZh ? '另存为新图纸' : 'Save as new copy'}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-bold text-zinc-700 hover:bg-zinc-50 active:scale-95"
              >
                <CopyPlus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{isZh ? '另存' : 'Copy'}</span>
              </button>
            )}
          </div>
          <p className="mt-1 text-[10.5px] text-zinc-500">
            {isZh
              ? '图纸直接保存在应用本地空间，离线随时切换继续画'
              : 'Saved locally inside the app — switch anytime, 100% offline'}
          </p>
        </div>

        {/* 2 Tabs: My Patterns vs Starter Patterns */}
        <div className="flex items-center justify-between gap-2 border-b border-zinc-100 px-4 py-2">
          <div className="grid flex-1 grid-cols-2 rounded-xl border border-zinc-200 bg-zinc-100/80 p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setTab('mine')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 transition ${
                tab === 'mine'
                  ? 'bg-white text-zinc-900 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5 text-rose-500" />
              {isZh ? `我的图纸 (${savedPatterns.length})` : `My Patterns (${savedPatterns.length})`}
            </button>
            <button
              type="button"
              onClick={() => setTab('starter')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 transition ${
                tab === 'starter'
                  ? 'bg-white text-zinc-900 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              {isZh
                ? `精选图纸 (${libraryPatterns.length})`
                : `Starter (${libraryPatterns.length})`}
            </button>
          </div>
        </div>

        {/* Scrollable Pattern Grid */}
        <div className="studio-scroll flex-1 overflow-y-auto bg-zinc-50/70 p-3">
          {tab === 'mine' ? (
            savedPatterns.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-300 bg-white px-5 py-10 text-center">
                <FolderOpen className="h-8 w-8 text-zinc-300" />
                <p className="mt-2 text-xs font-bold text-zinc-700">
                  {isZh ? '还没有保存过自己的图纸' : 'No saved patterns yet'}
                </p>
                <p className="mt-1 text-[11px] text-zinc-500">
                  {isZh
                    ? '点上方「保存图纸」即可把当前作品存进手机应用本地，随时切回来接着画。'
                    : 'Tap Save above to keep your current pattern inside the app.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {savedPatterns.map((p) => {
                  const isActive = p.id === activeSavedId;
                  const previewCells = savedCellsMap.get(p.id) ?? [];
                  const isConfirming = confirmDeleteId === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-white transition ${
                        isActive
                          ? 'border-rose-500 ring-2 ring-rose-500/20'
                          : 'border-zinc-200 hover:border-zinc-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSaved(p);
                          onClose();
                        }}
                        className="flex flex-1 flex-col text-left"
                      >
                        <div className="bg-pegboard relative flex aspect-square w-full items-center justify-center p-2">
                          <MiniPatternCanvas
                            width={p.width}
                            height={p.height}
                            cells={previewCells}
                          />
                          {isActive && (
                            <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-0.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[9.5px] font-bold text-white shadow-2xs">
                              <Check className="h-2.5 w-2.5" />
                              {isZh ? '当前' : 'Active'}
                            </span>
                          )}
                        </div>
                        <div className="p-2">
                          <div className="truncate text-xs font-bold text-zinc-900">
                            {p.title}
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] text-zinc-500">
                            {p.width}×{p.height} · {brandShortLabel(p.brand)} · {p.totalBeads}
                          </div>
                        </div>
                      </button>

                      {/* Delete Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isConfirming) {
                            onDeleteSaved(p.id);
                            setConfirmDeleteId(null);
                          } else {
                            setConfirmDeleteId(p.id);
                          }
                        }}
                        aria-label={isZh ? '删除图纸' : 'Delete pattern'}
                        className={`absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-[10px] font-bold shadow-2xs transition ${
                          isConfirming
                            ? 'bg-rose-600 text-white'
                            : 'bg-white/90 text-zinc-500 hover:bg-rose-50 hover:text-rose-600'
                        }`}
                      >
                        <Trash2 className="h-3 w-3" />
                        {isConfirming && (isZh ? '确认删' : 'Delete?')}
                      </button>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {libraryPatterns.map((p) => {
                const info = libraryCellsMap.get(p.slug);
                return (
                  <button
                    key={p.slug}
                    type="button"
                    onClick={() => {
                      onSelectLibrary(p);
                      onClose();
                    }}
                    className="flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white text-left transition hover:border-zinc-400 active:scale-[0.98]"
                  >
                    <div className="bg-pegboard flex aspect-square w-full items-center justify-center p-2">
                      {info && (
                        <MiniPatternCanvas
                          width={p.width}
                          height={p.height}
                          cells={info.cells}
                        />
                      )}
                    </div>
                    <div className="p-2">
                      <div className="truncate text-xs font-bold text-zinc-900">
                        {p.title[locale]}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-zinc-500">
                        {p.width}×{p.height} · {info?.totalBeads ?? 0}
                        {isZh ? '豆' : ' beads'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer: New Blank Canvas */}
        <div className="border-t border-zinc-100 bg-white px-4 py-2.5">
          <button
            type="button"
            onClick={() => {
              onNewBlank();
              onClose();
            }}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 py-2 text-xs font-bold text-zinc-700 hover:bg-zinc-100"
          >
            <PlusSquare className="h-3.5 w-3.5 text-zinc-500" />
            {isZh ? '新建空白画布' : 'New Blank Canvas'}
          </button>
        </div>
      </div>
    </div>
  );
}
