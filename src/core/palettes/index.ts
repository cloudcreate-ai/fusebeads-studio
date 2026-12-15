import perlerRaw from './perler.json';
import artkalRaw from './artkal.json';
import hamaRaw from './hama.json';
import mardRaw from './mard.json';
import { hexToLab, hexToRgb, type LabColor, type RgbColor } from '../color';

export type BrandId = 'perler' | 'artkal' | 'hama' | 'mard';
export type SetFilter = 'full' | 'kit-48' | 'starter-24' | 'stash';

export interface BeadColor {
  code: string;
  hex: string;
  name: { en: string; zh: string };
  sets: string[];
  isClear?: boolean;
  rgb: RgbColor;
  lab: LabColor;
}

export interface BeadPalette {
  id: BrandId;
  name: { en: string; zh: string };
  beadSizesMm: number[];
  description: { en: string; zh: string };
  colors: BeadColor[];
  colorMap: Record<string, BeadColor>;
}

interface RawPalette {
  id: BrandId;
  name: { en: string; zh: string };
  beadSizesMm: number[];
  description: { en: string; zh: string };
  colors: Array<{
    code: string;
    hex: string;
    name: { en: string; zh: string };
    sets?: string[];
    isClear?: boolean;
  }>;
}

function hydratePalette(raw: RawPalette): BeadPalette {
  const colors: BeadColor[] = raw.colors.map((c) => ({
    code: c.code,
    hex: c.hex.toUpperCase(),
    name: c.name,
    sets: c.sets ?? ['full'],
    isClear: Boolean(c.isClear),
    rgb: hexToRgb(c.hex),
    lab: hexToLab(c.hex),
  }));

  const colorMap: Record<string, BeadColor> = {};
  for (const c of colors) {
    colorMap[c.code] = c;
  }

  return {
    id: raw.id,
    name: raw.name,
    beadSizesMm: raw.beadSizesMm,
    description: raw.description,
    colors,
    colorMap,
  };
}

export const BRAND_IDS: BrandId[] = ['perler', 'artkal', 'hama', 'mard'];

export const PALETTES: Record<BrandId, BeadPalette> = {
  perler: hydratePalette(perlerRaw as RawPalette),
  artkal: hydratePalette(artkalRaw as RawPalette),
  hama: hydratePalette(hamaRaw as RawPalette),
  mard: hydratePalette(mardRaw as RawPalette),
};

export const PALETTE_LIST: BeadPalette[] = BRAND_IDS.map((id) => PALETTES[id]);

export function getPalette(brand: BrandId): BeadPalette {
  return PALETTES[brand] ?? PALETTES.perler;
}

export function getClearBead(brand: BrandId): BeadColor {
  const pal = getPalette(brand);
  return pal.colors.find((c) => c.isClear) ?? pal.colors[0];
}

export function getFilteredColors(
  brand: BrandId,
  setFilter: SetFilter = 'full',
  excludedCodes?: Set<string>,
  ownedCodes?: Set<string>,
  excludeClear = false
): BeadColor[] {
  const palette = getPalette(brand);
  const filtered = palette.colors.filter((c) => {
    if (excludeClear && c.isClear) return false;
    if (setFilter === 'stash') {
      if (ownedCodes && ownedCodes.size > 0 && !ownedCodes.has(c.code)) return false;
    } else if (setFilter !== 'full' && !c.sets.includes(setFilter)) {
      return false;
    }
    if (excludedCodes && excludedCodes.has(c.code)) return false;
    return true;
  });
  if (filtered.length > 0) return filtered;
  return excludeClear ? palette.colors.filter((c) => !c.isClear) : palette.colors;
}
