import type { BeadColor, BrandId } from './palettes';

export type RgbColor = [number, number, number];
export type LabColor = [number, number, number];

export function hexToRgb(hex: string): RgbColor {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/** Convert sRGB [0..255] to CIE L*a*b* (D65 reference white) */
export function rgbToLab(r: number, g: number, b: number): LabColor {
  let sr = r / 255;
  let sg = g / 255;
  let sb = b / 255;

  sr = sr > 0.04045 ? Math.pow((sr + 0.055) / 1.055, 2.4) : sr / 12.92;
  sg = sg > 0.04045 ? Math.pow((sg + 0.055) / 1.055, 2.4) : sg / 12.92;
  sb = sb > 0.04045 ? Math.pow((sb + 0.055) / 1.055, 2.4) : sb / 12.92;

  const x = (sr * 0.4124564 + sg * 0.3575761 + sb * 0.1804375) / 0.95047;
  const y = (sr * 0.2126729 + sg * 0.7151522 + sb * 0.072175) / 1.0;
  const z = (sr * 0.0193339 + sg * 0.119192 + sb * 0.9503041) / 1.08883;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);

  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function hexToLab(hex: string): LabColor {
  const [r, g, b] = hexToRgb(hex);
  return rgbToLab(r, g, b);
}

/**
 * Perceptual color difference using CIEDE2000.
 * Lower values mean closer visual match (< 2 virtually identical, < 6 very close, < 12 similar).
 */
export function deltaE2000(lab1: LabColor, lab2: LabColor): number {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;

  const avgLp = (L1 + L2) / 2;
  const C1 = Math.sqrt(a1 * a1 + b1 * b1);
  const C2 = Math.sqrt(a2 * a2 + b2 * b2);
  const avgC = (C1 + C2) / 2;

  const avgC7 = Math.pow(avgC, 7);
  const G = 0.5 * (1 - Math.sqrt(avgC7 / (avgC7 + Math.pow(25, 7))));

  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.sqrt(a1p * a1p + b1 * b1);
  const C2p = Math.sqrt(a2p * a2p + b2 * b2);
  const avgCp = (C1p + C2p) / 2;

  const rad2deg = 180 / Math.PI;
  const deg2rad = Math.PI / 180;

  const h1p =
    C1p === 0 ? 0 : (Math.atan2(b1, a1p) * rad2deg + 360) % 360;
  const h2p =
    C2p === 0 ? 0 : (Math.atan2(b2, a2p) * rad2deg + 360) % 360;

  let dhp = 0;
  if (C1p * C2p !== 0) {
    const diff = h2p - h1p;
    if (Math.abs(diff) <= 180) dhp = diff;
    else if (diff > 180) dhp = diff - 360;
    else dhp = diff + 360;
  }

  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * deg2rad) / 2);

  let avgHp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) avgHp = (h1p + h2p) / 2;
    else if (h1p + h2p < 360) avgHp = (h1p + h2p + 360) / 2;
    else avgHp = (h1p + h2p - 360) / 2;
  }

  const T =
    1 -
    0.17 * Math.cos((avgHp - 30) * deg2rad) +
    0.24 * Math.cos(2 * avgHp * deg2rad) +
    0.32 * Math.cos((3 * avgHp + 6) * deg2rad) -
    0.2 * Math.cos((4 * avgHp - 63) * deg2rad);

  const dTheta = 30 * Math.exp(-Math.pow((avgHp - 275) / 25, 2));
  const avgCp7 = Math.pow(avgCp, 7);
  const RC = 2 * Math.sqrt(avgCp7 / (avgCp7 + Math.pow(25, 7)));
  const avgLpMinus50Sq = Math.pow(avgLp - 50, 2);
  const SL = 1 + (0.015 * avgLpMinus50Sq) / Math.sqrt(20 + avgLpMinus50Sq);
  const SC = 1 + 0.045 * avgCp;
  const SH = 1 + 0.015 * avgCp * T;
  const RT = -Math.sin(2 * dTheta * deg2rad) * RC;

  const termL = dLp / SL;
  const termC = dCp / SC;
  const termH = dHp / SH;

  return Math.sqrt(termL * termL + termC * termC + termH * termH + RT * termC * termH);
}

/** Fast closest bead search in CIELAB space using CIEDE2000 */
export function findClosestBead(targetLab: LabColor, paletteColors: BeadColor[]): BeadColor {
  let best = paletteColors[0];
  let bestDist = Infinity;
  for (let i = 0; i < paletteColors.length; i++) {
    const candidate = paletteColors[i];
    const dist = deltaE2000(targetLab, candidate.lab);
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best;
}

export function findClosestBeadFromRgb(
  r: number,
  g: number,
  b: number,
  paletteColors: BeadColor[]
): BeadColor {
  return findClosestBead(rgbToLab(r, g, b), paletteColors);
}

export interface ColorEquivalent {
  brand: BrandId;
  color: BeadColor;
  deltaE: number;
  grade: 'exact' | 'close' | 'similar';
}

export function gradeDeltaE(deltaE: number): 'exact' | 'close' | 'similar' {
  if (deltaE <= 3.5) return 'exact';
  if (deltaE <= 9.0) return 'close';
  return 'similar';
}

export function findTopMatches(
  targetLab: LabColor,
  targetBrand: BrandId,
  colors: BeadColor[],
  limit = 3
): ColorEquivalent[] {
  return colors
    .map((color) => {
      const deltaE = deltaE2000(targetLab, color.lab);
      return {
        brand: targetBrand,
        color,
        deltaE,
        grade: gradeDeltaE(deltaE),
      };
    })
    .sort((a, b) => a.deltaE - b.deltaE)
    .slice(0, limit);
}

/** Choose readable text color (#18181B or #FFFFFF) over any bead hex color */
export function getContrastText(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#18181B' : '#FFFFFF';
}
