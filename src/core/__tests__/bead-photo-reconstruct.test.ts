import { describe, expect, it } from 'vitest';
import {
  estimateBeadPitchLocalAutocorr,
  reconstructBeadPhotoFromRgba,
} from '../bead-photo-reconstruct';

/**
 * Render a synthetic flat-melted bead craft photo on a warm-tinted grey desk
 * with optional slight glitter speckles and indoor warm color cast.
 */
function renderSyntheticBeadPhoto(
  grid: string[],
  colorMap: Record<string, [number, number, number]>,
  pitch: number,
  marginBeads = 2,
  warmCast = false
) {
  const rows = grid.length;
  const cols = grid[0].length;
  const imgW = (cols + marginBeads * 2) * pitch;
  const imgH = (rows + marginBeads * 2) * pitch;
  const rgba = new Uint8ClampedArray(imgW * imgH * 4);
  const desk: [number, number, number] = [170, 162, 155];

  for (let y = 0; y < imgH; y++) {
    const gr = Math.floor(y / pitch) - marginBeads;
    for (let x = 0; x < imgW; x++) {
      const gc = Math.floor(x / pitch) - marginBeads;
      const idx = (y * imgW + x) * 4;
      const ch = gr >= 0 && gr < rows && gc >= 0 && gc < cols ? grid[gr][gc] : '.';
      const base = ch === '.' ? desk : colorMap[ch] ?? desk;

      // Subtle seam darkening at cell borders + optional warm indoor cast
      const lx = x % pitch;
      const ly = y % pitch;
      const onSeam = lx === 0 || ly === 0;
      const seamFactor = onSeam && ch !== '.' ? 0.88 : 1;
      const r = Math.min(255, Math.round(base[0] * seamFactor * (warmCast ? 0.96 : 1)));
      const g = Math.min(255, Math.round(base[1] * seamFactor * (warmCast ? 0.90 : 1)));
      const b = Math.min(255, Math.round(base[2] * seamFactor * (warmCast ? 0.88 : 1)));

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }
  return { rgba, imgW, imgH };
}

describe('bead-photo-reconstruct', () => {
  const heartGrid = [
    '..KKKK...KKKK..',
    '.KRRRRK.KRRRRK.',
    'KRWWRRRKRRRRRRK',
    'KRWRRRRRRRRRRRK',
    'KRWRRRRRRRRRRRK',
    'KRRRRRRRRRRRRRK',
    'KRRRRRRRRRRRRRK',
    '.KRRRRRRRRRRRK.',
    '..KRRRRRRRRRK..',
    '...KRRRRRRRK...',
    '....KRRRRRK....',
    '.....KRRRK.....',
    '......KRK......',
    '.......K.......',
  ];

  const colors: Record<string, [number, number, number]> = {
    K: [24, 24, 27],
    R: [217, 39, 46],
    W: [255, 255, 255],
  };

  it('auto-detects exact bead pitch and reconstructs grid dimensions & colors', () => {
    const { rgba, imgW, imgH } = renderSyntheticBeadPhoto(heartGrid, colors, 14, 2, true);

    const rgb = new Float32Array(imgW * imgH * 3);
    for (let i = 0; i < imgW * imgH; i++) {
      rgb[i * 3] = rgba[i * 4];
      rgb[i * 3 + 1] = rgba[i * 4 + 1];
      rgb[i * 3 + 2] = rgba[i * 4 + 2];
    }

    const roughPitch = estimateBeadPitchLocalAutocorr(rgb, imgW, imgH);
    expect(Math.abs(roughPitch - 14)).toBeLessThanOrEqual(1);

    const res = reconstructBeadPhotoFromRgba(rgba, imgW, imgH, {
      brand: 'perler',
      maxColors: 6,
      autoWhiteBalance: true,
      removeBackground: true,
    });

    expect(Math.abs(res.detectedPitchPx - 14)).toBeLessThanOrEqual(1);
    expect(res.width).toBe(15);
    expect(res.height).toBe(14);
    expect(res.beadCount).toBeGreaterThanOrEqual(138);
    expect(res.beadCount).toBeLessThanOrEqual(148);
    expect(res.colorCount).toBeLessThanOrEqual(4);

    // Check that the top-left white highlight was preserved as white despite warm cast
    const highlightBead = res.cells[2 * res.width + 2];
    expect(highlightBead).not.toBeNull();
    expect(highlightBead!.lab[0]).toBeGreaterThan(88);
  });

  it('respects manual pitchOverridePx when user nudges grid density', () => {
    const { rgba, imgW, imgH } = renderSyntheticBeadPhoto(heartGrid, colors, 16, 2, false);
    const res = reconstructBeadPhotoFromRgba(rgba, imgW, imgH, {
      brand: 'mard',
      pitchOverridePx: 16,
      maxColors: 6,
    });

    expect(res.detectedPitchPx).toBe(16);
    expect(res.width).toBe(15);
    expect(res.height).toBe(14);
  });
});
