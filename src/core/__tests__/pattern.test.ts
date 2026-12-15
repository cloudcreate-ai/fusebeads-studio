import { describe, expect, it } from 'vitest';
import {
  computeBomFromCells,
  computeGridStats,
  resolvePatternForBrand,
  type FuseBeadPattern,
} from '../pattern';
import { BRAND_IDS, getClearBead } from '../palettes';
import { SAMPLE_PATTERNS } from '../../app/sample-patterns';

const MINI_PATTERN: FuseBeadPattern = {
  slug: 'test-heart',
  title: { en: 'Test Heart', zh: '测试爱心' },
  description: { en: 'Minimal test fixture', zh: '测试样本' },
  category: 'objects',
  difficulty: 'beginner',
  tags: { en: ['test'], zh: ['测试'] },
  width: 4,
  height: 3,
  defaultPalette: 'perler',
  legend: {
    R: '#DC2626',
    C: 'CLEAR',
  },
  grid: ['CRRC', 'RRRR', '.RR.'],
  createdAt: '2026-01-01',
};

describe('pattern resolution & stats', () => {
  it('resolves pattern cells, Clear beads, and BOM accurately for every brand', () => {
    for (const brand of BRAND_IDS) {
      const resolved = resolvePatternForBrand(MINI_PATTERN, brand);
      expect(resolved.width).toBe(4);
      expect(resolved.height).toBe(3);
      expect(resolved.totalBeads).toBe(10);
      expect(resolved.cells).toHaveLength(12);
      expect(resolved.cells[0]?.code).toBe(getClearBead(brand).code);
      expect(resolved.cells[0]?.isClear).toBe(true);
      expect(resolved.cells[8]).toBeNull();
      expect(resolved.bom).toHaveLength(2);
      expect(resolved.bom[0].count).toBe(8);
      expect(resolved.bom[1].count).toBe(2);
      expect(resolved.bom[0].percentage).toBe(80);
    }
  });

  it('computes pegboard counts and 2.6mm/5mm physical sizes', () => {
    const stats = computeGridStats(30, 58, 1200);
    expect(stats.boards29).toEqual({ cols: 2, rows: 2, total: 4 });
    expect(stats.boards52).toEqual({ cols: 1, rows: 2, total: 2 });
    expect(stats.sizeCmMini).toEqual({ width: 7.8, height: 15.1 });
    expect(stats.sizeCmMidi).toEqual({ width: 15, height: 29 });
    expect(stats.estimatedMinutes).toBeGreaterThanOrEqual(10);
  });

  it('recomputes BOM from edited cell arrays', () => {
    const resolved = resolvePatternForBrand(MINI_PATTERN, 'perler');
    const bomResult = computeBomFromCells(resolved.cells);
    expect(bomResult.totalBeads).toBe(resolved.totalBeads);
    expect(bomResult.bom.map((b) => b.count)).toEqual([8, 2]);
  });

  it('validates all bundled sample patterns have exact grid dimensions and defined legend keys', () => {
    expect(SAMPLE_PATTERNS.length).toBeGreaterThanOrEqual(4);
    for (const pattern of SAMPLE_PATTERNS) {
      expect(pattern.grid).toHaveLength(pattern.height);
      for (const row of pattern.grid) {
        expect(row).toHaveLength(pattern.width);
        for (const ch of row) {
          if (ch === '.' || ch === ' ') continue;
          expect(pattern.legend[ch], `Missing legend symbol "${ch}" in ${pattern.slug}`).toBeDefined();
        }
      }
      const resolved = resolvePatternForBrand(pattern, 'perler');
      expect(resolved.totalBeads).toBeGreaterThan(0);
    }
  });
});
