import { getMixedBrandColors, type BeadColor, type BrandId, type SetFilter } from './palettes';
import { deltaE2000, findClosestBeadFromRgb, hexToRgb } from './color';

export type BgRemovalMode = 'off' | 'white' | 'custom';

export interface ConvertOptions {
  targetWidth: number;
  targetHeight: number;
  brand: BrandId;
  /** Optional extra brands mixed into CIEDE2000 matching (e.g. Perler + Artkal) */
  mixBrands?: BrandId[];
  setFilter: SetFilter;
  excludedCodes?: Set<string>;
  ownedCodes?: Set<string>;
  maxColors: number; // 0 = unlimited
  dither: boolean;
  denoise: boolean;
  /** Nearest-neighbor 1:1 sprite mode: disables smoothing & speck denoising for pixel art */
  pixelExact?: boolean;
  brightness: number; // -50 .. +50
  contrast: number; // -50 .. +50
  saturation: number; // -50 .. +50
  bgRemovalMode: BgRemovalMode;
  bgColorHex: string;
  bgTolerance: number; // 5 .. 120 (RGB Euclidean distance from target bg color)
  alphaThreshold: number; // 0..255
}

/**
 * Pure client-side image to fuse-bead pattern conversion engine.
 * Supports brightness/contrast/saturation preprocessing, arbitrary background color
 * flood-fill removal, CIEDE2000 matching, owned-stash filtering, Floyd-Steinberg dithering,
 * max-color consolidation, and isolated speck denoising.
 */
export function convertImageToBeads(
  image: HTMLImageElement,
  options: ConvertOptions
): Array<BeadColor | null> {
  const w = Math.max(4, Math.min(116, Math.round(options.targetWidth)));
  const h = Math.max(4, Math.min(116, Math.round(options.targetHeight)));

  // Exclude translucent Clear beads from automatic opaque photo color matching
  const paletteColors = getMixedBrandColors(
    options.brand,
    options.mixBrands,
    options.setFilter,
    options.excludedCodes,
    options.ownedCodes,
    true
  );
  if (paletteColors.length === 0) {
    return new Array(w * h).fill(null);
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return new Array(w * h).fill(null);

  if (options.pixelExact) {
    ctx.imageSmoothingEnabled = false;
  } else {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
  }
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(image, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const rBuf = new Float32Array(w * h);
  const gBuf = new Float32Array(w * h);
  const bBuf = new Float32Array(w * h);
  const rawR = new Float32Array(w * h);
  const rawG = new Float32Array(w * h);
  const rawB = new Float32Array(w * h);
  const mask = new Uint8Array(w * h);

  const brightOffset = (options.brightness / 50) * 64;
  const contrastFactor = Math.pow((options.contrast + 100) / 100, 1.5);
  const satFactor = 1 + options.saturation / 50;

  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    const alpha = data[idx + 3];
    if (alpha >= options.alphaThreshold) {
      mask[i] = 1;
      let r = data[idx];
      let g = data[idx + 1];
      let b = data[idx + 2];

      rawR[i] = r;
      rawG[i] = g;
      rawB[i] = b;

      r = (r - 128) * contrastFactor + 128 + brightOffset;
      g = (g - 128) * contrastFactor + 128 + brightOffset;
      b = (b - 128) * contrastFactor + 128 + brightOffset;

      if (options.saturation !== 0) {
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        r = luma + (r - luma) * satFactor;
        g = luma + (g - luma) * satFactor;
        b = luma + (b - luma) * satFactor;
      }

      rBuf[i] = clamp255(r);
      gBuf[i] = clamp255(g);
      bBuf[i] = clamp255(b);
    }
  }

  if (options.bgRemovalMode !== 'off') {
    const [tr, tg, tb] =
      options.bgRemovalMode === 'white'
        ? [255, 255, 255]
        : hexToRgb(options.bgColorHex || '#FFFFFF');
    removeEdgeColorBackground(
      rawR,
      rawG,
      rawB,
      mask,
      w,
      h,
      tr,
      tg,
      tb,
      options.bgTolerance
    );
  }

  const cells: Array<BeadColor | null> = new Array(w * h).fill(null);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;

      const oldR = clamp255(rBuf[i]);
      const oldG = clamp255(gBuf[i]);
      const oldB = clamp255(bBuf[i]);
      const matched = findClosestBeadFromRgb(oldR, oldG, oldB, paletteColors);
      cells[i] = matched;

      if (options.dither) {
        const errR = oldR - matched.rgb[0];
        const errG = oldG - matched.rgb[1];
        const errB = oldB - matched.rgb[2];
        distributeError(rBuf, gBuf, bBuf, mask, w, h, x + 1, y, errR, errG, errB, 7 / 16);
        distributeError(rBuf, gBuf, bBuf, mask, w, h, x - 1, y + 1, errR, errG, errB, 3 / 16);
        distributeError(rBuf, gBuf, bBuf, mask, w, h, x, y + 1, errR, errG, errB, 5 / 16);
        distributeError(rBuf, gBuf, bBuf, mask, w, h, x + 1, y + 1, errR, errG, errB, 1 / 16);
      }
    }
  }

  if (options.maxColors > 0) {
    consolidateColors(cells, options.maxColors);
  }

  if (options.denoise && !options.pixelExact) {
    denoiseIsolatedBeads(cells, w, h);
  }

  return cells;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function distributeError(
  rBuf: Float32Array,
  gBuf: Float32Array,
  bBuf: Float32Array,
  mask: Uint8Array,
  w: number,
  h: number,
  x: number,
  y: number,
  errR: number,
  errG: number,
  errB: number,
  factor: number
) {
  if (x < 0 || x >= w || y < 0 || y >= h) return;
  const idx = y * w + x;
  if (!mask[idx]) return;
  rBuf[idx] += errR * factor;
  gBuf[idx] += errG * factor;
  bBuf[idx] += errB * factor;
}

