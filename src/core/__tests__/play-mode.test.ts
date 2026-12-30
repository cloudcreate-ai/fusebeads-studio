import { describe, expect, it } from 'vitest';
import { getPalette, type BeadColor } from '../palettes';
import {
  computeBoardGrid,
  computePatternSignature,
  computePlayStats,
  computeRunLengthBadges,
  getColorIndicesInSlice,
} from '../play-mode';

const perler = getPalette('perler');
const red = perler.colors[4];
const black = perler.colors[1];

describe('play-mode core helpers', () => {
  it('splits a 58x35 pattern into 2x2 boards of 29x29 cleanly', () => {
    const w = 58;
    const h = 35;
    const cells = new Array<BeadColor | null>(w * h).fill(null);
    cells[0] = red; // board (0, 0)
    cells[30] = black; // board (1, 0)
    cells[30 * w + 5] = red; // board (0, 1)
    cells[34 * w + 57] = black; // board (1, 1)

    const grid = computeBoardGrid(w, h, 29, cells);
    expect(grid.cols).toBe(2);
    expect(grid.rows).toBe(2);
    expect(grid.totalBoards).toBe(4);
    expect(grid.boards[0]).toMatchObject({ x0: 0, y0: 0, x1: 29, y1: 29, beadCount: 1 });
    expect(grid.boards[1]).toMatchObject({ x0: 29, y0: 0, x1: 58, y1: 29, beadCount: 1 });
    expect(grid.boards[2]).toMatchObject({ x0: 0, y0: 29, x1: 29, y1: 35, beadCount: 1 });
    expect(grid.boards[3]).toMatchObject({ x0: 29, y0: 29, x1: 58, y1: 35, beadCount: 1 });
  });

  it('computes deterministic pattern signatures that change on edits', () => {
    const cellsA: Array<BeadColor | null> = [red, black, null, red];
    const cellsB: Array<BeadColor | null> = [red, black, null, red];
    const cellsC: Array<BeadColor | null> = [red, red, null, red];

    expect(computePatternSignature(2, 2, 'perler', cellsA)).toBe(
      computePatternSignature(2, 2, 'perler', cellsB)
    );
    expect(computePatternSignature(2, 2, 'perler', cellsA)).not.toBe(
      computePatternSignature(2, 2, 'perler', cellsC)
    );
    expect(computePatternSignature(2, 2, 'perler', cellsA)).not.toBe(
      computePatternSignature(2, 2, 'mard', cellsA)
    );
  });

  it('tracks overall, per-slice, and per-color completion accurately', () => {
    const cells: Array<BeadColor | null> = [
      red, red, black, null,
      red, black, null, null,
    ];
    const checked = new Set<number>([0, 1, 2]);
    const allStats = computePlayStats(4, 2, cells, checked);
    expect(allStats.total).toBe(5);
    expect(allStats.done).toBe(3);
    expect(allStats.percent).toBe(60);

    const leftSlice = { x0: 0, y0: 0, x1: 2, y1: 2 };
    const sliceStats = computePlayStats(4, 2, cells, checked, leftSlice);
    expect(sliceStats.total).toBe(4);
    expect(sliceStats.done).toBe(2);
    expect(sliceStats.percent).toBe(50);

    const redInLeft = getColorIndicesInSlice(4, 2, cells, red.code, leftSlice);
    expect(redInLeft).toEqual([0, 1, 4]);
  });

  it('computes horizontal and non-overlapping vertical run-length badges for unchecked spotlight beads', () => {
    const w = 6;
    const h = 5;
    const cells = new Array<BeadColor | null>(w * h).fill(null);
    // Horizontal run of 5 red beads on row 0 (x=0..4)
    for (let x = 0; x < 5; x++) cells[x] = red;
    // Vertical run of 4 red beads on col 5 (y=1..4)
    for (let y = 1; y < 5; y++) cells[y * w + 5] = red;

    const badges = computeRunLengthBadges(w, h, cells, red.code, new Set());
    expect(badges).toHaveLength(2);
    expect(badges[0]).toMatchObject({ axis: 'h', startX: 0, startY: 0, length: 5, centerX: 2.5, centerY: 0.5 });
    expect(badges[1]).toMatchObject({ axis: 'v', startX: 5, startY: 1, length: 4, centerX: 5.5, centerY: 3 });

    // Checking the middle bead of the horizontal run breaks it into runs < 4 so only the vertical run remains
    const afterCheck = computeRunLengthBadges(w, h, cells, red.code, new Set([2]));
    expect(afterCheck).toHaveLength(1);
    expect(afterCheck[0].axis).toBe('v');
  });
});
