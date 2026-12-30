import type { BeadColor } from './palettes';
import { getContrastText } from './color';
import type { BeadRenderMode } from './pattern';
import type { Locale } from './types';

export interface BeadNeighbors {
  top?: string | null;
  right?: string | null;
  bottom?: string | null;
  left?: string | null;
}

/**
 * Draws a single fuse bead cell across 5 distinct visual modes:
 * - 'grid': crisp blueprint square with optional centered bead code
 * - 'beads': unironed cylindrical plastic bead on pegboard (large open center hole + round gaps)
 * - 'light-melt': classic light-ironed finish (fused sides, clearly visible round pixel holes)
 * - 'medium-melt': soft medium-ironed finish (plump fused pillows with tiny tinted pinholes)
 * - 'flat-melt': full flat-melt acrylic finish (closed holes, seamless same-color fusion, glossy sheen)
 */
export function drawBeadCell(
  ctx: CanvasRenderingContext2D,
  bead: BeadColor,
  px: number,
  py: number,
  cellSize: number,
  mode: BeadRenderMode,
  showCodes: boolean,
  isHighlighted = false,
  neighbors?: BeadNeighbors
) {
  const cx = px + cellSize / 2;
  const cy = py + cellSize / 2;

  // Translucent frosted rendering for Clear reinforcement beads (P19 / S00 / H19 / T1)
  if (bead.isClear) {
    if (mode === 'grid') {
      ctx.fillStyle = '#EEF6FC';
      ctx.fillRect(px, py, cellSize, cellSize);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + 2, py + cellSize - 2);
      ctx.lineTo(px + cellSize - 2, py + 2);
      ctx.stroke();
      ctx.strokeStyle = isHighlighted ? '#0284C7' : 'rgba(100, 116, 139, 0.35)';
      ctx.lineWidth = isHighlighted ? 1.5 : 0.75;
      ctx.strokeRect(px, py, cellSize, cellSize);
      if (showCodes && cellSize >= 15) {
        ctx.fillStyle = '#475569';
        ctx.font = `700 ${Math.max(6.5, Math.floor(cellSize * 0.32))}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(bead.code, cx, cy + 0.5);
      }
      return;
    }

    const r = mode === 'beads' ? cellSize * 0.44 : cellSize * 0.48;
    ctx.save();
    ctx.beginPath();
    if (mode === 'beads') {
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
    } else {
      const rad =
        mode === 'flat-melt'
          ? cellSize * 0.14
          : mode === 'medium-melt'
            ? cellSize * 0.22
            : cellSize * 0.34;
      ctx.roundRect(px + 0.5, py + 0.5, cellSize - 1, cellSize - 1, rad);
    }
    ctx.fillStyle = 'rgba(226, 238, 248, 0.52)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.lineWidth = Math.max(0.8, cellSize * 0.045);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(
      cx - cellSize * 0.14,
      cy - cellSize * 0.14,
      Math.max(1.2, cellSize * 0.14),
      0,
      Math.PI * 2
    );
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.fill();

    if (mode === 'beads' || mode === 'light-melt') {
      const holeR = mode === 'beads' ? cellSize * 0.155 : cellSize * 0.125;
      ctx.beginPath();
      ctx.arc(cx, cy, holeR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(244, 244, 245, 0.85)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // 1. Unironed cylindrical beads
  if (mode === 'beads') {
    const r = cellSize * 0.45;

    ctx.beginPath();
    ctx.arc(cx, cy + Math.max(0.7, cellSize * 0.045), r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = bead.hex;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx - r * 0.2, cy - r * 0.2, r * 0.48, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.35, 0, Math.PI * 2);
    ctx.fillStyle = '#F4F4F5';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.2)';
    ctx.lineWidth = Math.max(0.6, cellSize * 0.035);
    ctx.stroke();
    return;
  }

  // 2. Light Melt
  if (mode === 'light-melt') {
    const pad = Math.max(0.3, cellSize * 0.02);
    const size = cellSize - pad * 2;
    const radius = cellSize * 0.34;
    const rx = px + pad;
    const ry = py + pad;

    ctx.beginPath();
    ctx.roundRect(rx, ry, size, size, radius);
    ctx.fillStyle = bead.hex;
    ctx.fill();

    ctx.beginPath();
    ctx.roundRect(rx + size * 0.1, ry + size * 0.08, size * 0.52, size * 0.26, radius * 0.5);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fill();

    ctx.beginPath();
    ctx.roundRect(rx, ry, size, size, radius);
    ctx.strokeStyle = 'rgba(0,0,0,0.14)';
    ctx.lineWidth = Math.max(0.6, cellSize * 0.03);
    ctx.stroke();

    const holeR = Math.max(1.2, cellSize * 0.145);
    ctx.beginPath();
    ctx.arc(cx, cy, holeR, 0, Math.PI * 2);
    ctx.fillStyle = '#EAEAE8';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.26)';
    ctx.lineWidth = Math.max(0.6, cellSize * 0.035);
    ctx.stroke();
    return;
  }

  // 3. Medium Melt
  if (mode === 'medium-melt') {
    const overlap = 0.35;
    const size = cellSize + overlap * 2;
    const radius = Math.max(1.5, cellSize * 0.2);
    const rx = px - overlap;
    const ry = py - overlap;

    ctx.beginPath();
    ctx.roundRect(rx, ry, size, size, radius);
    ctx.fillStyle = bead.hex;
    ctx.fill();

    ctx.beginPath();
    ctx.roundRect(rx + size * 0.12, ry + size * 0.1, size * 0.58, size * 0.28, radius * 0.7);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fill();

    const dimpleR = Math.max(0.9, cellSize * 0.078);
    ctx.beginPath();
    ctx.arc(cx, cy, dimpleR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + dimpleR * 0.22, cy + dimpleR * 0.22, dimpleR * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();

    ctx.beginPath();
    ctx.roundRect(px, py, cellSize, cellSize, radius);
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    return;
  }

  // 4. Flat Melt
  if (mode === 'flat-melt') {
    const sameTop = neighbors?.top === bead.code;
    const sameRight = neighbors?.right === bead.code;
    const sameBottom = neighbors?.bottom === bead.code;
    const sameLeft = neighbors?.left === bead.code;

    const rOuter = Math.max(1.5, cellSize * 0.18);
    const rTL = !sameTop && !sameLeft ? rOuter : 0;
    const rTR = !sameTop && !sameRight ? rOuter : 0;
    const rBR = !sameBottom && !sameRight ? rOuter : 0;
    const rBL = !sameBottom && !sameLeft ? rOuter : 0;

    const bleed = 0.4;
    ctx.beginPath();
    ctx.roundRect(
      px - (sameLeft ? bleed : 0),
      py - (sameTop ? bleed : 0),
      cellSize + (sameLeft ? bleed : 0) + (sameRight ? bleed : 0),
      cellSize + (sameTop ? bleed : 0) + (sameBottom ? bleed : 0),
      [rTL, rTR, rBR, rBL]
    );
    ctx.fillStyle = bead.hex;
    ctx.fill();

    const grad = ctx.createLinearGradient(px, py, px + cellSize, py + cellSize);
    grad.addColorStop(0, 'rgba(255,255,255,0.14)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.03)');
    grad.addColorStop(1, 'rgba(0,0,0,0.06)');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(0,0,0,0.09)';
    ctx.lineWidth = 0.7;
    if (!sameTop && neighbors?.top) {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + cellSize, py);
      ctx.stroke();
    }
    if (!sameLeft && neighbors?.left) {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px, py + cellSize);
      ctx.stroke();
    }
    return;
  }

  // 5. 'grid' blueprint mode
  ctx.fillStyle = bead.hex;
  ctx.fillRect(px, py, cellSize, cellSize);
  ctx.strokeStyle = isHighlighted ? '#18181B' : 'rgba(24,24,27,0.16)';
  ctx.lineWidth = isHighlighted ? 1.5 : 0.7;
  ctx.strokeRect(px, py, cellSize, cellSize);

  if (showCodes && cellSize >= 15) {
    ctx.fillStyle = getContrastText(bead.hex);
    const fontSize =
      bead.code.length > 3
        ? Math.max(6.5, Math.floor(cellSize * 0.28))
        : Math.max(6.5, Math.floor(cellSize * 0.34));
    ctx.font = `700 ${fontSize}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bead.code, cx, cy + 0.5);
  }
}

