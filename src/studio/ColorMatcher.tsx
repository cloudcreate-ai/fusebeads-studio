import { useMemo, useState } from 'react';
import { ArrowRightLeft, Check, Copy, Search } from 'lucide-react';
import {
  BRAND_IDS,
  getPalette,
  PALETTE_LIST,
  type BeadColor,
  type BrandId,
} from '../core/palettes';
import { findTopMatches, getContrastText } from '../core/color';
import type { Locale } from '../core/types';

export interface ColorMatcherProps {
  locale: Locale;
  initialBrand?: BrandId;
}

function brandShortName(id: BrandId): string {
  switch (id) {
    case 'perler':
      return 'Perler';
    case 'artkal':
      return 'Artkal';
    case 'hama':
      return 'Hama';
    case 'mard':
      return 'MARD';
  }
}

export default function ColorMatcher({
  locale,
  initialBrand = 'perler',
}: ColorMatcherProps) {
  const [sourceBrand, setSourceBrand] = useState<BrandId>(initialBrand);
  const [query, setQuery] = useState('');
  const [selectedCode, setSelectedCode] = useState<string>(
    getPalette(initialBrand).colors[4]?.code ?? getPalette(initialBrand).colors[0].code
  );
  const [copiedText, setCopiedText] = useState<string | null>(null);

  const isZh = locale === 'zh';
  const sourcePalette = getPalette(sourceBrand);

  const filteredColors = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sourcePalette.colors;
    return sourcePalette.colors.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.name.en.toLowerCase().includes(q) ||
        c.name.zh.toLowerCase().includes(q) ||
        c.hex.toLowerCase().includes(q)
    );
  }, [sourcePalette, query]);

  const selectedColor: BeadColor =
    sourcePalette.colorMap[selectedCode] ?? sourcePalette.colors[0];

  const equivalentsByBrand = useMemo(() => {
    return BRAND_IDS.filter((b) => b !== sourceBrand).map((targetBrand) => {
      const targetPalette = getPalette(targetBrand);
      return {
        palette: targetPalette,
        matches: findTopMatches(selectedColor.lab, targetBrand, targetPalette.colors, 3),
      };
    });
  }, [selectedColor, sourceBrand]);

  const copyValue = (text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedText(text);
    setTimeout(() => setCopiedText((prev) => (prev === text ? null : prev)), 1500);
  };

  const gradeBadge = (grade: 'exact' | 'close' | 'similar') => {
    if (grade === 'exact') {
      return {
        label: isZh ? '极近' : 'Exact',
        fullLabel: isZh ? '极近平替' : 'Near Exact',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    }
    if (grade === 'close') {
      return {
        label: isZh ? '很近' : 'Close',
        fullLabel: isZh ? '非常接近' : 'Very Close',
        cls: 'bg-sky-50 text-sky-700 border-sky-200',
      };
    }
    return {
      label: isZh ? '近似' : 'Near',
      fullLabel: isZh ? '近似替代' : 'Similar',
      cls: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  };

  return (
    <div className="space-y-3 lg:space-y-0">
      {/* ==================== MOBILE / TABLET SPLIT-PANE (< lg): LEFT SWATCHES | RIGHT SUBSTITUTES ==================== */}
      <div className="flex flex-col gap-2.5 lg:hidden">
        {/* Compact Brand Segmented Tabs + Search */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-2.5 shadow-xs">
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-zinc-100 p-0.5">
            {PALETTE_LIST.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSourceBrand(p.id);
                  setSelectedCode(p.colors[4]?.code ?? p.colors[0].code);
                }}
                className={`rounded-lg py-1.5 text-xs font-bold transition ${
                  sourceBrand === p.id
                    ? 'bg-zinc-900 text-white shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {brandShortName(p.id)}
              </button>
            ))}
          </div>

          <div className="relative mt-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isZh
                  ? '搜色号、颜色名或 Hex（如 P05 / 亮橙）...'
                  : 'Search code, name, or Hex (e.g. P05)...'
              }
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 py-1.5 pr-3 pl-8 text-xs text-zinc-900 outline-none focus:border-zinc-900 focus:bg-white"
            />
          </div>
        </div>

        {/* Side-by-Side Split View: Left = Pick Source Color, Right = Instant Cross-Brand Substitutes */}
        <div className="flex h-[calc(100dvh-168px)] min-h-[420px] gap-2">
          {/* Left Column: Scrollable Source Swatch List */}
          <div className="flex w-[114px] shrink-0 flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xs sm:w-[148px]">
            <div className="border-b border-zinc-100 bg-zinc-50/80 px-2.5 py-1.5 text-[10px] font-extrabold text-zinc-500">
              {brandShortName(sourceBrand)} ({filteredColors.length})
            </div>
            <div className="studio-scroll flex-1 space-y-1 overflow-y-auto p-1.5">
              {filteredColors.map((c) => {
                const active = c.code === selectedColor.code;
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setSelectedCode(c.code)}
                    className={`flex w-full items-center gap-2 rounded-xl border p-1.5 text-left transition ${
                      active
                        ? 'border-zinc-900 bg-zinc-900 text-white shadow-2xs'
                        : 'border-zinc-100 bg-white text-zinc-800 active:bg-zinc-100'
                    }`}
                  >
                    <span
                      className="h-7 w-7 shrink-0 rounded-lg border border-black/15 shadow-2xs"
                      style={{ backgroundColor: c.hex }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono text-[11px] font-extrabold leading-tight">
                        {c.code}
                      </div>
                      <div
                        className={`truncate text-[10px] leading-tight ${
                          active ? 'text-zinc-300' : 'text-zinc-500'
                        }`}
                      >
                        {c.name[locale]}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Column: Selected Swatch + Cross-Brand Substitutes */}
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xs">
            <div className="flex items-center gap-2.5 border-b border-zinc-100 bg-zinc-50/80 p-2.5">
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-black/10 shadow-2xs"
                style={{
                  backgroundColor: selectedColor.hex,
                  color: getContrastText(selectedColor.hex),
                }}
              >
                <span className="font-mono text-xs font-extrabold">{selectedColor.code}</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 text-[10px] font-bold text-rose-600">
                  <ArrowRightLeft className="h-3 w-3 shrink-0" />
                  <span className="truncate">
                    {isZh ? '跨品牌平替推荐' : 'Cross-Brand Matches'}
                  </span>
                </div>
                <div className="truncate text-sm font-extrabold text-zinc-900">
                  {selectedColor.code} · {selectedColor.name[locale]}
                </div>
                <button
                  type="button"
                  onClick={() => copyValue(`${selectedColor.code} (${selectedColor.hex})`)}
                  className="mt-0.5 inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-zinc-500"
                >
                  {copiedText === `${selectedColor.code} (${selectedColor.hex})` ? (
                    <Check className="h-2.5 w-2.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-2.5 w-2.5" />
                  )}
                  {selectedColor.hex}
                </button>
              </div>
            </div>

            <div className="studio-scroll flex-1 space-y-2.5 overflow-y-auto p-2.5">
              {equivalentsByBrand.map(({ palette, matches }) => (
                <div key={palette.id} className="rounded-xl border border-zinc-200/80 p-2">
                  <div className="mb-1.5 flex items-center justify-between px-0.5">
                    <span className="text-[11px] font-extrabold text-zinc-900">
                      {brandShortName(palette.id)}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-400">
                      {palette.beadSizesMm.join('/')}mm
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {matches.map((m, idx) => {
                      const badge = gradeBadge(m.grade);
                      return (
                        <button
                          key={m.color.code}
                          type="button"
                          onClick={() => copyValue(m.color.code)}
                          className="flex w-full items-center justify-between gap-1.5 rounded-lg bg-zinc-50 px-2 py-1.5 text-left active:bg-zinc-100"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <div className="flex h-7 w-8 shrink-0 overflow-hidden rounded-md border border-black/10">
                              <span
                                className="h-full w-1/2"
                                style={{ backgroundColor: selectedColor.hex }}
                              />
                              <span
                                className="h-full w-1/2"
                                style={{ backgroundColor: m.color.hex }}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1">
                                <span className="font-mono text-xs font-extrabold text-zinc-900">
                                  {m.color.code}
                                </span>
                                {idx === 0 && (
                                  <span className="rounded bg-zinc-900 px-1 text-[9px] font-bold text-white">
                                    #1
                                  </span>
                                )}
                              </div>
                              <div className="truncate text-[10px] text-zinc-500">
                                {m.color.name[locale]} · ΔE {m.deltaE.toFixed(1)}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[9.5px] font-bold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            {copiedText === m.color.code ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3 text-zinc-400" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ==================== DESKTOP FULL LAYOUT (lg+) ==================== */}
      <div className="hidden gap-6 lg:grid lg:grid-cols-12">
        {/* Left: Brand Tabs + Searchable Swatch Grid */}
        <div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {PALETTE_LIST.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSourceBrand(p.id);
                    setSelectedCode(p.colors[4]?.code ?? p.colors[0].code);
                  }}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                    sourceBrand === p.id
                      ? 'bg-zinc-900 text-white shadow-xs'
                      : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                  }`}
                >
                  {p.name[locale]}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isZh
                  ? '搜索色号、中文名、英文名或 Hex（如 B12 / 红 / #D8262E）...'
                  : 'Search by code, color name, or Hex (e.g. P05, Coral, #FF6A13)...'
              }
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 py-2.5 pr-4 pl-10 text-sm text-zinc-900 outline-none transition focus:border-zinc-900 focus:bg-white"
            />
          </div>

          <div className="studio-scroll max-h-[500px] overflow-y-auto pr-1">
            <div className="grid grid-cols-4 gap-2 xl:grid-cols-5">
              {filteredColors.map((c) => {
                const active = c.code === selectedColor.code;
                const textHex = getContrastText(c.hex);
                return (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setSelectedCode(c.code)}
                    className={`group flex flex-col overflow-hidden rounded-xl border text-left transition ${
                      active
                        ? 'border-zinc-900 ring-2 ring-zinc-900'
                        : 'border-zinc-200 hover:border-zinc-400'
                    }`}
                  >
                    <div
                      className="flex h-12 w-full shrink-0 items-end justify-between p-2"
                      style={{ backgroundColor: c.hex, color: textHex }}
                    >
                      <span className="font-mono text-xs font-extrabold">{c.code}</span>
                    </div>
                    <div className="w-full shrink-0 bg-white px-2 py-1.5">
                      <div className="truncate text-[11px] font-semibold text-zinc-800">
                        {c.name[locale]}
                      </div>
                      <div className="font-mono text-[10px] text-zinc-400">{c.hex}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Perceptual Cross-Brand Equivalents */}
        <div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs lg:col-span-5">
          <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-rose-600 uppercase">
            <ArrowRightLeft className="h-3.5 w-3.5" />
            {isZh ? 'CIEDE2000 感知色差平替结果' : 'CIEDE2000 Perceptual Substitutes'}
          </div>

          <div className="flex items-center gap-4 rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
            <div
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-black/10 shadow-sm"
              style={{
                backgroundColor: selectedColor.hex,
                color: getContrastText(selectedColor.hex),
              }}
            >
              <span className="font-mono text-sm font-extrabold">{selectedColor.code}</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-zinc-500">
                {sourcePalette.name[locale]}
              </div>
              <div className="truncate text-lg font-extrabold text-zinc-900">
                {selectedColor.code} · {selectedColor.name[locale]}
              </div>
              <div className="mt-1 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyValue(`${selectedColor.code} (${selectedColor.hex})`)}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100"
                >
                  {copiedText === `${selectedColor.code} (${selectedColor.hex})` ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {selectedColor.hex}
                </button>
                <span className="text-[11px] text-zinc-400">
                  {selectedColor.name[locale === 'zh' ? 'en' : 'zh']}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {equivalentsByBrand.map(({ palette, matches }) => (
              <div key={palette.id} className="rounded-xl border border-zinc-200/80 p-3.5">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-zinc-900">
                    {palette.name[locale]}
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    {palette.beadSizesMm.join(' / ')} mm
                  </span>
                </div>
                <div className="space-y-2">
                  {matches.map((m, idx) => {
                    const badge = gradeBadge(m.grade);
                    return (
                      <div
                        key={m.color.code}
                        className="flex items-center justify-between gap-2 rounded-lg bg-zinc-50/90 p-2"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-10 overflow-hidden rounded-md border border-black/10 shadow-2xs">
                            <span
                              className="h-full w-1/2"
                              style={{ backgroundColor: selectedColor.hex }}
                            />
                            <span
                              className="h-full w-1/2"
                              style={{ backgroundColor: m.color.hex }}
                            />
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-xs font-extrabold text-zinc-900">
                                {m.color.code}
                              </span>
                              <span className="text-xs font-medium text-zinc-700">
                                {m.color.name[locale]}
                              </span>
                              {idx === 0 && (
                                <span className="rounded bg-zinc-900 px-1.5 py-0.2 text-[10px] font-bold text-white">
                                  Top 1
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[10px] text-zinc-400">
                              {m.color.hex} · ΔE {m.deltaE.toFixed(1)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                          >
                            {badge.fullLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyValue(m.color.code)}
                            title={isZh ? '复制色号' : 'Copy code'}
                            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-900"
                          >
                            {copiedText === m.color.code ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
