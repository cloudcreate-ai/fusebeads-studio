import { deltaE2000, findClosestBeadFromRgb, rgbToLab, type LabColor } from './color';
import { getFilteredColors, type BeadColor, type BrandId, type SetFilter } from './palettes';

export interface BeadPhotoCropRect {
  /** Normalized 0..1 coordinates relative to source image */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BeadPhotoReconstructOptions {
  brand: BrandId;
  setFilter?: SetFilter;
  excludedCodes?: Set<string>;
  ownedCodes?: Set<string>;
  /** Max distinct bead colors to keep (0 = unlimited). Default 10. */
  maxColors?: number;
  /** Automatic indoor white-balance & dark-outline calibration. Default true. */
  autoWhiteBalance?: boolean;
  /** Flood-fill remove background connected to crop edges. Default true. */
  removeBackground?: boolean;
  /** Lab distance threshold for background flood-fill (10..45). Default 24. */
  bgTolerance?: number;
  /** Optional manual override for bead pitch in working-image pixels (for +/- or x2/div2 nudges). */
  pitchOverridePx?: number | null;
  /** Remove isolated 1-bead background specks. Default true. */
  denoise?: boolean;
}

export interface BeadPhotoReconstructResult {
  width: number;
  height: number;
  cells: Array<BeadColor | null>;
  detectedPitchPx: number;
  detectedAngleDeg: number;
  beadCount: number;
  colorCount: number;
  /** Sub-pixel crop box in the deskewed working image matching the trimmed grid 1:1 */
  cropBoxPx?: { x: number; y: number; w: number; h: number };
  /** 1:1 grid-aligned deskewed craft photo data URL ready for Studio underlay tracing */
  alignedReferenceDataUrl?: string;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  values.sort((a, b) => a - b);
  const mid = values.length >> 1;
  return values.length % 2 === 1 ? values[mid] : 0.5 * (values[mid - 1] + values[mid]);
}

function percentileOf(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = clamp(Math.floor((p / 100) * (sorted.length - 1)), 0, sorted.length - 1);
  return sorted[idx];
}

function labDist(a: LabColor, b: LabColor): number {
  const dl = a[0] - b[0];
  const da = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dl * dl + da * da + db * db);
}

/**
 * Rotate an RGB Float32 buffer around its center by `angleDeg` using bilinear interpolation.
 */
function rotateRgbBuffer(
  src: Float32Array,
  w: number,
  h: number,
  angleDeg: number,
  fillRgb: [number, number, number]
): Float32Array {
  if (Math.abs(angleDeg) < 0.05) return src;
  const out = new Float32Array(w * h * 3);
  const rad = (-angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = (w - 1) * 0.5;
  const cy = (h - 1) * 0.5;

  for (let y = 0; y < h; y++) {
    const dy = y - cy;
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      const sx = dx * cos - dy * sin + cx;
      const sy = dx * sin + dy * cos + cy;
      const oi = (y * w + x) * 3;

      if (sx < 0 || sx >= w - 1 || sy < 0 || sy >= h - 1) {
        out[oi] = fillRgb[0];
        out[oi + 1] = fillRgb[1];
        out[oi + 2] = fillRgb[2];
        continue;
      }

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = (y0 * w + x0) * 3;
      const i10 = i00 + 3;
      const i01 = i00 + w * 3;
      const i11 = i01 + 3;

      for (let ch = 0; ch < 3; ch++) {
        const top = src[i00 + ch] * (1 - fx) + src[i10 + ch] * fx;
        const bot = src[i01 + ch] * (1 - fx) + src[i11 + ch] * fx;
        out[oi + ch] = top * (1 - fy) + bot * fy;
      }
    }
  }
  return out;
}

/**
 * Tilt-invariant local row/column autocorrelation to estimate the fundamental bead pitch (in pixels).
 * Works reliably on both flat-melted (hole-free) and open-hole fuse bead crafts.
 */
