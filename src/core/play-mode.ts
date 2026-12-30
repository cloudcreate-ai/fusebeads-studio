import type { BeadColor, BrandId } from './palettes';

export interface BoardSlice {
  index: number;
  boardCol: number;
  boardRow: number;
  x0: number;
  y0: number;
  x1: number; // exclusive
  y1: number; // exclusive
  width: number;
  height: number;
  beadCount: number;
}

export interface BoardGridLayout {
  boardSize: number;
  cols: number;
  rows: number;
  totalBoards: number;
  boards: BoardSlice[];
}

export interface ColorPlayStat {
  color: BeadColor;
  total: number;
  done: number;
}

export interface PlayStats {
  total: number;
  done: number;
  percent: number;
  byColor: ColorPlayStat[];
}

/**
 * Splits a pattern grid into standard physical pegboard tiles (e.g. 29x29 Midi or 52x52 Mini).
 */
export function computeBoardGrid(
  width: number,
  height: number,
  boardSize: number,
  cells: Array<BeadColor | null>
): BoardGridLayout {
  const safeBoard = Math.max(1, Math.floor(boardSize));
  const cols = Math.max(1, Math.ceil(width / safeBoard));
  const rows = Math.max(1, Math.ceil(height / safeBoard));
  const boards: BoardSlice[] = [];

  let idx = 0;
  for (let br = 0; br < rows; br++) {
    for (let bc = 0; bc < cols; bc++) {
      const x0 = bc * safeBoard;
      const y0 = br * safeBoard;
      const x1 = Math.min(width, x0 + safeBoard);
      const y1 = Math.min(height, y0 + safeBoard);

      let beadCount = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          if (cells[y * width + x]) beadCount++;
        }
      }

      boards.push({
        index: idx,
        boardCol: bc,
        boardRow: br,
        x0,
        y0,
        x1,
        y1,
        width: x1 - x0,
        height: y1 - y0,
        beadCount,
      });
      idx++;
    }
  }

  return {
    boardSize: safeBoard,
    cols,
    rows,
    totalBoards: boards.length,
    boards,
  };
}

/**
 * Deterministic lightweight FNV-1a signature for persisting Play Mode check-off progress per pattern.
 */
export function computePatternSignature(
  width: number,
  height: number,
  brand: BrandId,
  cells: Array<BeadColor | null>
): string {
  let hash = 2166136261;
  const feed = (str: string) => {
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
  };

  feed(`${brand}:${width}x${height}:`);
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    feed(c ? c.code : '.');
    feed(',');
  }

  return `${brand}-${width}x${height}-${(hash >>> 0).toString(36)}`;
}

/**
 * Calculates overall and per-color completion progress for either the full pattern or a single board slice.
 */
export function computePlayStats(
  width: number,
  height: number,
  cells: Array<BeadColor | null>,
  checkedSet: ReadonlySet<number>,
  slice?: Pick<BoardSlice, 'x0' | 'y0' | 'x1' | 'y1'> | null
): PlayStats {
  const x0 = slice ? Math.max(0, slice.x0) : 0;
  const y0 = slice ? Math.max(0, slice.y0) : 0;
  const x1 = slice ? Math.min(width, slice.x1) : width;
  const y1 = slice ? Math.min(height, slice.y1) : height;

  let total = 0;
  let done = 0;
  const colorMap = new Map<string, ColorPlayStat>();

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const idx = y * width + x;
      const bead = cells[idx];
      if (!bead) continue;
      total++;
      const isDone = checkedSet.has(idx);
      if (isDone) done++;

      const existing = colorMap.get(bead.code);
      if (existing) {
        existing.total++;
        if (isDone) existing.done++;
      } else {
        colorMap.set(bead.code, {
          color: bead,
          total: 1,
          done: isDone ? 1 : 0,
        });
      }
    }
  }

  const byColor = Array.from(colorMap.values()).sort((a, b) => {
    // Incomplete colors first, then highest remaining count
    const aLeft = a.total - a.done;
    const bLeft = b.total - b.done;
    if ((aLeft === 0) !== (bLeft === 0)) return aLeft === 0 ? 1 : -1;
    if (b.total !== a.total) return b.total - a.total;
    return a.color.code.localeCompare(b.color.code);
  });

  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return { total, done, percent, byColor };
}

