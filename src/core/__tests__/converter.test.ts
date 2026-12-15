// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { convertImageToBeads, type ConvertOptions } from '../converter';

function mockCanvasWithRgba(width: number, height: number, pixels: Uint8ClampedArray) {
  const originalCreate = document.createElement.bind(document);
  return vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
    if (tagName.toLowerCase() === 'canvas') {
      const mockCtx = {
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'high',
        clearRect: vi.fn(),
        drawImage: vi.fn(),
        getImageData: vi.fn(() => ({ data: pixels, width, height })),
      };
      return {
        width,
        height,
        getContext: () => mockCtx,
      } as unknown as HTMLCanvasElement;
    }
    return originalCreate(tagName);
  });
}

function makePixelBuffer(
  w: number,
  h: number,
  fn: (x: number, y: number) => [number, number, number, number]
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = fn(x, y);
      const idx = (y * w + x) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }
  return buf;
}

const BASE_OPTS: ConvertOptions = {
  targetWidth: 5,
  targetHeight: 5,
  brand: 'perler',
  setFilter: 'full',
  maxColors: 0,
  dither: false,
  denoise: false,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  bgRemovalMode: 'off',
  bgColorHex: '#FFFFFF',
  bgTolerance: 25,
  alphaThreshold: 120,
};

describe('image-to-beads converter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('never maps opaque white pixels to translucent Clear beads', () => {
    const pixels = makePixelBuffer(5, 5, () => [255, 255, 255, 255]);
    mockCanvasWithRgba(5, 5, pixels);

    const cells = convertImageToBeads({} as HTMLImageElement, BASE_OPTS);
    expect(cells).toHaveLength(25);
    expect(cells.every((c) => c !== null && !c.isClear)).toBe(true);
  });

  it('removes edge-connected custom background color while preserving enclosed pixels', () => {
    // 5x5: green border (0,255,0), red ring, green center pixel (enclosed — must survive!)
    const pixels = makePixelBuffer(5, 5, (x, y) => {
      if (x === 0 || x === 4 || y === 0 || y === 4) return [0, 255, 0, 255];
      if (x === 2 && y === 2) return [0, 255, 0, 255];
      return [220, 38, 38, 255];
    });
    mockCanvasWithRgba(5, 5, pixels);

    const cells = convertImageToBeads({} as HTMLImageElement, {
      ...BASE_OPTS,
      bgRemovalMode: 'custom',
      bgColorHex: '#00FF00',
      bgTolerance: 20,
    });

    // Corners & edges removed
    expect(cells[0]).toBeNull();
    expect(cells[24]).toBeNull();
    // Enclosed center (2,2) preserved
    expect(cells[2 * 5 + 2]).not.toBeNull();
    // Red ring preserved (8 red + 1 enclosed green = 9 non-null cells)
    expect(cells.filter(Boolean)).toHaveLength(9);
  });

  it('consolidates palette to at most maxColors', () => {
    const paletteSamples: Array<[number, number, number]> = [
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
      [255, 255, 0],
      [255, 0, 255],
    ];
    const pixels = makePixelBuffer(5, 5, (_x, y) => [...paletteSamples[y], 255]);
    mockCanvasWithRgba(5, 5, pixels);

    const cells = convertImageToBeads({} as HTMLImageElement, {
      ...BASE_OPTS,
      maxColors: 2,
    });

    const uniqueCodes = new Set(cells.filter((c): c is NonNullable<typeof c> => c !== null).map((c) => c.code));
    expect(uniqueCodes.size).toBeLessThanOrEqual(2);
  });

  it('denoises a single isolated speck surrounded by another color', () => {
    const pixels = makePixelBuffer(5, 5, (x, y) =>
      x === 2 && y === 2 ? [0, 0, 255, 255] : [220, 38, 38, 255]
    );
    mockCanvasWithRgba(5, 5, pixels);

    const cells = convertImageToBeads({} as HTMLImageElement, {
      ...BASE_OPTS,
      denoise: true,
    });

    const center = cells[2 * 5 + 2];
    const neighbor = cells[2 * 5 + 1];
    expect(center?.code).toBe(neighbor?.code);
  });
});
