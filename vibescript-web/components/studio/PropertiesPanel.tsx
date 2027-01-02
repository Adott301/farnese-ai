'use client';

import React from 'react';
import { Sliders, Move, Palette, Gauge, PanelRightClose, PanelRightOpen, Film, Mic, Music, Type } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { TimelineClip, TrackType } from './types';

interface PropertiesPanelProps {
  selectedClip: TimelineClip | null;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip['properties']>) => void;
  clips?: TimelineClip[];
  totalDurationSec?: number;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

const COLOR_SWATCHES = ['#ffffff', '#f472b6', '#38bdf8', '#10b981', '#fbbf24', '#a855f7'];
const SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

export function PropertiesPanel({
  selectedClip,
  onUpdateClip,
  clips = [],
  totalDurationSec = 30,
  isCollapsed = false,
  onToggleCollapse,
}: PropertiesPanelProps) {
  const t = useTranslations('StudioEditor.properties');
  const tTracks = useTranslations('StudioEditor.timeline.tracks');

  if (isCollapsed) {
    return (
      <aside className="hidden lg:flex w-10 shrink-0 border-l border-zinc-200 dark:border-[#E6C27A]/30 bg-white dark:bg-zinc-950/75 flex-col items-center py-2.5 gap-2">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={t('expandPanel')}
          title={t('expandPanel')}
          data-testid="studio-properties-toggle"
          className="inline-flex size-7 items-center justify-center rounded-lg border border-border/60 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
        >
          <PanelRightOpen className="size-3.5" />
        </button>
        <Sliders className="size-3.5 text-pink-500/80" aria-hidden="true" />
      </aside>
    );
  }

  const trackSummary: { id: TrackType; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'video', icon: Film },
    { id: 'voice', icon: Mic },
    { id: 'music', icon: Music },
    { id: 'text', icon: Type },
  ];

  return (
    <aside className="hidden lg:flex w-68 xl:w-76 shrink-0 border-l border-zinc-200 dark:border-[#E6C27A]/30 bg-white shadow-sm dark:shadow-none dark:bg-zinc-950/75 backdrop-blur-md antialiased tracking-[-0.01em] flex-col">
      <div className="px-4 py-3 border-b border-zinc-200/80 dark:border-[#E6C27A]/25 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sliders className="size-4 shrink-0 text-pink-500" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-foreground truncate">
            {selectedClip ? t('title') : t('projectSection')}
          </h2>
        </div>
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={t('collapsePanel')}
            title={t('collapsePanel')}
            data-testid="studio-properties-toggle"
            className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer shrink-0"
          >
            <PanelRightClose className="size-3.5" />
          </button>
        )}
      </div>

      {!selectedClip ? (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="rounded-xl border border-amber-700/35 bg-zinc-50/70 dark:border-[#E6C27A]/35 dark:bg-zinc-950/75 dark:shadow-[0_0_18px_-6px_rgba(230,194,122,0.18)] p-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-zinc-600 dark:text-zinc-300">{t('totalDuration')}</span>
              <span className="font-mono font-semibold tabular-nums text-foreground">
                {totalDurationSec.toFixed(1)}s
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-600 dark:text-zinc-300">{t('resolution')}</span>
              <span className="font-mono font-semibold tabular-nums text-foreground">1920×1080</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-600 dark:text-zinc-300">{t('fps')}</span>
              <span className="font-mono font-semibold tabular-nums text-foreground">30</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-600 dark:text-zinc-300">{t('aspectRatio')}</span>
              <span className="font-mono font-semibold tabular-nums text-foreground">16:9</span>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
              {t('clipsByTrack')}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {trackSummary.map(({ id, icon: Icon }) => {
                const count = clips.filter((c) => c.track === id).length;
                return (
                  <div
                    key={id}
                    className="flex items-center justify-between rounded-lg border border-border/70 bg-background/70 px-2.5 py-2 text-xs"
                  >
                    <span className="inline-flex items-center gap-1.5 text-zinc-700 dark:text-zinc-200 min-w-0">
                      <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate">{tTracks(id)}</span>
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-foreground">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="text-[11px] text-muted-foreground leading-relaxed">{t('emptyDesc')}</p>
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
