import { describe, expect, it } from 'vitest';
import {
  deltaE2000,
  findClosestBead,
  findTopMatches,
  getContrastText,
  gradeDeltaE,
  hexToLab,
  hexToRgb,
  rgbToHex,
} from '../color';
import { getPalette } from '../palettes';

describe('color math & CIEDE2000', () => {
  it('converts between hex and RGB accurately', () => {
    expect(hexToRgb('#FFFFFF')).toEqual([255, 255, 255]);
    expect(hexToRgb('#000000')).toEqual([0, 0, 0]);
    expect(hexToRgb('#f0a')).toEqual([255, 0, 170]);
    expect(rgbToHex(255, 106, 19)).toBe('#FF6A13');
    expect(rgbToHex(-10, 300, 128)).toBe('#00FF80');
  });

  it('computes CIEDE2000 identity, symmetry, and perceptual ordering', () => {
    const white = hexToLab('#FFFFFF');
    const nearWhite = hexToLab('#F7F7F7');
    const black = hexToLab('#000000');
    const red = hexToLab('#DC2626');
    const crimson = hexToLab('#B91C1C');

    expect(deltaE2000(white, white)).toBeCloseTo(0, 6);
    expect(deltaE2000(red, crimson)).toBeCloseTo(deltaE2000(crimson, red), 6);
    expect(deltaE2000(white, nearWhite)).toBeLessThan(3);
    expect(deltaE2000(white, black)).toBeGreaterThan(95);
    expect(deltaE2000(red, crimson)).toBeLessThan(deltaE2000(red, black));
  });

  it('grades deltaE thresholds consistently', () => {
    expect(gradeDeltaE(1.2)).toBe('exact');
    expect(gradeDeltaE(6.5)).toBe('close');
    expect(gradeDeltaE(14.0)).toBe('similar');
  });

  it('finds closest bead and sorted top matches across brands', () => {
    const perler = getPalette('perler');
    const mard = getPalette('mard');
    const pureBlack = findClosestBead(hexToLab('#000000'), perler.colors);
    expect(pureBlack.name.en.toLowerCase()).toContain('black');

    const matches = findTopMatches(pureBlack.lab, 'mard', mard.colors, 3);
    expect(matches).toHaveLength(3);
    expect(matches[0].deltaE).toBeLessThanOrEqual(matches[1].deltaE);
    expect(matches[1].deltaE).toBeLessThanOrEqual(matches[2].deltaE);
  });

  it('selects readable high-contrast text color', () => {
    expect(getContrastText('#FFFFFF')).toBe('#18181B');
    expect(getContrastText('#FFF380')).toBe('#18181B');
    expect(getContrastText('#111827')).toBe('#FFFFFF');
    expect(getContrastText('#B91C1C')).toBe('#FFFFFF');
  });
});