export function estimateBeadPitchLocalAutocorr(
  rgb: Float32Array,
  w: number,
  h: number
): number {
  const minDim = Math.min(w, h);
  const minLag = Math.max(7, Math.round(minDim / 64));
  const maxLag = Math.min(44, Math.max(minLag + 8, Math.round(minDim / 8)));

  // Horizontal gradient gx (w-1 x h) and vertical gradient gy (w x h-1)
  const gxW = w - 1;
  const gx = new Float32Array(gxW * h);
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    const rowOff = y * gxW;
    for (let x = 0; x < gxW; x++) {
      const i0 = (y * w + x) * 3;
      const i1 = i0 + 3;
      const dr = rgb[i1] - rgb[i0];
      const dg = rgb[i1 + 1] - rgb[i0 + 1];
      const db = rgb[i1 + 2] - rgb[i0 + 2];
      const v = Math.sqrt(dr * dr + dg * dg + db * db);
      gx[rowOff + x] = v;
      rowSum += v;
    }
    const mean = rowSum / gxW;
    for (let x = 0; x < gxW; x++) gx[rowOff + x] -= mean;
  }

  const gyH = h - 1;
  const gy = new Float32Array(w * gyH);
  for (let x = 0; x < w; x++) {
    let colSum = 0;
    for (let y = 0; y < gyH; y++) {
      const i0 = (y * w + x) * 3;
      const i1 = i0 + w * 3;
      const dr = rgb[i1] - rgb[i0];
      const dg = rgb[i1 + 1] - rgb[i0 + 1];
      const db = rgb[i1 + 2] - rgb[i0 + 2];
      const v = Math.sqrt(dr * dr + dg * dg + db * db);
      gy[x * gyH + y] = v;
      colSum += v;
    }
    const mean = colSum / gyH;
    const colOff = x * gyH;
    for (let y = 0; y < gyH; y++) gy[colOff + y] -= mean;
  }

  const scores: Array<{ lag: number; score: number }> = [];
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sumX = 0;
    let cntX = 0;
    const limX = gxW - lag;
    if (limX > 4) {
      for (let y = 0; y < h; y += 2) {
        const off = y * gxW;
        for (let x = 0; x < limX; x++) {
          sumX += gx[off + x] * gx[off + x + lag];
        }
        cntX += limX;
      }
    }

    let sumY = 0;
    let cntY = 0;
    const limY = gyH - lag;
    if (limY > 4) {
      for (let x = 0; x < w; x += 2) {
        const off = x * gyH;
        for (let y = 0; y < limY; y++) {
          sumY += gy[off + y] * gy[off + y + lag];
        }
        cntY += limY;
      }
    }

    const s = (cntX ? sumX / cntX : 0) + (cntY ? sumY / cntY : 0);
    scores.push({ lag, score: s });
  }

  // Pick strongest local maximum (preferring fundamental over weak noise)
  let bestLag = scores[0]?.lag ?? 14;
  let bestScore = -Infinity;
  for (let i = 1; i < scores.length - 1; i++) {
    if (scores[i].score > scores[i - 1].score && scores[i].score > scores[i + 1].score) {
      if (scores[i].score > bestScore) {
        bestScore = scores[i].score;
        bestLag = scores[i].lag;
      }
    }
  }

  if (bestScore === -Infinity && scores.length > 0) {
    let maxItem = scores[0];
    for (const item of scores) {
      if (item.score > maxItem.score) maxItem = item;
    }
    bestLag = maxItem.lag;
  }

  return bestLag;
}

