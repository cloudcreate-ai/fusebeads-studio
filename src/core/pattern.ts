import { getClearBead, getPalette, type BeadColor, type BrandId } from './palettes';
import { findClosestBead, hexToLab } from './color';

export type PatternCategory =
  | 'animals'
  | 'food'
  | 'nature'
  | 'seasonal'
  | 'objects'
  | 'decor'
  | 'emoji'
  | 'practical';
export type PatternDifficulty = 'beginner' | 'intermediate' | 'advanced';
export type BeadRenderMode = 'grid' | 'beads' | 'light-melt' | 'medium-melt' | 'flat-melt';

export interface FuseBeadPattern {
  slug: string;
  title: { en: string; zh: string };
  description: { en: string; zh: string };
  category: PatternCategory;
  difficulty: PatternDifficulty;
  tags: { en: string[]; zh: string[] };
  width: number;
  height: number;
  defaultPalette: BrandId;
  legend: Record<string, string>;
  grid: string[];
  createdAt: string;
}

export interface BomEntry {
  color: BeadColor;
  count: number;
  percentage: number;
}

export interface ResolvedPattern {
  width: number;
  height: number;
  brand: BrandId;
  /** Row-major array of BeadColor | null (null = empty cell) */
  cells: Array<BeadColor | null>;
  totalBeads: number;
  bom: BomEntry[];
  boards29: { cols: number; rows: number; total: number };
  boards52: { cols: number; rows: number; total: number };
  boards14: { cols: number; rows: number; total: number };
  sizeCmMini: { width: number; height: number };
  sizeCmMidi: { width: number; height: number };
  estimatedMinutes: number;
}

export function resolvePatternForBrand(
  pattern: FuseBeadPattern,
  brand: BrandId = pattern.defaultPalette
): ResolvedPattern {
  const palette = getPalette(brand);
  const opaqueColors = palette.colors.filter((c) => !c.isClear);
  const clearBead = getClearBead(brand);

  const symbolToBead: Record<string, BeadColor> = {};
  for (const [symbol, hex] of Object.entries(pattern.legend)) {
    if (hex.toUpperCase() === '#E8F1F8' || hex.toUpperCase() === 'CLEAR') {
      symbolToBead[symbol] = clearBead;
    } else {
      symbolToBead[symbol] = findClosestBead(hexToLab(hex), opaqueColors);
    }
  }

  const cells: Array<BeadColor | null> = new Array(pattern.width * pattern.height).fill(null);
  const counts = new Map<string, { color: BeadColor; count: number }>();
  let totalBeads = 0;

  for (let y = 0; y < pattern.height; y++) {
    const row = pattern.grid[y] ?? '';
    for (let x = 0; x < pattern.width; x++) {
      const ch = row[x];
      if (!ch || ch === '.' || ch === ' ') continue;
      const bead = symbolToBead[ch];
      if (!bead) continue;
      cells[y * pattern.width + x] = bead;
      totalBeads++;
      const existing = counts.get(bead.code);
      if (existing) existing.count++;
      else counts.set(bead.code, { color: bead, count: 1 });
    }
  }

  const bom: BomEntry[] = Array.from(counts.values())
    .sort((a, b) => b.count - a.count)
    .map((item) => ({
      color: item.color,
      count: item.count,
      percentage: totalBeads > 0 ? Math.round((item.count / totalBeads) * 1000) / 10 : 0,
    }));

  const stats = computeGridStats(pattern.width, pattern.height, totalBeads);

  return {
    width: pattern.width,
    height: pattern.height,
    brand,
    cells,
    totalBeads,
    bom,
    ...stats,
  };
}

export function computeGridStats(width: number, height: number, totalBeads: number) {
  const cols29 = Math.max(1, Math.ceil(width / 29));
  const rows29 = Math.max(1, Math.ceil(height / 29));
  const cols52 = Math.max(1, Math.ceil(width / 52));
  const rows52 = Math.max(1, Math.ceil(height / 52));
  const cols14 = Math.max(1, Math.ceil(width / 14));
  const rows14 = Math.max(1, Math.ceil(height / 14));

  return {
    boards29: { cols: cols29, rows: rows29, total: cols29 * rows29 },
    boards52: { cols: cols52, rows: rows52, total: cols52 * rows52 },
    boards14: { cols: cols14, rows: rows14, total: cols14 * rows14 },
    sizeCmMini: {
      width: Math.round(width * 0.26 * 10) / 10,
      height: Math.round(height * 0.26 * 10) / 10,
    },
    sizeCmMidi: {
      width: Math.round(width * 0.5 * 10) / 10,
      height: Math.round(height * 0.5 * 10) / 10,
    },
    estimatedMinutes: Math.max(10, Math.round(totalBeads / 14 / 5) * 5),
  };
}

export function computeBomFromCells(
  cells: Array<BeadColor | null>
): { totalBeads: number; bom: BomEntry[] } {
  const counts = new Map<string, { color: BeadColor; count: number }>();
  let totalBeads = 0;

  for (let i = 0; i < cells.length; i++) {
    const bead = cells[i];
    if (!bead) continue;
    totalBeads++;
    const existing = counts.get(bead.code);
    if (existing) existing.count++;
    else counts.set(bead.code, { color: bead, count: 1 });
  }

  const bom: BomEntry[] = Array.from(counts.values())
    .sort((a, b) => b.count - a.count)
    .map((item) => ({
      color: item.color,
      count: item.count,
      percentage: totalBeads > 0 ? Math.round((item.count / totalBeads) * 1000) / 10 : 0,
    }));

  return { totalBeads, bom };
}
