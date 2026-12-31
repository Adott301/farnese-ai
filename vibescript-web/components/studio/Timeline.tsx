'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Film, Mic, Music, Type, Scissors, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, Trash2, Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  clampClipStart,
  computeTrimBounds,
  MIN_CLIP_DURATION,
  TIMELINE_SNAP_SEC,
  type TimelineClip,
  type TrackType,
} from './types';

interface TimelineProps {
  clips: TimelineClip[];
  selectedClipId: string | null;
  onSelectClip: (clipId: string) => void;
  onUpdateClip: (
    clipId: string,
    patch: Pick<TimelineClip, 'startSec' | 'durationSec'> &
      Partial<Pick<TimelineClip, 'trimStartSec' | 'trimEndSec'>>
  ) => void;
  onReorderClip?: (clipId: string, direction: 'left' | 'right') => void;
  onDuplicateClip?: (clipId: string) => void;
  onDeleteClip: (clipId: string) => void;
  onSplitClip: (clipId: string, atSec: number) => void;
  totalDurationSec?: number;
  currentTimeSec?: number;
  onCurrentTimeChange: (timeSec: number) => void;
}

const TRACK_ORDER: { id: TrackType; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'video', icon: Film },
  { id: 'voice', icon: Mic },
  { id: 'music', icon: Music },
  { id: 'text', icon: Type },
];

const WAVEFORM_BARS = [28, 52, 76, 40, 88, 64, 34, 72, 92, 56, 44, 80, 62, 36, 86, 48, 70, 94, 50, 38, 74, 60, 42, 82];

function AudioWaveformSvg({ seed }: { seed: string }) {
  const offset = seed.length % WAVEFORM_BARS.length;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 24"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-1.5 bottom-1 h-4 w-[calc(100%-0.75rem)] opacity-35 dark:opacity-45"
    >
      {WAVEFORM_BARS.map((_, index) => {
        const heightPct = WAVEFORM_BARS[(index + offset) % WAVEFORM_BARS.length];
        const barH = Math.max(3, (heightPct / 100) * 20);
        const y = (24 - barH) / 2;
        return (
          <rect
            key={index}
            x={index * 5 + 0.5}
            y={y}
            width={2.5}
            height={barH}
            rx={1}
            fill="currentColor"
          />
        );
      })}
    </svg>
  );
}

