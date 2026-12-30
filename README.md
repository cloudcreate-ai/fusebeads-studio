# FuseBeads Studio

Open-source, **100% local & offline** fuse bead pattern maker and cross-brand color converter powering **[FuseBeads.io](https://fusebeads.io)**.

Zero accounts, zero server uploads, zero ads — use it instantly as an installable **Offline PWA**, download a **Standalone Desktop App** (macOS / Windows / Linux via Tauri v2), or embed its core engine in your own app.

---

## Use It Without Installing Code

### Option 1 — Instant Offline PWA (Desktop, iPad, Phone)
Open **[studio.fusebeads.io](https://studio.fusebeads.io)** in Chrome, Edge, or Safari and click **"Install App"** (or **Add to Dock / Home Screen**). Once installed, it runs in its own app window and works completely offline.

### Option 2 — Standalone Desktop Installer (macOS / Windows / Linux)
Download the latest `.dmg`, `.exe` / `.msi`, or `.AppImage` / `.deb` installer directly from **[GitHub Releases](https://github.com/cloudcreate-ai/fusebeads-studio/releases)** — double-click to install, no browser or Node.js required.

*(Looking for free structured bead patterns, Emoji templates & ironing guides? Visit **[FuseBeads.io](https://fusebeads.io)**.)*

---

## Features

- **Photo-to-Pattern & 1:1 Pixel Sprite Engine**: Upload, drag-and-drop, paste (`Ctrl/Cmd+V`), or load an image URL and quantize into **Perler (5mm)**, **Artkal (S/C)**, **Hama (Midi)**, or **MARD (2.6mm)** palettes using perceptual **CIEDE2000** matching — with **multi-brand palette mixing** and automatic **1:1 lossless pixel sprite import** (6–64px).
- **Finished Bead Photo → Pattern Reconstruction**: Turn real photos of finished fuse-bead crafts into editable patterns with manual rotation deskew, multi-craft cropping, auto bead-pitch detection, white balance, and automatic 1:1 reference underlay alignment.
- **Hands-Free Play Mode (Follow-Along Crafting)**:
  - **Board-by-Board Slicing** (`29×29` / `52×52`) and single-color spotlight focus with tap/drag bead check-off persistence.
  - **Contiguous Run-Length Count Badges**: Automatically displays bead counts (`4`, `6`, `10`…) on contiguous spotlight runs so you never miscount with tweezers.
  - **1:1 Transparent Pegboard Lightbox & Screen Lock**: Calibrate on-screen physical scale (`2.6mm` / `5mm`) with a 50 mm ruler, enable **Dark Lightbox Mode**, auto **Screen Wake Lock**, and **Anti-Accidental Screen Lock** (hold 1s to unlock) so laying a clear pegboard on your tablet or phone never shifts the grid.
- **Mobile-First Precision Editing**:
  - **Immersive `100dvh` Fullscreen Mode**, GPU-composited motion transitions, and native swipe-down bottom sheets.
  - **Dotpict-Style Zero-Occlusion Precision Cursor**: Slide anywhere on the canvas to aim the reticle without your finger blocking the target bead, then tap/hold `Dot!` or `Erase`.
  - **Multi-Touch Gesture Arbitration**: 2-finger pinch-zoom & pan with automatic accidental-dot rollback, 2-finger tap Undo / 3-finger tap Redo, plus a one-handed quick used-color strip.
- **5-State Visual & Ironing Preview**: Switch seamlessly between **Grid**, **Raw Beads**, **Light Melt**, **Medium Melt**, and **Flat Melt** to preview the finished melted craft before ironing.
- **Practical Craft Workflows**:
  - **My Colors Stash**: Save the bead codes you actually own (`localStorage`) and restrict conversion to your stash.
  - **1-Click Clear Bead Reinforcement**: Automatically add/remove translucent Clear beads (`P19` / `S00` / `H19` / `T1`) around fragile hairclips, window paper-cuts, and keychain ears.
  - **Pegboard & Craft Presets**: `14×14`, `29×29`, `52×52`, `58×58`, plus craft presets (`20×8` hairclip, `29×9` mini couplet, `20×20` coaster).
  - **Pixel Editor & Shortcuts**: Draw (`B`), Erase (`E`), Bucket Fill (`G`), Global Color Replace (`R`), Eyedropper (`I`), Pan (`H`), Horizontal Flip, Reference Underlay/Overlay Tracing, and Undo/Redo (`Ctrl/Cmd+Z/Y`).
- **Multiple Exports (Free, Zero Watermark Paywall)**: High-DPI PNG with BOM (plus mobile long-press / native Share Sheet preview), editable vector SVG, **1:1 tiled A4 Printable PDF** with a 50 mm calibration ruler, and portable `.fusebeads.json` project save/load.
- **Cross-Brand Color Converter**: Instant CIEDE2000 ΔE substitute lookup across Perler, Artkal, Hama, and MARD.
- **Multilingual UI**: English, 简体中文, and 繁體中文 support.

---

## Companion Resources on FuseBeads.io

- **[Free Online Pattern Maker](https://fusebeads.io)** — Full browser studio with zero login or ads
- **[Interactive Pattern Library](https://fusebeads.io/patterns)** — Copyright-safe original & Emoji patterns with live brand switching
- **[Cross-Brand Color Charts & Converter](https://fusebeads.io/colors)** — Perler, Artkal, Hama & MARD CIEDE2000 lookup
- **[Bead Size, Pegboard & Weight Calculator](https://fusebeads.io/calculator)** — Bidirectional grid ↔ cm/inch, board count & bag estimator
- **[Ironing Effects & Temperature Guide](https://fusebeads.io/guides/perler-bead-ironing-effects)** — 6-state real visual comparison (Raw, Light, Medium, Flat, Matte Towel & Over-ironed)

---

## Architecture (Shared Single Core)

```text
src/
├── core/        # Framework-free TypeScript engine (palettes, CIEDE2000, converter, canvas renderer, PNG/SVG/PDF exporters)
├── studio/      # Reusable React UI components (<BeadStudio />, <PatternTracker />, <ColorMatcher />)
└── app/         # Standalone offline PWA & desktop UI shell + bundled sample patterns
src-tauri/       # Lightweight Tauri v2 native desktop shell (~8-12 MB installers)
```

---

## Development & Building Locally

Requires **Node.js 20+** and **pnpm**.

```bash
git clone https://github.com/cloudcreate-ai/fusebeads-studio.git
cd fusebeads-studio
pnpm install
```

### Web / Offline PWA
```bash
pnpm dev        # Hot-reload dev server (http://localhost:5173)
pnpm test       # Run Vitest core engine unit tests
pnpm build      # Build offline PWA into dist/
pnpm preview    # Preview installable PWA locally (http://localhost:4173)
```

### Native Desktop App (Tauri v2)
Requires the [Rust toolchain](https://rustup.rs/) installed:

```bash
pnpm desktop:dev     # Launch native desktop window with hot reload
pnpm desktop:build   # Build native installer (.dmg / .exe / .AppImage)
```

### Publishing a Desktop Release
Tag a release and push to GitHub — GitHub Actions automatically builds macOS (Apple Silicon & Intel), Windows, and Linux installers and creates a draft Release:

```bash
git tag v0.2.0
git push origin v0.2.0
```

---

## Consuming as a Shared Dependency

Other projects (including `fusebeads.io`) can consume the shared engine and studio components directly via Git dependency:

```json
{
  "dependencies": {
    "@fusebeads/studio": "github:cloudcreate-ai/fusebeads-studio#main"
  }
}
```

Available entrypoints:
- `@fusebeads/studio/core`
- `@fusebeads/studio/palettes`
- `@fusebeads/studio/studio`

---

## License

[MIT](./LICENSE) © 2026 cloudcreate.ai
