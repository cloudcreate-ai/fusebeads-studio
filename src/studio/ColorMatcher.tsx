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
        label: isZh ? '极近平替' : 'Near Exact',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    }
    if (grade === 'close') {
      return {
        label: isZh ? '非常接近' : 'Very Close',
        cls: 'bg-sky-50 text-sky-700 border-sky-200',
      };
    }
    return {
      label: isZh ? '近似替代' : 'Similar',
      cls: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  };

  return (
    <div className="grid gap-5 sm:gap-6 lg:grid-cols-12">
      {/* Left: Brand Tabs + Searchable Swatch Grid */}
      <div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-7">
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

        <div className="studio-scroll max-h-[340px] overflow-y-auto pr-1 sm:max-h-[480px]">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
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
                    className="flex h-11 w-full shrink-0 items-end justify-between p-1.5 sm:h-12 sm:p-2"
                    style={{ backgroundColor: c.hex, color: textHex }}
                  >
                    <span className="font-mono text-xs font-extrabold">{c.code}</span>
                  </div>
                  <div className="w-full shrink-0 bg-white px-1.5 py-1.5 sm:px-2">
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
      <div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-5">
        <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-rose-600 uppercase">
          <ArrowRightLeft className="h-3.5 w-3.5" />
          {isZh ? 'CIEDE2000 感知色差平替结果' : 'CIEDE2000 Perceptual Substitutes'}
        </div>

        {/* Selected Swatch Hero */}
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

        {/* Equivalents across the other 3 brands */}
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
                        {/* Split comparison chip: left = source, right = target */}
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
                          {badge.label}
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
  );
}