function TimelineBlock({
  clip,
  allClips,
  selected,
  totalDurationSec,
  trimLeftLabel,
  trimRightLabel,
  onSelect,
  onUpdate,
}: {
  clip: TimelineClip;
  allClips: TimelineClip[];
  selected: boolean;
  totalDurationSec: number;
  trimLeftLabel: string;
  trimRightLabel: string;
  onSelect: () => void;
  onUpdate: TimelineProps['onUpdateClip'];
}) {
  const dragRef = useRef<{
    pointerId: number;
    pointerX: number;
    initialStart: number;
    width: number;
    moved: boolean;
  } | null>(null);
  const [dragStartSec, setDragStartSec] = useState<number | null>(null);
  const [trimPreview, setTrimPreview] = useState<{ startSec: number; durationSec: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const resizeRef = useRef<{
    pointerId: number;
    edge: 'left' | 'right';
    pointerX: number;
    start: number;
    duration: number;
    width: number;
    moved: boolean;
  } | null>(null);

  const effectiveStart = trimPreview?.startSec ?? dragStartSec ?? clip.startSec;
  const effectiveDuration = trimPreview?.durationSec ?? clip.durationSec;
  const leftPct = (effectiveStart / totalDurationSec) * 100;
  const widthPct = (effectiveDuration / totalDurationSec) * 100;
  const isAudioTrack = clip.track === 'voice' || clip.track === 'music';

  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const track = event.currentTarget.parentElement;
    if (!track) return;
    const width = track.getBoundingClientRect().width;
    if (width <= 0) return;

    dragRef.current = {
      pointerId: event.pointerId,
      pointerX: event.clientX,
      initialStart: clip.startSec,
      width,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
    setDragStartSec(clip.startSec);
    onSelect();
  };

  const handleDragMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const initial = dragRef.current;
    if (!initial || initial.pointerId !== event.pointerId) return;
    const deltaPx = event.clientX - initial.pointerX;
    if (Math.abs(deltaPx) > 2) {
      initial.moved = true;
    }
    const deltaSec = (deltaPx / initial.width) * totalDurationSec;
    const nextStart = clampClipStart(
      initial.initialStart + deltaSec,
      clip.durationSec,
      totalDurationSec,
      TIMELINE_SNAP_SEC
    );
    setDragStartSec(nextStart);
  };

  const finishDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const initial = dragRef.current;
    if (!initial || initial.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // ignore release errors
    }

    const deltaSec = ((event.clientX - initial.pointerX) / initial.width) * totalDurationSec;
    const nextStart = clampClipStart(
      initial.initialStart + deltaSec,
      clip.durationSec,
      totalDurationSec,
      TIMELINE_SNAP_SEC
    );
    setIsDragging(false);
    setDragStartSec(null);

    if (initial.moved && Math.abs(nextStart - clip.startSec) >= 0.001) {
      onUpdate(clip.id, { startSec: nextStart, durationSec: clip.durationSec });
    }
  };

  const startResize = (edge: 'left' | 'right', event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const track = event.currentTarget.parentElement?.parentElement;
    if (!track) return;
    const width = track.getBoundingClientRect().width;
    if (width <= 0) return;

    resizeRef.current = {
      pointerId: event.pointerId,
      edge,
      pointerX: event.clientX,
      start: clip.startSec,
      duration: clip.durationSec,
      width,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setTrimPreview({ startSec: clip.startSec, durationSec: clip.durationSec });
    onSelect();
  };

  const resize = (event: React.PointerEvent<HTMLDivElement>) => {
    const initial = resizeRef.current;
    if (!initial || initial.pointerId !== event.pointerId || initial.width <= 0) return;
    event.stopPropagation();
    const deltaPx = event.clientX - initial.pointerX;
    if (Math.abs(deltaPx) > 1) initial.moved = true;
    const deltaSec = (deltaPx / initial.width) * totalDurationSec;
    const bounds = computeTrimBounds(
      allClips,
      clip.id,
      initial.edge,
      initial.start,
      initial.duration,
      deltaSec,
      totalDurationSec
    );
    setTrimPreview(bounds);
  };

  const finishResize = (event: React.PointerEvent<HTMLDivElement>) => {
    const initial = resizeRef.current;
    if (!initial || initial.pointerId !== event.pointerId) return;
    event.stopPropagation();
    resizeRef.current = null;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // ignore release errors
    }

    const deltaSec = ((event.clientX - initial.pointerX) / initial.width) * totalDurationSec;
    const bounds = computeTrimBounds(
      allClips,
      clip.id,
      initial.edge,
      initial.start,
      initial.duration,
      deltaSec,
      totalDurationSec
    );
    setTrimPreview(null);

    if (
      initial.moved &&
      (Math.abs(bounds.startSec - clip.startSec) >= 0.001 ||
        Math.abs(bounds.durationSec - clip.durationSec) >= 0.001)
    ) {
      const baseTrimStart = clip.trimStartSec ?? 0;
      if (initial.edge === 'left') {
        const startDelta = bounds.startSec - clip.startSec;
        const nextTrimStart = Math.max(0, Number((baseTrimStart + startDelta).toFixed(2)));
        const nextTrimEnd =
          clip.trimEndSec !== undefined
            ? Math.max(Number((nextTrimStart + bounds.durationSec).toFixed(2)), clip.trimEndSec)
            : Number((nextTrimStart + bounds.durationSec).toFixed(2));
        onUpdate(clip.id, {
          ...bounds,
          trimStartSec: nextTrimStart,
          trimEndSec: nextTrimEnd,
        });
      } else {
        onUpdate(clip.id, {
          ...bounds,
          trimStartSec: baseTrimStart,
          trimEndSec: Number((baseTrimStart + bounds.durationSec).toFixed(2)),
        });
      }
    }
  };

  return (
    <div
      data-draggable-id={clip.id}
      role="button"
      tabIndex={0}
      aria-label={`${clip.label}, ${effectiveStart.toFixed(2)}s - ${(effectiveStart + effectiveDuration).toFixed(2)}s`}
      onClick={onSelect}
      onPointerDown={startDrag}
      onPointerMove={handleDragMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(); }
      }}
      style={{
        left: `${leftPct}%`,
        width: `${widthPct}%`,
        touchAction: 'none',
      }}
      className={`group absolute top-1.5 bottom-1.5 flex flex-col justify-start overflow-hidden rounded-lg border px-2.5 pt-1 text-left text-[11px] font-medium select-none cursor-grab active:cursor-grabbing transition-shadow ${clip.accentClass} ${
        selected ? 'ring-2 ring-pink-600 dark:ring-pink-400 shadow-md z-10' : 'hover:brightness-95 dark:hover:brightness-110'
      } ${isDragging || trimPreview ? 'opacity-85 z-20 shadow-lg' : ''}`}
    >
      <div
        role="presentation"
        onPointerDown={(event) => startResize('left', event)}
        onPointerMove={resize}
        onPointerUp={finishResize}
        onPointerCancel={finishResize}
        style={{ touchAction: 'none' }}
        className={`absolute left-0 top-0 bottom-0 z-20 w-2.5 cursor-ew-resize rounded-l-lg bg-pink-600/20 hover:bg-pink-500/50 transition-opacity ${
          selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
        }`}
        aria-label={trimLeftLabel}
        title={trimLeftLabel}
      />
      <span className="relative z-10 block w-full truncate leading-tight pointer-events-none">
        {clip.label}
      </span>
      {isAudioTrack && <AudioWaveformSvg seed={clip.id} />}
      <div
        role="presentation"
        onPointerDown={(event) => startResize('right', event)}
        onPointerMove={resize}
        onPointerUp={finishResize}
        onPointerCancel={finishResize}
        style={{ touchAction: 'none' }}
        className={`absolute right-0 top-0 bottom-0 z-20 w-2.5 cursor-ew-resize rounded-r-lg bg-pink-600/20 hover:bg-pink-500/50 transition-opacity ${
          selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
        }`}
        aria-label={trimRightLabel}
        title={trimRightLabel}
      />
    </div>
  );
}