function removeEdgeColorBackground(
  rBuf: Float32Array,
  gBuf: Float32Array,
  bBuf: Float32Array,
  mask: Uint8Array,
  w: number,
  h: number,
  tr: number,
  tg: number,
  tb: number,
  tolerance: number
) {
  const maxDistSq = tolerance * tolerance * 3;
  const matchesBg = (i: number) => {
    if (mask[i] !== 1) return false;
    const dr = rBuf[i] - tr;
    const dg = gBuf[i] - tg;
    const db = bBuf[i] - tb;
    return dr * dr + dg * dg + db * db <= maxDistSq;
  };

  const visited = new Uint8Array(w * h);
  const queue: number[] = [];

  const enqueue = (x: number, y: number) => {
    const idx = y * w + x;
    if (!visited[idx] && matchesBg(idx)) {
      visited[idx] = 1;
      queue.push(idx);
    }
  };

  for (let x = 0; x < w; x++) {
    enqueue(x, 0);
    enqueue(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    enqueue(0, y);
    enqueue(w - 1, y);
  }

  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    mask[idx] = 0;
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) enqueue(x - 1, y);
    if (x < w - 1) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y < h - 1) enqueue(x, y + 1);
  }
}

function consolidateColors(cells: Array<BeadColor | null>, maxColors: number) {
  const freq = new Map<string, { color: BeadColor; count: number }>();
  for (const c of cells) {
    if (!c) continue;
    const item = freq.get(c.code);
    if (item) item.count++;
    else freq.set(c.code, { color: c, count: 1 });
  }

  if (freq.size <= maxColors) return;

  const sorted = Array.from(freq.values()).sort((a, b) => b.count - a.count);
  const keepers = sorted.slice(0, maxColors).map((x) => x.color);
  const keeperCodes = new Set(keepers.map((k) => k.code));
  const remap = new Map<string, BeadColor>();

  for (const dropped of sorted.slice(maxColors)) {
    let best = keepers[0];
    let bestDist = Infinity;
    for (const k of keepers) {
      const dist = deltaE2000(dropped.color.lab, k.lab);
      if (dist < bestDist) {
        bestDist = dist;
        best = k;
      }
    }
    remap.set(dropped.color.code, best);
  }

  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c && !keeperCodes.has(c.code)) {
      cells[i] = remap.get(c.code) ?? c;
    }
  }
}

function denoiseIsolatedBeads(cells: Array<BeadColor | null>, w: number, h: number) {
  const snapshot = cells.slice();
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const current = snapshot[idx];
      if (!current) continue;

      let sameCount = 0;
      const neighborCounts = new Map<string, { color: BeadColor; count: number }>();
      let validNeighbors = 0;

      for (const [dx, dy] of dirs) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const n = snapshot[ny * w + nx];
        if (!n) continue;
        validNeighbors++;
        if (n.code === current.code) {
          sameCount++;
        } else {
          const item = neighborCounts.get(n.code);
          if (item) item.count++;
          else neighborCounts.set(n.code, { color: n, count: 1 });
        }
      }

      if (sameCount === 0 && validNeighbors >= 3 && neighborCounts.size > 0) {
        let best: { color: BeadColor; count: number } | null = null;
        for (const item of neighborCounts.values()) {
          if (!best || item.count > best.count) best = item;
        }
        if (best && best.count >= 2) {
          cells[idx] = best.color;
        }
      }
    }
  }
}
