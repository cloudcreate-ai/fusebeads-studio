import type { BeadColor, BrandId } from './palettes';
import { getPalette } from './palettes';
import { getContrastText } from './color';
import { computeBomFromCells, type BeadRenderMode } from './pattern';
import { saveExportFile } from './save-file';
import type { Locale } from './types';

export interface ExportSvgOptions {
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

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function exportPatternSvg(options: ExportSvgOptions): Promise<boolean> {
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

  const cell = 28;
  const ruler = 28;
  const pad = 32;
  const headerH = 56;
  const gridW = width * cell;
  const gridH = height * cell;

  const bomCols = Math.max(2, Math.min(4, Math.floor(Math.max(gridW + ruler, 520) / 165)));
  const bomRows = Math.ceil(bom.length / bomCols);
  const bomH = bom.length > 0 ? 40 + bomRows * 30 + 16 : 24;

  const svgW = Math.max(600, gridW + ruler + pad * 2);
  const svgH = headerH + ruler + gridH + 24 + bomH + 24;
  const originX = Math.floor((svgW - (gridW + ruler)) / 2) + ruler;
  const originY = headerH + ruler;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}">`,
    `<rect width="${svgW}" height="${svgH}" fill="#FFFFFF"/>`,
    `<text x="${pad}" y="30" font-family="system-ui, -apple-system, sans-serif" font-size="20" font-weight="800" fill="#18181B">${esc(title || 'FuseBeads Pattern')}</text>`,
    `<text x="${pad}" y="49" font-family="ui-monospace, monospace" font-size="12" fill="#52525B">${width}×${height} · ${totalBeads} beads · ${esc(palette.name[locale])} · fusebeads.io</text>`,
    `<rect x="${originX}" y="${originY}" width="${gridW}" height="${gridH}" fill="${renderMode === 'grid' ? '#FAFAFA' : '#F4F4F5'}" stroke="#27272A" stroke-width="1.2"/>`,
  ];

  for (let x = 0; x < width; x++) {
    if (x === 0 || (x + 1) % 5 === 0 || x === width - 1) {
      parts.push(
        `<text x="${originX + x * cell + cell / 2}" y="${originY - 9}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="10" font-weight="600" fill="#71717A">${x + 1}</text>`
      );
    }
  }
  for (let y = 0; y < height; y++) {
    if (y === 0 || (y + 1) % 5 === 0 || y === height - 1) {
      parts.push(
        `<text x="${originX - 10}" y="${originY + y * cell + cell / 2 + 3}" text-anchor="end" font-family="ui-monospace, monospace" font-size="10" font-weight="600" fill="#71717A">${y + 1}</text>`
      );
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const bead = cells[y * width + x];
      const px = originX + x * cell;
      const py = originY + y * cell;

      if (!bead) {
        if (renderMode === 'grid') {
          parts.push(
            `<rect x="${px}" y="${py}" width="${cell}" height="${cell}" fill="none" stroke="#E4E4E7" stroke-width="0.6"/>`
          );
        }
        continue;
      }

      if (renderMode === 'beads') {
        const cx = px + cell / 2;
        const cy = py + cell / 2;
        parts.push(
          `<circle cx="${cx}" cy="${cy}" r="${(cell * 0.45).toFixed(1)}" fill="${bead.hex}"/>`,
          `<circle cx="${cx}" cy="${cy}" r="${(cell * 0.16).toFixed(1)}" fill="#F4F4F5" stroke="rgba(0,0,0,0.18)" stroke-width="0.8"/>`
        );
      } else if (renderMode === 'light-melt') {
        parts.push(
          `<rect x="${px + 0.6}" y="${py + 0.6}" width="${cell - 1.2}" height="${cell - 1.2}" rx="${(cell * 0.34).toFixed(1)}" fill="${bead.hex}" stroke="rgba(0,0,0,0.14)" stroke-width="0.7"/>`,
          `<circle cx="${px + cell / 2}" cy="${py + cell / 2}" r="${(cell * 0.145).toFixed(1)}" fill="#EAEAE8" stroke="rgba(0,0,0,0.24)" stroke-width="0.7"/>`
        );
      } else if (renderMode === 'medium-melt') {
        parts.push(
          `<rect x="${px + 0.2}" y="${py + 0.2}" width="${cell - 0.4}" height="${cell - 0.4}" rx="${(cell * 0.2).toFixed(1)}" fill="${bead.hex}" stroke="rgba(0,0,0,0.08)" stroke-width="0.6"/>`,
          `<circle cx="${px + cell / 2}" cy="${py + cell / 2}" r="${(cell * 0.078).toFixed(1)}" fill="rgba(0,0,0,0.22)"/>`
        );
      } else if (renderMode === 'flat-melt') {
        parts.push(
          `<rect x="${px}" y="${py}" width="${cell + 0.3}" height="${cell + 0.3}" rx="1.5" fill="${bead.hex}"/>`
        );
      } else {
        parts.push(
          `<rect x="${px}" y="${py}" width="${cell}" height="${cell}" fill="${bead.hex}" stroke="rgba(24,24,27,0.16)" stroke-width="0.6"/>`
        );
        if (showCodes) {
          parts.push(
            `<text x="${px + cell / 2}" y="${py + cell / 2 + 3.5}" text-anchor="middle" font-family="ui-monospace, monospace" font-size="${bead.code.length > 3 ? 8 : 9.5}" font-weight="700" fill="${getContrastText(bead.hex)}">${esc(bead.code)}</text>`
          );
        }
      }
    }
  }

  for (let x = 1; x < width; x++) {
    if (x % boardSplit === 0) {
      parts.push(
        `<line x1="${originX + x * cell}" y1="${originY}" x2="${originX + x * cell}" y2="${originY + gridH}" stroke="#EF4444" stroke-width="2" stroke-dasharray="6 4"/>`
      );
    }
  }
  for (let y = 1; y < height; y++) {
    if (y % boardSplit === 0) {
      parts.push(
        `<line x1="${originX}" y1="${originY + y * cell}" x2="${originX + gridW}" y2="${originY + y * cell}" stroke="#EF4444" stroke-width="2" stroke-dasharray="6 4"/>`
      );
    }
  }

  const bomTop = originY + gridH + 30;
  parts.push(
    `<text x="${pad}" y="${bomTop}" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="700" fill="#18181B">${esc(
      locale === 'zh'
        ? `材料清单 (${bom.length} 色 · 共 ${totalBeads} 颗)`
        : `Bead List (${bom.length} colors · ${totalBeads} total)`
    )}</text>`
  );

  const colW = (svgW - pad * 2) / bomCols;
  bom.forEach((item, idx) => {
    const col = idx % bomCols;
    const row = Math.floor(idx / bomCols);
    const bx = pad + col * colW;
    const by = bomTop + 14 + row * 28;
    parts.push(
      `<rect x="${bx}" y="${by}" width="18" height="18" rx="3" fill="${item.color.hex}" stroke="#D4D4D8"/>`,
      `<text x="${bx + 24}" y="${by + 13}" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#18181B">${esc(item.color.code)}</text>`,
      `<text x="${bx + 58}" y="${by + 13}" font-family="system-ui, sans-serif" font-size="11" fill="#52525B">${esc(item.color.name[locale])} ×${item.count}</text>`
    );
  });

  parts.push('</svg>');

  const safeName = (title || 'fusebeads-pattern')
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, '-')
    .replace(/^-|-$/g, '');
  const filename = `${safeName || 'pattern'}-${brand}-${renderMode}-fusebeads.io.svg`;
  const bytes = new TextEncoder().encode(parts.join('\n'));

  return saveExportFile({
    filename,
    bytes,
    mimeType: 'image/svg+xml;charset=utf-8',
    filterName: 'SVG Vector Image',
    extensions: ['svg'],
    locale,
  });
}