export function Timeline({
  clips,
  selectedClipId,
  onSelectClip,
  onUpdateClip,
  onReorderClip,
  onDuplicateClip,
  onDeleteClip,
  onSplitClip,
  totalDurationSec = 30,
  currentTimeSec = 4,
  onCurrentTimeChange,
}: TimelineProps) {
  const t = useTranslations('StudioEditor.timeline');
  const [zoomScale, setZoomScale] = useState(1);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const ticks = [0, 5, 10, 15, 20, 25, 30].filter((sec) => sec <= totalDurationSec);
  const rulerRef = useRef<HTMLDivElement>(null);

  const selectedClip = clips.find((c) => c.id === selectedClipId) || null;
  const sameTrackClips = selectedClip
    ? clips
        .filter((c) => c.track === selectedClip.track)
        .sort((a, b) => a.startSec - b.startSec || (a.order ?? 0) - (b.order ?? 0))
    : [];
  const selectedTrackIdx = selectedClip ? sameTrackClips.findIndex((c) => c.id === selectedClip.id) : -1;
  const canMoveLeft = Boolean(onReorderClip && selectedTrackIdx > 0);
  const canMoveRight = Boolean(onReorderClip && selectedTrackIdx >= 0 && selectedTrackIdx < sameTrackClips.length - 1);
  const canSplit = Boolean(
    selectedClip &&
      currentTimeSec >= selectedClip.startSec + MIN_CLIP_DURATION &&
      currentTimeSec <= selectedClip.startSec + selectedClip.durationSec - MIN_CLIP_DURATION
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName ?? '')) return;

      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedClipId) {
        event.preventDefault();
        onDeleteClip(selectedClipId);
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd' && selectedClipId && onDuplicateClip) {
        event.preventDefault();
        onDuplicateClip(selectedClipId);
        return;
      }

      if (
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        event.key.toLowerCase() === 's' &&
        selectedClip &&
        canSplit
      ) {
        event.preventDefault();
        onSplitClip(selectedClip.id, currentTimeSec);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedClipId, selectedClip, canSplit, currentTimeSec, onDeleteClip, onDuplicateClip, onSplitClip]);

  const seekFromClientX = (clientX: number) => {
    if (!rulerRef.current) return;
    const rect = rulerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onCurrentTimeChange(ratio * totalDurationSec);
  };

  const playheadPct = Math.min(100, Math.max(0, (currentTimeSec / totalDurationSec) * 100));

  return (
    <div className="h-64 sm:h-72 shrink-0 border-t border-border bg-zinc-50 dark:bg-zinc-950/90 flex flex-col select-none">
      {/* Timeline Toolbar */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-border bg-zinc-100/90 dark:bg-zinc-900/90">
        <div className="flex items-center gap-2 text-xs font-medium">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={canSplit ? undefined : 0} className="inline-flex">
                  <button
                    type="button"
                    disabled={!canSplit}
                    onClick={() => selectedClip && onSplitClip(selectedClip.id, currentTimeSec)}
                    aria-label={t('split')}
                    className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border/80 bg-background px-2.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Scissors className="size-3.5" />
                    <span>{t('split')}</span>
                  </button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="top">
                {canSplit ? t('splitTooltip') : t('splitDisabledTooltip')}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          {onDuplicateClip && (
            <button
              type="button"
              disabled={!selectedClipId}
              onClick={() => selectedClipId && onDuplicateClip(selectedClipId)}
              aria-label={t('duplicate')}
              title={t('duplicateTooltip')}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/80 bg-background px-2 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Copy className="size-3.5" />
              <span className="hidden lg:inline">{t('duplicate')}</span>
            </button>
          )}

          <button
            type="button"
            disabled={!selectedClipId}
            onClick={() => selectedClipId && onDeleteClip(selectedClipId)}
            aria-label={t('delete')}
            title={t('deleteTooltip')}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/80 bg-background px-2 text-xs font-medium text-red-600 dark:text-red-400 shadow-2xs transition-colors hover:bg-red-500/10 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Trash2 className="size-3.5" />
            <span className="hidden lg:inline">{t('delete')}</span>
          </button>

          {onReorderClip && (
            <div className="inline-flex items-center gap-1 border-l border-border/70 pl-2">
              <button
                type="button"
                disabled={!canMoveLeft}
                onClick={() => selectedClip && onReorderClip(selectedClip.id, 'left')}
                aria-label={t('moveEarlier')}
                title={t('moveEarlier')}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border/80 bg-background text-foreground shadow-2xs transition-colors hover:bg-muted disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="size-3.5" />
              </button>
              <button
                type="button"
                disabled={!canMoveRight}
                onClick={() => selectedClip && onReorderClip(selectedClip.id, 'right')}
                aria-label={t('moveLater')}
                title={t('moveLater')}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border/80 bg-background text-foreground shadow-2xs transition-colors hover:bg-muted disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronRight className="size-3.5" />
              </button>
            </div>
          )}

          <span className="hidden md:inline text-[10px] font-mono text-muted-foreground pl-1">
            {t('snapHint', { step: `${TIMELINE_SNAP_SEC}s` })}
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-muted-foreground">
          <button
            type="button"
            onClick={() => setZoomScale((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
            aria-label={t('zoomOut')}
            title={t('zoomOut')}
            className="p-1.5 rounded-md hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          >
            <ZoomOut className="size-3.5" />
          </button>
          <div className="w-16 h-1.5 rounded-full bg-zinc-300 dark:bg-zinc-700 overflow-hidden">
            <div
              className="h-full bg-pink-600 dark:bg-pink-500 rounded-full transition-all"
              style={{ width: `${((zoomScale - 1) / 1.5) * 70 + 30}%` }}
            />
          </div>
          <button
            type="button"
            onClick={() => setZoomScale((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
            aria-label={t('zoomIn')}
            title={t('zoomIn')}
            className="p-1.5 rounded-md hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          >
            <ZoomIn className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Ruler + Tracks */}
      <div className="flex-1 overflow-y-auto overflow-x-auto relative">
        <div style={{ minWidth: `${Math.round(680 * zoomScale)}px` }}>
          {/* Time Ruler */}
          <div className="flex border-b border-border bg-zinc-100/95 dark:bg-zinc-900/95 sticky top-0 z-20">
            <div className="w-28 shrink-0 border-r border-border px-3 py-1.5 text-[11px] font-semibold text-foreground/80">
              {t('tracksLabel')}
            </div>
            <div
              ref={rulerRef}
              onPointerDown={(e) => {
                setIsScrubbing(true);
                e.currentTarget.setPointerCapture(e.pointerId);
                seekFromClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (isScrubbing) seekFromClientX(e.clientX);
              }}
              onPointerUp={() => setIsScrubbing(false)}
              onPointerCancel={() => setIsScrubbing(false)}
              role="slider"
              aria-label={t('playheadAria')}
              aria-valuemin={0}
              aria-valuemax={totalDurationSec}
              aria-valuenow={currentTimeSec}
              tabIndex={0}
              className="flex-1 relative h-7 flex items-center cursor-ew-resize"
            >
              {ticks.map((sec) => (
                <div
                  key={sec}
                  style={{ left: `${(sec / totalDurationSec) * 100}%` }}
                  className="absolute top-0 bottom-0 flex flex-col justify-between -translate-x-1/2 pointer-events-none"
                >
                  <span className="text-[10px] font-mono tabular-nums text-zinc-600 dark:text-zinc-400 px-1">
                    00:{String(sec).padStart(2, '0')}
                  </span>
                  <span className="w-px h-2 bg-zinc-400/70 dark:bg-zinc-600 mx-auto" />
                </div>
              ))}
            </div>
          </div>

          {/* Tracks & Playhead */}
          <div className="relative divide-y divide-border/70">
              {/* Continuous high-contrast Playhead */}
              <div
                style={{ left: `calc(7rem + ${playheadPct}% - ${(playheadPct / 100) * 7}rem)` }}
                className="absolute -top-3 bottom-0 w-0.5 bg-pink-600 dark:bg-pink-400 z-30 pointer-events-none shadow-[0_0_8px_rgba(219,39,119,0.5)]"
              >
                <div className="size-3 bg-pink-600 dark:bg-pink-400 rotate-45 -translate-x-[5px] rounded-[2px] border border-white dark:border-zinc-950 shadow-xs" />
              </div>

              {TRACK_ORDER.map(({ id, icon: Icon }, idx) => (
                <div
                  key={id}
                  className={`flex items-center min-h-[54px] ${
                    idx % 2 === 0
                      ? 'bg-white dark:bg-zinc-950/60'
                      : 'bg-zinc-50/90 dark:bg-zinc-900/45'
                  }`}
                >
                  <div className="w-28 shrink-0 border-r border-border px-3 py-2 flex items-center gap-2 text-xs font-medium text-foreground/85 bg-zinc-100/70 dark:bg-zinc-900/70 self-stretch">
                    <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{t(`tracks.${id}`)}</span>
                  </div>
                  <div className="flex-1 relative h-13">
                    {clips
                      .filter((clip) => clip.track === id)
                      .sort((a, b) => a.startSec - b.startSec || (a.order ?? 0) - (b.order ?? 0))
                      .map((clip) => (
                        <TimelineBlock
                          key={clip.id}
                          clip={clip}
                          allClips={clips}
                          selected={clip.id === selectedClipId}
                          totalDurationSec={totalDurationSec}
                          trimLeftLabel={t('trimLeftAria')}
                          trimRightLabel={t('trimRightAria')}
                          onSelect={() => onSelectClip(clip.id)}
                          onUpdate={onUpdateClip}
                        />
                      ))}
                  </div>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