function computeEdgeProfiles(rgb: Float32Array, w: number, h: number) {
  const gx = new Float32Array(w - 1);
  const gy = new Float32Array(h - 1);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w - 1; x++) {
      const i0 = (y * w + x) * 3;
      const i1 = i0 + 3;
      const dr = rgb[i1] - rgb[i0];
      const dg = rgb[i1 + 1] - rgb[i0 + 1];
      const db = rgb[i1 + 2] - rgb[i0 + 2];
      gx[x] += Math.sqrt(dr * dr + dg * dg + db * db);
    }
  }
  for (let x = 0; x < w - 1; x++) gx[x] /= h;

  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w; x++) {
      const i0 = (y * w + x) * 3;
      const i1 = i0 + w * 3;
      const dr = rgb[i1] - rgb[i0];
      const dg = rgb[i1 + 1] - rgb[i0 + 1];
      const db = rgb[i1 + 2] - rgb[i0 + 2];
      gy[y] += Math.sqrt(dr * dr + dg * dg + db * db);
    }
  }
  for (let y = 0; y < h - 1; y++) gy[y] /= w;

  // Baseline subtraction
  const medX = medianOf(Array.from(gx));
  const medY = medianOf(Array.from(gy));
  for (let x = 0; x < gx.length; x++) gx[x] = Math.max(0, gx[x] - medX);
  for (let y = 0; y < gy.length; y++) gy[y] = Math.max(0, gy[y] - medY);

  return { gx, gy };
}

function bestPhaseForPitch(prof: Float32Array, pitch: number): { score: number; offset: number } {
  const n = prof.length;
  const steps = Math.max(12, Math.min(40, Math.round(pitch * 2)));
  let bestScore = -Infinity;
  let bestOffset = 0;

  for (let k = 0; k < steps; k++) {
    const o = (k * pitch) / steps;
    let onSum = 0;
    let onCnt = 0;
    let midSum = 0;
    let midCnt = 0;

    for (let pos = o; pos < n - 1; pos += pitch) {
      const idx = clamp(Math.round(pos), 0, n - 1);
      onSum += prof[idx];
      onCnt++;
      const midPos = pos + pitch * 0.5;
      if (midPos < n - 1) {
        midSum += prof[clamp(Math.round(midPos), 0, n - 1)];
        midCnt++;
      }
    }

    if (onCnt < 5) continue;
    const s = onSum / onCnt - 1.2 * (midCnt ? midSum / midCnt : 0);
    if (s > bestScore) {
      bestScore = s;
      bestOffset = o;
    }
  }

  return { score: bestScore, offset: bestOffset };
}

function refineAnglePitchPhase(
  rgb: Float32Array,
  w: number,
  h: number,
  fillRgb: [number, number, number],
  roughPitch: number,
  fixedPitch: number | null
) {
  let bestScore = -Infinity;
  let bestAngle = 0;
  let bestPitch = fixedPitch ?? roughPitch;
  let bestOx = 0;
  let bestOy = 0;

  const pitchCandidates: number[] = [];
  if (fixedPitch && fixedPitch >= 4) {
    pitchCandidates.push(fixedPitch);
  } else {
    const lo = Math.max(6, roughPitch * 0.88);
    const hi = roughPitch * 1.12;
    for (let p = lo; p <= hi + 0.001; p += 0.25) {
      pitchCandidates.push(p);
    }
  }

  // Coarse angle sweep (-5..+5 deg, step 1 deg), then fine ±0.5 deg around best
  const evalAngle = (ang: number) => {
    const rot = rotateRgbBuffer(rgb, w, h, ang, fillRgb);
    const { gx, gy } = computeEdgeProfiles(rot, w, h);
    for (const p of pitchCandidates) {
      const rx = bestPhaseForPitch(gx, p);
      const ry = bestPhaseForPitch(gy, p);
      const total = rx.score + ry.score;
      if (total > bestScore) {
        bestScore = total;
        bestAngle = ang;
        bestPitch = p;
        bestOx = rx.offset;
        bestOy = ry.offset;
      }
    }
  };

  for (let ang = -5; ang <= 5; ang += 1) {
    evalAngle(ang);
  }
  const coarseBest = bestAngle;
  for (const delta of [-0.5, 0.5]) {
    evalAngle(coarseBest + delta);
  }

  return { angle: bestAngle, pitch: bestPitch, ox: bestOx, oy: bestOy };
}