/**
 * Returns all cell indices matching a specific color code inside the optional board slice.
 */
export function getColorIndicesInSlice(
  width: number,
  height: number,
  cells: Array<BeadColor | null>,
  colorCode: string,
  slice?: Pick<BoardSlice, 'x0' | 'y0' | 'x1' | 'y1'> | null
): number[] {
  const x0 = slice ? Math.max(0, slice.x0) : 0;
  const y0 = slice ? Math.max(0, slice.y0) : 0;
  const x1 = slice ? Math.min(width, slice.x1) : width;
  const y1 = slice ? Math.min(height, slice.y1) : height;
  const indices: number[] = [];

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const idx = y * width + x;
      if (cells[idx]?.code === colorCode) {
        indices.push(idx);
      }
    }
  }
  return indices;
}

export interface RunLengthBadge {
  axis: 'h' | 'v';
  startX: number; // local slice col
  startY: number; // local slice row
  length: number;
  centerX: number; // in local cell coordinates
  centerY: number; // in local cell coordinates
}

/**
 * Finds contiguous horizontal and vertical runs of >= minRun unchecked beads for `targetCode`
 * inside the visible slice, so crafters in Play Mode never have to count long stretches by eye.
 */
export function computeRunLengthBadges(
  width: number,
  height: number,
  cells: Array<BeadColor | null>,
  targetCode: string | null,
  checkedSet: ReadonlySet<number>,
  slice?: Pick<BoardSlice, 'x0' | 'y0' | 'x1' | 'y1'> | null,
  minRun = 4
): RunLengthBadge[] {
  if (!targetCode) return [];
  const x0 = slice ? Math.max(0, slice.x0) : 0;
  const y0 = slice ? Math.max(0, slice.y0) : 0;
  const x1 = slice ? Math.min(width, slice.x1) : width;
  const y1 = slice ? Math.min(height, slice.y1) : height;
  const viewW = x1 - x0;
  const viewH = y1 - y0;
  if (viewW <= 0 || viewH <= 0) return [];

  const isMatch = (lx: number, ly: number) => {
    const idx = (y0 + ly) * width + (x0 + lx);
    return !checkedSet.has(idx) && cells[idx]?.code === targetCode;
  };

  const badges: RunLengthBadge[] = [];
  const coveredH = new Uint8Array(viewW * viewH);

  // 1. Horizontal runs (row by row)
  for (let ly = 0; ly < viewH; ly++) {
    let lx = 0;
    while (lx < viewW) {
      if (!isMatch(lx, ly)) {
        lx++;
        continue;
      }
      const start = lx;
      while (lx < viewW && isMatch(lx, ly)) lx++;
      const len = lx - start;
      if (len >= minRun) {
        badges.push({
          axis: 'h',
          startX: start,
          startY: ly,
          length: len,
          centerX: start + len / 2,
          centerY: ly + 0.5,
        });
        for (let k = start; k < lx; k++) coveredH[ly * viewW + k] = 1;
      }
    }
  }

  // 2. Vertical runs (only when not predominantly covered by horizontal runs)
  for (let lx = 0; lx < viewW; lx++) {
    let ly = 0;
    while (ly < viewH) {
      if (!isMatch(lx, ly)) {
        ly++;
        continue;
      }
      const start = ly;
      while (ly < viewH && isMatch(lx, ly)) ly++;
      const len = ly - start;
      if (len >= minRun) {
        let overlap = 0;
        for (let k = start; k < ly; k++) {
          if (coveredH[k * viewW + lx]) overlap++;
        }
        if (overlap < len / 2) {
          badges.push({
            axis: 'v',
            startX: lx,
            startY: start,
            length: len,
            centerX: lx + 0.5,
            centerY: start + len / 2,
          });
        }
      }
    }
  }

  return badges;
}