export function getNeighbors(
  cells: Array<BeadColor | null>,
  x: number,
  y: number,
  width: number,
  height: number
): BeadNeighbors {
  return {
    top: y > 0 ? (cells[(y - 1) * width + x]?.code ?? null) : null,
    right: x < width - 1 ? (cells[y * width + (x + 1)]?.code ?? null) : null,
    bottom: y < height - 1 ? (cells[(y + 1) * width + x]?.code ?? null) : null,
    left: x > 0 ? (cells[y * width + (x - 1)]?.code ?? null) : null,
  };
}

/** Helpful concise real-world craft tips for each ironing preview state */
export function getRenderModeTip(mode: BeadRenderMode, locale: Locale): string | null {
  if (mode === 'beads') {
    return locale === 'zh'
      ? '未熨烫原豆预览：还原刚摆在豆板上的圆柱豆粒与孔洞状态。'
      : 'Unironed preview: shows raw cylindrical beads placed on the pegboard before heating.';
  }
  if (mode === 'light-melt') {
    return locale === 'zh'
      ? '轻融留孔效果：中温干熨约 10–15 秒，边缘粘连且保留经典像素圆孔，最不易糊边。'
      : 'Light Melt (~10–15s medium dry heat): fuses rims cleanly while preserving classic open pixel holes.';
  }
  if (mode === 'medium-melt') {
    return locale === 'zh'
      ? '半融圆润效果：中温打圈轻压约 15–22 秒，仅剩细微针孔凹点，兼顾结实度与立体质感。'
      : 'Medium Melt (~15–22s gentle circles): sturdy fusion with tiny pinhole texture and a soft satin sheen.';
  }
  if (mode === 'flat-melt') {
    return locale === 'zh'
      ? '全融镜面效果：推荐用「美纹纸法」中温充分熨平（25–35 秒）并压重物冷却，呈现无缝亚克力质感。'
      : 'Flat Melt (~25–35s, Tape Method recommended): completely closes holes into a sleek, glossy pixel tile.';
  }
  return null;
}
