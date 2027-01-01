'use client';

import React from 'react';
import { Sliders, Move, Palette, Gauge } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { TimelineClip } from './types';

interface PropertiesPanelProps {
  selectedClip: TimelineClip | null;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip['properties']>) => void;
}

const COLOR_SWATCHES = ['#ffffff', '#f472b6', '#38bdf8', '#10b981', '#fbbf24', '#a855f7'];
const SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

export function PropertiesPanel({ selectedClip, onUpdateClip }: PropertiesPanelProps) {
  const t = useTranslations('StudioEditor.properties');
  const tTracks = useTranslations('StudioEditor.timeline.tracks');

  return (
    <aside className="hidden lg:flex w-68 xl:w-76 shrink-0 border-l border-zinc-200 dark:border-[#E6C27A]/30 bg-white shadow-sm dark:shadow-none dark:bg-zinc-950/75 backdrop-blur-md antialiased tracking-[-0.01em] flex-col">
      <div className="px-4 py-3 border-b border-zinc-200/80 dark:border-[#E6C27A]/25 flex items-center gap-2">
        <Sliders className="size-4 text-pink-500" />
        <h2 className="text-xs font-semibold uppercase tracking-wider text-foreground">
          {t('title')}
        </h2>
      </div>

      {!selectedClip ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-2">
          <Sliders className="size-7 text-muted-foreground/50" />
          <p className="text-xs font-medium text-foreground">{t('emptyTitle')}</p>
          <p className="text-[11px] text-muted-foreground">{t('emptyDesc')}</p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          <div className="rounded-xl border border-amber-700/35 bg-zinc-50/70 dark:border-[#E6C27A]/35 dark:bg-zinc-950/75 dark:shadow-[0_0_18px_-6px_rgba(230,194,122,0.18)] p-3 space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-pink-600 dark:text-pink-400">
              {tTracks(selectedClip.track)}
            </span>
            <p className="text-xs font-semibold text-foreground truncate">{selectedClip.label}</p>
            {selectedClip.content && (
              <p className="max-h-36 overflow-y-auto whitespace-pre-wrap text-[11px] leading-5 text-muted-foreground">
                {selectedClip.content}
              </p>
            )}
            <p className="text-[11px] tabular-nums text-muted-foreground">
              {selectedClip.startSec.toFixed(1)}s → {(selectedClip.startSec + selectedClip.durationSec).toFixed(1)}s
            </p>
          </div>

          {/* Position (X, Y) */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Move className="size-3.5 text-muted-foreground" />
              <span>{t('position')}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] text-muted-foreground">X (%)</span>
                <input
                  type="number"
                  value={selectedClip.properties.x}
                  onChange={(e) => onUpdateClip(selectedClip.id, { x: Number(e.target.value) })}
                  className="w-full rounded-lg border border-amber-700/35 bg-white px-2.5 py-1.5 text-xs text-zinc-900 dark:border-[#E6C27A]/35 dark:bg-zinc-950/75 dark:text-zinc-100 outline-none focus-visible:border-pink-500 dark:focus-visible:border-[#F2D08A]/80 focus-visible:ring-1 focus-visible:ring-pink-500/40 dark:focus-visible:ring-[#F2D08A]/40"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-muted-foreground">Y (%)</span>
                <input
                  type="number"
                  value={selectedClip.properties.y}
                  onChange={(e) => onUpdateClip(selectedClip.id, { y: Number(e.target.value) })}
                  className="w-full rounded-lg border border-amber-700/35 bg-white px-2.5 py-1.5 text-xs text-zinc-900 dark:border-[#E6C27A]/35 dark:bg-zinc-950/75 dark:text-zinc-100 outline-none focus-visible:border-pink-500 dark:focus-visible:border-[#F2D08A]/80 focus-visible:ring-1 focus-visible:ring-pink-500/40 dark:focus-visible:ring-[#F2D08A]/40"
                />
              </label>
            </div>
          </div>

          {/* Scale */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">{t('scale')}</span>
              <span className="font-mono tabular-nums text-muted-foreground">
                {selectedClip.properties.scale}%
              </span>
            </div>
            <input
              type="range"
              min={25}
              max={200}
              value={selectedClip.properties.scale}
              onChange={(e) => onUpdateClip(selectedClip.id, { scale: Number(e.target.value) })}
              className="w-full accent-pink-600 cursor-pointer"
            />
          </div>

          {/* Color */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Palette className="size-3.5 text-muted-foreground" />
              <span>{t('color')}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {COLOR_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => onUpdateClip(selectedClip.id, { color: hex })}
                  style={{ backgroundColor: hex }}
                  aria-label={t('selectColor', { hex })}
                  className={`size-6 rounded-full border transition cursor-pointer ${
                    selectedClip.properties.color === hex
                      ? 'ring-2 ring-pink-500 ring-offset-2 ring-offset-background border-black/20'
                      : 'border-border hover:scale-110'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Speed */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Gauge className="size-3.5 text-muted-foreground" />
              <span>{t('speed')}</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {SPEED_OPTIONS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onUpdateClip(selectedClip.id, { speed: spd })}
                  className={`py-1.5 rounded-lg text-xs font-mono border transition cursor-pointer ${
                    selectedClip.properties.speed === spd
                      ? 'bg-pink-600 text-white border-pink-500'
                      : 'bg-background text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
