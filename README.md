# FuseBeads Studio

Open-source, **100% browser-local & offline-capable PWA** fuse bead pattern maker and cross-brand color converter powering **[FuseBeads.io](https://fusebeads.io)**.

Zero accounts, zero server uploads, zero ads — run it locally, install it to your desktop/tablet as an offline PWA, or import its core engine directly into your own web app.

[Live Online Version & Free Pattern Library (FuseBeads.io)](https://fusebeads.io)

---

## Features

- **Photo-to-Pattern Engine**: Upload, drag-and-drop, paste (`Ctrl/Cmd+V`), or load an image URL and quantize directly into **Perler (5mm)**, **Artkal (S/C)**, **Hama (Midi)**, or **MARD (2.6mm)** palettes using perceptual **CIEDE2000** color matching.
- **Image Fine-Tuning & Background Cutout**: Brightness, Contrast, Saturation, Eyedropper arbitrary background flood-fill cutout + tolerance slider, Floyd-Steinberg dithering, max-color consolidation, and isolated-bead denoising.
- **5-State Visual & Ironing Preview**: Switch seamlessly between **Grid**, **Raw Beads**, **Light Melt**, **Medium Melt**, and **Flat Melt** to preview the finished melted craft before ironing.
- **1:1 Physical Scale**: Toggle on-screen **1:1 Real Size (2.6mm / 5mm)** preview and export **1:1 tiled A4 Printable PDFs** with a 50 mm calibration ruler so you can place clear pegboards directly on top.
- **Practical Craft Workflows**:
  - **My Colors Stash**: Save the bead codes you actually own (persisted in `localStorage`) and restrict conversion to your stash.
  - **1-Click Clear Bead Reinforcement**: Automatically add/remove translucent Clear beads (`P19` / `S00` / `H19` / `T1`) around fragile hairclips, window paper-cuts, and keychain ears.
  - **Pegboard Presets**: `14×14`, `29×29`, `52×52`, `58×58`, plus craft presets (`20×8` hairclip, `29×9` mini couplet, `20×20` coaster).
  - **Pixel Editor & Shortcuts**: Draw (`B`), Erase (`E`), Bucket Fill (`G`), Global Color Replace (`R`), Eyedropper (`I`), Horizontal Flip, Reference Tracing Overlay, and Undo/Redo (`Ctrl/Cmd+Z/Y`).
- **Multiple Exports**: High-DPI PNG with BOM, editable vector SVG, 1:1 physical-scale A4 PDF, and portable JSON project save/load.
- **Cross-Brand Color Converter**: Instant CIEDE2000 ΔE substitute lookup across Perler, Artkal, Hama, and MARD.
- **Offline PWA + Bilingual UI**: Full English & 中文 interface with offline Service Worker caching.

---

## Run Locally / Install as Desktop PWA

Requires **Node.js 20+** and **pnpm** (or npm).

```bash
git clone https://github.com/cloudcreate-ai/fusebeads-studio.git
cd fusebeads-studio
pnpm install
pnpm dev
```

Open `http://localhost:5173` in your browser.

### Build Production Offline PWA

```bash
pnpm build
pnpm preview
```

In Chrome / Edge / Safari, click **"Install App"** (or the address-bar install icon) to install **FuseBeads Studio** as a standalone offline desktop or mobile app.

---

## Architecture (Shared Single Core)

This repository is structured into 3 cleanly separated layers so both the standalone offline PWA and [FuseBeads.io](https://fusebeads.io) share the exact same single source of truth:

```text
src/
├── core/        # Framework-free TypeScript engine (palettes, CIEDE2000, image converter, canvas renderer, PNG/SVG/PDF exporters)
├── studio/      # Reusable React UI components (<BeadStudio />, <PatternTracker />, <ColorMatcher />)
└── app/         # Standalone offline Vite + PWA shell & bundled sample patterns
```

### Subpath Exports

Other projects (including `fusebeads.io`) can consume this repo directly via Git dependency without publishing to npm:

```json
{
  "dependencies": {
    "@fusebeads/studio": "github:cloudcreate-ai/fusebeads-studio#main"
  }
}
```

Available entrypoints:
- `@fusebeads/studio/core` — pure color math, palettes, image conversion, canvas drawing, and exporters
- `@fusebeads/studio/palettes` — bead color datasets (`perler`, `artkal`, `hama`, `mard`)
- `@fusebeads/studio/studio` — `<BeadStudio />`, `<PatternTracker />`, `<ColorMatcher />`

---

## Contributing Palettes or Improvements

Pull requests are welcome! To add a new bead brand or refine color hex calibrations, edit or add a JSON palette under `src/core/palettes/` and register it in `src/core/palettes/index.ts`.

---

## License

[MIT](./LICENSE) © FuseBeads.io Contributors
