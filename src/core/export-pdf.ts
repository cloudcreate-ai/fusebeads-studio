import type { BeadColor, BrandId } from './palettes';
import { getPalette } from './palettes';
import { getContrastText, hexToRgb } from './color';
import { computeBomFromCells } from './pattern';
import { saveExportFile } from './save-file';
import type { Locale } from './types';

export interface ExportPdfOptions {
  title: string;
  width: number;
  height: number;
  brand: BrandId;
  cells: Array<BeadColor | null>;
  beadSizeMm: 2.6 | 5;
  locale: Locale;
}

export async function exportTrueScalePdf(options: ExportPdfOptions): Promise<boolean> {
  const { jsPDF } = await import('jspdf');
  const { title, width, height, brand, cells, beadSizeMm, locale } = options;
  const palette = getPalette(brand);
  const { totalBeads, bom } = computeBomFromCells(cells);

  const pageW = 210;
  const pageH = 297;
  const marginX = 15;
  const marginTop = 26;
  const marginBottom = 18;

  const usableW = pageW - marginX * 2;
  const usableH = pageH - marginTop - marginBottom;

  const maxColsPerPage = beadSizeMm === 5 ? 29 : Math.floor(usableW / beadSizeMm);
  const maxRowsPerPage = beadSizeMm === 5 ? 45 : Math.floor(usableH / beadSizeMm);

  const pageCols = Math.max(1, Math.ceil(width / maxColsPerPage));
  const pageRows = Math.max(1, Math.ceil(height / maxRowsPerPage));

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const safeTitle = title.replace(/[^\x20-\x7E]/g, '').trim() || 'FuseBeads Pattern';

  let pageIndex = 0;

  for (let py = 0; py < pageRows; py++) {
    for (let px = 0; px < pageCols; px++) {
      if (pageIndex > 0) doc.addPage();
      pageIndex++;

      const startX = px * maxColsPerPage;
      const startY = py * maxRowsPerPage;
      const endX = Math.min(width, startX + maxColsPerPage);
      const endY = Math.min(height, startY + maxRowsPerPage);
      const tileW = (endX - startX) * beadSizeMm;
      const tileH = (endY - startY) * beadSizeMm;

      const originX = (pageW - tileW) / 2;
      const originY = marginTop;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(24, 24, 27);
      doc.text(
        `${safeTitle} — 1:1 Scale (${beadSizeMm}mm) · Tile (${px + 1}/${pageCols}, ${py + 1}/${pageRows})`,
        marginX,
        14
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 100, 110);
      doc.text(
        `Print at 100% Actual Size (Do Not Scale) · Palette: ${palette.name.en} · Grid: ${width}x${height} · Total: ${totalBeads} beads`,
        marginX,
        20
      );

      const calX = pageW - marginX - 50;
      const calY = 10;
      doc.setDrawColor(24, 24, 27);
      doc.setLineWidth(0.3);
      doc.line(calX, calY, calX + 50, calY);
      doc.line(calX, calY - 1.5, calX, calY + 1.5);
      doc.line(calX + 50, calY - 1.5, calX + 50, calY + 1.5);
      doc.setFontSize(7);
      doc.text('50 mm scale check', calX + 13, calY - 2);

      for (let y = startY; y < endY; y++) {
        for (let x = startX; x < endX; x++) {
          const bead = cells[y * width + x];
          const rx = originX + (x - startX) * beadSizeMm;
          const ry = originY + (y - startY) * beadSizeMm;

          if (bead) {
            const [r, g, b] = hexToRgb(bead.hex);
            doc.setFillColor(r, g, b);
            doc.setDrawColor(210, 210, 215);
            doc.setLineWidth(0.12);
            doc.rect(rx, ry, beadSizeMm, beadSizeMm, 'FD');

            if (beadSizeMm >= 4.5) {
              const contrast = getContrastText(bead.hex);
              if (contrast === '#FFFFFF') doc.setTextColor(255, 255, 255);
              else doc.setTextColor(24, 24, 27);
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(bead.code.length > 3 ? 4.3 : 5.2);
              doc.text(bead.code, rx + beadSizeMm / 2, ry + beadSizeMm / 2 + 0.9, {
                align: 'center',
              });
            }
          } else {
            doc.setDrawColor(235, 235, 240);
            doc.setLineWidth(0.1);
            doc.rect(rx, ry, beadSizeMm, beadSizeMm, 'S');
          }
        }
      }

      doc.setDrawColor(239, 68, 68);
      doc.setLineWidth(0.45);
      for (let x = startX + 1; x < endX; x++) {
        if (x % 29 === 0) {
          const lx = originX + (x - startX) * beadSizeMm;
          doc.line(lx, originY, lx, originY + tileH);
        }
      }
      for (let y = startY + 1; y < endY; y++) {
        if (y % 29 === 0) {
          const ly = originY + (y - startY) * beadSizeMm;
          doc.line(originX, ly, originX + tileW, ly);
        }
      }

      doc.setDrawColor(24, 24, 27);
      doc.setLineWidth(0.4);
      doc.rect(originX, originY, tileW, tileH, 'S');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(130, 130, 140);
      doc.text(
        `Cols ${startX + 1}-${endX}, Rows ${startY + 1}-${endY}  ·  fusebeads.io`,
        marginX,
        pageH - 10
      );
    }
  }

  doc.addPage();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(24, 24, 27);
  doc.text(`Bead Shopping List (BOM) — ${safeTitle}`, marginX, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(82, 82, 91);
  doc.text(
    `Brand: ${palette.name.en}  |  Bead Size: ${beadSizeMm}mm  |  Grid: ${width}x${height}  |  Total Beads: ${totalBeads} (${bom.length} colors)`,
    marginX,
    25
  );

  const rowY = 36;
  const colWidth = 60;
  bom.forEach((item, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const bx = marginX + col * colWidth;
    const by = rowY + row * 10;

    if (by > pageH - 22) return;

    const [r, g, b] = hexToRgb(item.color.hex);
    doc.setFillColor(r, g, b);
    doc.setDrawColor(180, 180, 185);
    doc.setLineWidth(0.2);
    doc.rect(bx, by - 4, 5.5, 5.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(24, 24, 27);
    doc.text(item.color.code, bx + 8, by);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(63, 63, 70);
    doc.text(`${item.color.name.en} (${item.count})`, bx + 19, by);
  });

  doc.setFontSize(8);
  doc.setTextColor(140, 140, 150);
  doc.text('Generated with FuseBeads Studio · https://fusebeads.io', marginX, pageH - 10);

  const fileSlug = safeTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pattern';
  const filename = `${fileSlug}-${brand}-${beadSizeMm}mm-1to1-fusebeads.io.pdf`;
  const pdfBytes = new Uint8Array(doc.output('arraybuffer'));

  return saveExportFile({
    filename,
    bytes: pdfBytes,
    mimeType: 'application/pdf',
    filterName: 'PDF Document',
    extensions: ['pdf'],
    locale,
  });
}
