import type { BeadColor, BrandId } from './palettes';
import { getPalette } from './palettes';
import { drawBeadCell, getNeighbors } from './canvas-draw';
import { computeBomFromCells, computeGridStats, type BeadRenderMode } from './pattern';
import { saveExportFile } from './save-file';
import type { Locale } from './types';

export interface ExportPngOptions {
  title: string;
  width: number;
  height: number;
  brand: BrandId;
  cells: Array<BeadColor | null>;
  renderMode: BeadRenderMode;
  showCodes: boolean;
  boardSplit?: 29 | 52;
  locale: Locale;
}

export async function exportPatternPng(options: ExportPngOptions): Promise<boolean> {
  const {
    title,
    width,
    height,
    brand,
    cells,
    renderMode,
    showCodes,
    boardSplit = 29,
    locale,
  } = options;
  const palette = getPalette(brand);
  const { totalBeads, bom } = computeBomFromCells(cells);
  const stats = computeGridStats(width, height, totalBeads);

  const cellSize = Math.max(22, Math.min(40, Math.floor(1440 / Math.max(width, height))));
  const rulerSize = 34;
  const padX = 44;
  const headerH = 88;
  const gridW = width * cellSize;
  const gridH = height * cellSize;

  const bomCols = Math.max(2, Math.min(4, Math.floor(Math.max(gridW + rulerSize, 620) / 190)));
  const bomRows = Math.ceil(bom.length / bomCols);
  const bomHeight = bom.length > 0 ? 52 + bomRows * 38 + 24 : 36;
  const footerH = 44;

  const canvasW = Math.max(720, gridW + rulerSize + padX * 2);
  const canvasH = headerH + rulerSize + gridH + 32 + bomHeight + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvasW, canvasH);

  ctx.fillStyle = '#18181B';
  ctx.font = '700 26px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(title || (locale === 'zh' ? '拼豆图纸' : 'Fuse Beads Pattern'), padX, 46);

  ctx.fillStyle = '#52525B';
  ctx.font = '500 14px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  const metaText =
    locale === 'zh'
      ? `${width} × ${height} 格  ·  ${totalBeads} 颗豆  ·  ${palette.name.zh}  ·  2.6mm: ${stats.sizeCmMini.width}×${stats.sizeCmMini.height}cm  ·  5mm: ${stats.sizeCmMidi.width}×${stats.sizeCmMidi.height}cm`
      : `${width} × ${height} grid  ·  ${totalBeads} beads  ·  ${palette.name.en}  ·  Mini 2.6mm: ${stats.sizeCmMini.width}×${stats.sizeCmMini.height}cm  ·  Midi 5mm: ${stats.sizeCmMidi.width}×${stats.sizeCmMidi.height}cm`;
  ctx.fillText(metaText, padX, 72);

  const originX = Math.floor((canvasW - (gridW + rulerSize)) / 2) + rulerSize;
  const originY = headerH + rulerSize;

  ctx.fillStyle = '#71717A';
  ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let x = 0; x < width; x++) {
    if (x === 0 || (x + 1) % 5 === 0 || x === width - 1) {
      ctx.fillText(String(x + 1), originX + x * cellSize + cellSize / 2, originY - 14);
    }
  }
  for (let y = 0; y < height; y++) {
    if (y === 0 || (y + 1) % 5 === 0 || y === height - 1) {
      ctx.fillText(String(y + 1), originX - 18, originY + y * cellSize + cellSize / 2);
    }
  }

  ctx.fillStyle = renderMode === 'grid' ? '#FAFAFA' : '#F4F4F5';
  ctx.fillRect(originX, originY, gridW, gridH);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const bead = cells[y * width + x];
      const cx = originX + x * cellSize;
      const cy = originY + y * cellSize;
      if (!bead) {
        if (renderMode === 'grid') {
          ctx.strokeStyle = '#E4E4E7';
          ctx.lineWidth = 0.75;
          ctx.strokeRect(cx, cy, cellSize, cellSize);
        }
        continue;
      }
      drawBeadCell(
        ctx,
        bead,
        cx,
        cy,
        cellSize,
        renderMode,
        showCodes,
        false,
        getNeighbors(cells, x, y, width, height)
      );
    }
  }

  for (let x = 1; x < width; x++) {
    if (x % boardSplit === 0) {
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
    } else if (x % 5 === 0 && renderMode === 'grid') {
      ctx.strokeStyle = 'rgba(24,24,27,0.35)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([]);
    } else continue;
    ctx.beginPath();
    ctx.moveTo(originX + x * cellSize, originY);
    ctx.lineTo(originX + x * cellSize, originY + gridH);
    ctx.stroke();
  }

  for (let y = 1; y < height; y++) {
    if (y % boardSplit === 0) {
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
    } else if (y % 5 === 0 && renderMode === 'grid') {
      ctx.strokeStyle = 'rgba(24,24,27,0.35)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([]);
    } else continue;
    ctx.beginPath();
    ctx.moveTo(originX, originY + y * cellSize);
    ctx.lineTo(originX + gridW, originY + y * cellSize);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  ctx.strokeStyle = '#27272A';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(originX, originY, gridW, gridH);

  const bomTop = originY + gridH + 36;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#18181B';
  ctx.font = '700 16px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(
    locale === 'zh'
      ? `材料清单 (${bom.length} 色 · 共 ${totalBeads} 颗)`
      : `Bead List (${bom.length} colors · ${totalBeads} total)`,
    padX,
    bomTop + 18
  );

  const colW = (canvasW - padX * 2) / bomCols;
  bom.forEach((item, index) => {
    const col = index % bomCols;
    const row = Math.floor(index / bomCols);
    const bx = padX + col * colW;
    const by = bomTop + 38 + row * 38;

    ctx.fillStyle = item.color.hex;
    ctx.fillRect(bx, by, 24, 24);
    ctx.strokeStyle = '#D4D4D8';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, 24, 24);

    ctx.fillStyle = '#18181B';
    ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(item.color.code, bx + 32, by + 16);

    ctx.fillStyle = '#52525B';
    ctx.font = '500 12px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(`${item.color.name[locale]} ×${item.count}`, bx + 74, by + 16);
  });

  ctx.fillStyle = '#A1A1AA';
  ctx.font = '500 12px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('Generated with FuseBeads Studio · fusebeads.io', canvasW - padX, canvasH - 18);

  const safeName = (title || 'fusebeads-pattern')
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, '-')
    .replace(/^-|-$/g, '');
  const filename = `${safeName || 'pattern'}-${brand}-${renderMode}.png`;

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) return false;

  const bytes = new Uint8Array(await blob.arrayBuffer());
  return saveExportFile({
    filename,
    bytes,
    mimeType: 'image/png',
    filterName: 'PNG Image',
    extensions: ['png'],
    locale,
  });
}