function estimateCornerFillRgb(rgb: Float32Array, w: number, h: number): [number, number, number] {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const sampleSize = Math.max(2, Math.min(8, Math.floor(Math.min(w, h) * 0.05)));
  const corners = [
    [0, 0],
    [w - sampleSize, 0],
    [0, h - sampleSize],
    [w - sampleSize, h - sampleSize],
  ];
  for (const [cx, cy] of corners) {
    for (let y = cy; y < cy + sampleSize; y++) {
      for (let x = cx; x < cx + sampleSize; x++) {
        const i = (y * w + x) * 3;
        rs.push(rgb[i]);
        gs.push(rgb[i + 1]);
        bs.push(rgb[i + 2]);
      }
    }
  }
  return [medianOf(rs), medianOf(gs), medianOf(bs)];
}

/**
 * Pure pixel-buffer reconstruction of a real finished fuse-bead photo into a discrete pattern grid.
 * Runs cleanly in both browsers and Node/Vitest without DOM requirements.
 */
export function reconstructBeadPhotoFromRgba(
  rgba: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  options: BeadPhotoReconstructOptions
): BeadPhotoReconstructResult {
  const paletteColors = getFilteredColors(
    options.brand,
    options.setFilter ?? 'full',
    options.excludedCodes,
    options.ownedCodes,
    true
  );
  if (paletteColors.length === 0 || imgW < 16 || imgH < 16) {
    return {
      width: 1,
      height: 1,
      cells: [null],
      detectedPitchPx: 14,
      detectedAngleDeg: 0,
      beadCount: 0,
      colorCount: 0,
    };
  }

  // Convert RGBA to contiguous Float32 RGB
  const rgb = new Float32Array(imgW * imgH * 3);
  for (let i = 0; i < imgW * imgH; i++) {
    rgb[i * 3] = rgba[i * 4];
    rgb[i * 3 + 1] = rgba[i * 4 + 1];
    rgb[i * 3 + 2] = rgba[i * 4 + 2];
  }

  const fillRgb = estimateCornerFillRgb(rgb, imgW, imgH);
  const fixedPitch =
    typeof options.pitchOverridePx === 'number' && options.pitchOverridePx >= 4
      ? options.pitchOverridePx
      : null;

  const roughPitch = fixedPitch ?? estimateBeadPitchLocalAutocorr(rgb, imgW, imgH);
  const { angle, pitch, ox, oy } = refineAnglePitchPhase(
    rgb,
    imgW,
    imgH,
    fillRgb,
    roughPitch,
    fixedPitch
  );

  const aligned = rotateRgbBuffer(rgb, imgW, imgH, angle, fillRgb);
  const cols = Math.max(4, Math.min(116, Math.floor((imgW - ox) / pitch)));
  const rows = Math.max(4, Math.min(116, Math.floor((imgH - oy) / pitch)));

  // Sample median RGB of inner 46% core of each bead cell (immune to glitter & melted boundary bleed)
  const cellR = new Float32Array(rows * cols);
  const cellG = new Float32Array(rows * cols);
  const cellB = new Float32Array(rows * cols);
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];

  for (let r = 0; r < rows; r++) {
    const y0 = clamp(Math.round(oy + (r + 0.27) * pitch), 0, imgH - 1);
    const y1 = clamp(Math.max(y0 + 1, Math.round(oy + (r + 0.73) * pitch)), y0 + 1, imgH);
    for (let c = 0; c < cols; c++) {
      const x0 = clamp(Math.round(ox + (c + 0.27) * pitch), 0, imgW - 1);
      const x1 = clamp(Math.max(x0 + 1, Math.round(ox + (c + 0.73) * pitch)), x0 + 1, imgW);
      rs.length = 0;
      gs.length = 0;
      bs.length = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * imgW + x) * 3;
          rs.push(aligned[i]);
          gs.push(aligned[i + 1]);
          bs.push(aligned[i + 2]);
        }
      }
      const idx = r * cols + c;
      cellR[idx] = medianOf(rs);
      cellG[idx] = medianOf(gs);
      cellB[idx] = medianOf(bs);
    }
  }

  // Border flood-fill background removal
  const isBg = new Uint8Array(rows * cols);
  const removeBg = options.removeBackground !== false;
  const bgTol = options.bgTolerance ?? 24;

  if (removeBg) {
    const bR: number[] = [];
    const bG: number[] = [];
    const bB: number[] = [];
    for (let c = 0; c < cols; c++) {
      const top = c;
      const bot = (rows - 1) * cols + c;
      bR.push(cellR[top], cellR[bot]);
      bG.push(cellG[top], cellG[bot]);
      bB.push(cellB[top], cellB[bot]);
    }
    for (let r = 1; r < rows - 1; r++) {
      const l = r * cols;
      const ri = r * cols + (cols - 1);
      bR.push(cellR[l], cellR[ri]);
      bG.push(cellG[l], cellG[ri]);
      bB.push(cellB[l], cellB[ri]);
    }

    const bgLab = rgbToLab(medianOf(bR), medianOf(bG), medianOf(bB));
    const cellLabs: LabColor[] = new Array(rows * cols);
    for (let i = 0; i < rows * cols; i++) {
      cellLabs[i] = rgbToLab(cellR[i], cellG[i], cellB[i]);
    }

    const queue: number[] = [];
    const trySeed = (idx: number) => {
      if (!isBg[idx] && labDist(cellLabs[idx], bgLab) < bgTol) {
        isBg[idx] = 1;
        queue.push(idx);
      }
    };
    for (let c = 0; c < cols; c++) {
      trySeed(c);
      trySeed((rows - 1) * cols + c);
    }
    for (let r = 1; r < rows - 1; r++) {
      trySeed(r * cols);
      trySeed(r * cols + (cols - 1));
    }

    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      const cx = cur % cols;
      const cy = Math.floor(cur / cols);
      if (cx > 0) trySeed(cur - 1);
      if (cx < cols - 1) trySeed(cur + 1);
      if (cy > 0) trySeed(cur - cols);
      if (cy < rows - 1) trySeed(cur + cols);
    }

    // Guard: if flood-fill wiped out > 95% of cells, disable background mask so user isn't left blank
    let fgCount = 0;
    for (let i = 0; i < isBg.length; i++) if (!isBg[i]) fgCount++;
    if (fgCount < 4) isBg.fill(0);
  }

  // Automatic indoor white-balance & black-point stretch on foreground cells
  if (options.autoWhiteBalance !== false) {
    const fgLums: number[] = [];
    const fgIndices: number[] = [];
    for (let i = 0; i < rows * cols; i++) {
      if (isBg[i]) continue;
      fgIndices.push(i);
      fgLums.push((cellR[i] + cellG[i] + cellB[i]) / 3);
    }

    if (fgIndices.length >= 10) {
      const lumHi = percentileOf(fgLums, 82);
      const lumLo = percentileOf(fgLums, 10);
      const wR: number[] = [];
      const wG: number[] = [];
      const wB: number[] = [];
      const darkLums: number[] = [];

      for (const i of fgIndices) {
        const lum = (cellR[i] + cellG[i] + cellB[i]) / 3;
        const sat = Math.max(cellR[i], cellG[i], cellB[i]) - Math.min(cellR[i], cellG[i], cellB[i]);
        if (lum >= lumHi && sat < 38) {
          wR.push(cellR[i]);
          wG.push(cellG[i]);
          wB.push(cellB[i]);
        }
        if (lum <= lumLo) darkLums.push(lum);
      }

      if (wR.length >= 3) {
        const gainR = clamp(250 / Math.max(120, medianOf(wR)), 0.85, 1.38);
        const gainG = clamp(250 / Math.max(120, medianOf(wG)), 0.85, 1.38);
        const gainB = clamp(250 / Math.max(120, medianOf(wB)), 0.85, 1.38);
        for (const i of fgIndices) {
          cellR[i] = clamp(cellR[i] * gainR, 0, 255);
          cellG[i] = clamp(cellG[i] * gainG, 0, 255);
          cellB[i] = clamp(cellB[i] * gainB, 0, 255);
        }
      }

      if (darkLums.length >= 3) {
        const bRef = percentileOf(darkLums, 30);
        if (bRef > 10 && bRef < 72) {
          const shift = bRef * 0.68;
          const scale = 255 / (255 - shift);
          for (const i of fgIndices) {
            cellR[i] = clamp((cellR[i] - shift) * scale, 0, 255);
            cellG[i] = clamp((cellG[i] - shift) * scale, 0, 255);
            cellB[i] = clamp((cellB[i] - shift) * scale, 0, 255);
          }
        }
      }
    }
  }

  // First-pass CIEDE2000 palette mapping
  const fullCells: Array<BeadColor | null> = new Array(rows * cols).fill(null);
  const counts = new Map<string, { bead: BeadColor; count: number }>();

  for (let i = 0; i < rows * cols; i++) {
    if (isBg[i]) continue;
    const matched = findClosestBeadFromRgb(cellR[i], cellG[i], cellB[i], paletteColors);
    fullCells[i] = matched;
    const prev = counts.get(matched.code);
    if (prev) prev.count++;
    else counts.set(matched.code, { bead: matched, count: 1 });
  }

  // Chroma-preserving max-color consolidation (keeps vivid accents like red bows & cheeks!)
  const maxColors = options.maxColors ?? 10;
  if (maxColors > 0 && counts.size > maxColors) {
    const scored = Array.from(counts.values()).map((entry) => {
      const chroma = Math.sqrt(entry.bead.lab[1] ** 2 + entry.bead.lab[2] ** 2);
      // Slight boost for chromatic foreground accents so muted shadow noise never crowds them out
      const score = entry.count * (1 + Math.min(chroma, 70) * 0.03);
      return { bead: entry.bead, score };
    });
    scored.sort((a, b) => b.score - a.score);
    const keep = scored.slice(0, maxColors).map((s) => s.bead);

    for (let i = 0; i < fullCells.length; i++) {
      const cur = fullCells[i];
      if (!cur) continue;
      if (keep.some((k) => k.code === cur.code)) continue;
      let best = keep[0];
      let bestD = Infinity;
      for (const k of keep) {
        const d = deltaE2000(cur.lab, k.lab);
        if (d < bestD) {
          bestD = d;
          best = k;
        }
      }
      fullCells[i] = best;
    }
  }

  // Optional isolated 1-bead speck removal
  if (options.denoise !== false) {
    const copy = [...fullCells];
    for (let y = 1; y < rows - 1; y++) {
      for (let x = 1; x < cols - 1; x++) {
        const idx = y * cols + x;
        const cur = fullCells[idx];
        if (!cur) continue;
        const nbs = [
          fullCells[idx - 1],
          fullCells[idx + 1],
          fullCells[idx - cols],
          fullCells[idx + cols],
        ];
        // Remove floating 1-bead background dot with 0 neighbors
        const nonNull = nbs.filter((n): n is BeadColor => n !== null);
        if (nonNull.length === 0) {
          copy[idx] = null;
          continue;
        }
        // Replace isolated color noise surrounded by 3+ identical neighbors
        if (nonNull.length >= 3 && nonNull.every((n) => n.code !== cur.code)) {
          const tally = new Map<string, { bead: BeadColor; c: number }>();
          for (const n of nonNull) {
            const p = tally.get(n.code);
            if (p) p.c++;
            else tally.set(n.code, { bead: n, c: 1 });
          }
          const top = Array.from(tally.values()).sort((a, b) => b.c - a.c)[0];
          if (top && top.c >= 3) copy[idx] = top.bead;
        }
      }
    }
    for (let i = 0; i < fullCells.length; i++) fullCells[i] = copy[i];
  }

  // Trim empty outer margins
  let minR = rows;
  let maxR = -1;
  let minC = cols;
  let maxC = -1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (fullCells[r * cols + c] !== null) {
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
      }
    }
  }

  if (maxR < minR || maxC < minC) {
    return {
      width: cols,
      height: rows,
      cells: fullCells,
      detectedPitchPx: Number(pitch.toFixed(2)),
      detectedAngleDeg: Number(angle.toFixed(1)),
      beadCount: 0,
      colorCount: 0,
    };
  }

  const outW = maxC - minC + 1;
  const outH = maxR - minR + 1;
  const trimmed: Array<BeadColor | null> = new Array(outW * outH).fill(null);
  const finalCodes = new Set<string>();
  let beadCount = 0;

  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const bead = fullCells[r * cols + c];
      trimmed[(r - minR) * outW + (c - minC)] = bead;
      if (bead) {
        beadCount++;
        finalCodes.add(bead.code);
      }
    }
  }

  return {
    width: outW,
    height: outH,
    cells: trimmed,
    detectedPitchPx: Number(pitch.toFixed(2)),
    detectedAngleDeg: Number(angle.toFixed(1)),
    beadCount,
    colorCount: finalCodes.size,
    cropBoxPx: {
      x: ox + minC * pitch,
      y: oy + minR * pitch,
      w: outW * pitch,
      h: outH * pitch,
    },
  };
}

