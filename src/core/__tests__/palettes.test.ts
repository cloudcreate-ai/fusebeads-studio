import { describe, expect, it } from 'vitest';
import {
  BRAND_IDS,
  getClearBead,
  getFilteredColors,
  getMixedBrandColors,
  getPalette,
  PALETTE_LIST,
} from '../palettes';

describe('palettes integrity', () => {
  it('loads all 4 supported brands in expected order', () => {
    expect(BRAND_IDS).toEqual(['perler', 'artkal', 'hama', 'mard']);
    expect(PALETTE_LIST).toHaveLength(4);
  });

  it.each(BRAND_IDS)('%s palette has unique codes, valid hex, bilingual names, and 1 Clear bead', (brand) => {
    const palette = getPalette(brand);
    expect(palette.id).toBe(brand);
    expect(palette.colors.length).toBeGreaterThanOrEqual(30);
    expect(palette.beadSizesMm.length).toBeGreaterThan(0);

    const seenCodes = new Set<string>();
    let clearCount = 0;

    for (const color of palette.colors) {
      expect(color.code.trim().length).toBeGreaterThan(0);
      expect(seenCodes.has(color.code)).toBe(false);
      seenCodes.add(color.code);

      expect(color.hex).toMatch(/^#[0-9A-F]{6}$/);
      expect(color.name.en.trim().length).toBeGreaterThan(0);
      expect(color.name.zh.trim().length).toBeGreaterThan(0);
      expect(palette.colorMap[color.code]).toBe(color);

      if (color.isClear) clearCount++;
    }

    expect(clearCount).toBe(1);
    expect(getClearBead(brand).isClear).toBe(true);
  });

  it('excludes Clear beads when excludeClear=true', () => {
    for (const brand of BRAND_IDS) {
      const opaque = getFilteredColors(brand, 'full', undefined, undefined, true);
      expect(opaque.some((c) => c.isClear)).toBe(false);
      expect(opaque.length).toBe(getPalette(brand).colors.length - 1);
    }
  });

  it('filters by starter-24 and custom stash cleanly', () => {
    const starter = getFilteredColors('perler', 'starter-24');
    expect(starter.length).toBeGreaterThan(0);
    expect(starter.length).toBeLessThan(getPalette('perler').colors.length);

    const stash = getFilteredColors('perler', 'stash', undefined, new Set(['P01', 'P02']));
    expect(stash.map((c) => c.code)).toEqual(['P01', 'P02']);
  });

  it('merges multi-brand palettes cleanly without duplicate codes', () => {
    const mixed = getMixedBrandColors('perler', ['artkal'], 'full', undefined, undefined, true);
    const perlerOpaque = getFilteredColors('perler', 'full', undefined, undefined, true);
    const artkalOpaque = getFilteredColors('artkal', 'full', undefined, undefined, true);
    expect(mixed.length).toBeGreaterThan(perlerOpaque.length);
    expect(mixed.length).toBeLessThanOrEqual(perlerOpaque.length + artkalOpaque.length);
    expect(mixed.some((c) => c.brandId === 'perler')).toBe(true);
    expect(mixed.some((c) => c.brandId === 'artkal')).toBe(true);
    expect(new Set(mixed.map((c) => c.code)).size).toBe(mixed.length);
  });
});