/**
 * Browser helper: extracts cropped region of an HTMLImageElement, scales into an optimal
 * working resolution (<= 560px longest side) for fast sub-150ms detection, and runs reconstruction.
 */
export function reconstructBeadPhoto(
  image: HTMLImageElement,
  crop: BeadPhotoCropRect,
  options: BeadPhotoReconstructOptions
): BeadPhotoReconstructResult {
  const natW = image.naturalWidth || image.width;
  const natH = image.naturalHeight || image.height;
  const sx = clamp(Math.round(crop.x * natW), 0, natW - 1);
  const sy = clamp(Math.round(crop.y * natH), 0, natH - 1);
  const sw = clamp(Math.round(crop.w * natW), 16, natW - sx);
  const sh = clamp(Math.round(crop.h * natH), 16, natH - sy);

  const maxSide = 560;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const workW = Math.max(32, Math.round(sw * scale));
  const workH = Math.max(32, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = workW;
  canvas.height = workH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      width: 1,
      height: 1,
      cells: [null],
      detectedPitchPx: 14,
      detectedAngleDeg: 0,
      beadCount: 0,
      colorCount: 0,
    };
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, workW, workH);
  const imgData = ctx.getImageData(0, 0, workW, workH);
  const res = reconstructBeadPhotoFromRgba(imgData.data, workW, workH, options);

  // Produce a crisp 1:1 grid-aligned deskewed reference image for Studio underlay/overlay touch-up
  if (res.cropBoxPx && res.beadCount > 0) {
    try {
      const rotCanvas = document.createElement('canvas');
      rotCanvas.width = workW;
      rotCanvas.height = workH;
      const rotCtx = rotCanvas.getContext('2d');
      if (rotCtx) {
        rotCtx.translate(workW / 2, workH / 2);
        rotCtx.rotate((res.detectedAngleDeg * Math.PI) / 180);
        rotCtx.drawImage(canvas, -workW / 2, -workH / 2);

        const { x, y, w, h } = res.cropBoxPx;
        const refCanvas = document.createElement('canvas');
        refCanvas.width = Math.max(16, Math.round(w));
        refCanvas.height = Math.max(16, Math.round(h));
        const refCtx = refCanvas.getContext('2d');
        if (refCtx) {
          refCtx.drawImage(rotCanvas, x, y, w, h, 0, 0, refCanvas.width, refCanvas.height);
          res.alignedReferenceDataUrl = refCanvas.toDataURL('image/jpeg', 0.9);
        }
      }
    } catch {
      // Ignore optional reference export failure
    }
  }

  return res;
}
