'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Film,
  Mic,
  Music,
  Type,
  Scissors,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Copy,
  ClipboardPaste,
  Volume2,
  VolumeX,
  Lock,
  Unlock,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  clampClipStart,
  computeTrimBounds,
  DEFAULT_TRACK_CONTROLS,
  MIN_CLIP_DURATION,
  TIMELINE_SNAP_SEC,
  type TimelineClip,
  type TrackControlsMap,
  type TrackType,
} from './types';

function getModKeyLabel(): string {
  if (typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)) {
    return '⌘';
  }
  return 'Ctrl';
}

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
  onCopyClip?: (clipId: string) => void;
  onPasteClip?: (afterClipId?: string) => void;
  hasClipboard?: boolean;
  onToggleClipMute?: (clipId: string) => void;
  onToggleClipLock?: (clipId: string) => void;
  trackControls?: TrackControlsMap;
  onToggleTrackMute?: (track: TrackType) => void;
  onToggleTrackLock?: (track: TrackType) => void;
  snapEnabled?: boolean;
  onToggleSnap?: () => void;
  heightPct?: number;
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
  trackMuted,
  trackLocked,
  snapSec,
  totalDurationSec,
  trimLeftLabel,
  trimRightLabel,
  onSelect,
  onUpdate,
  onContextMenu,
}: {
  clip: TimelineClip;
  allClips: TimelineClip[];
  selected: boolean;
  trackMuted: boolean;
  trackLocked: boolean;
  snapSec: number;
  totalDurationSec: number;
  trimLeftLabel: string;
  trimRightLabel: string;
  onSelect: () => void;
  onUpdate: TimelineProps['onUpdateClip'];
  onContextMenu: (event: React.MouseEvent<HTMLDivElement>, clip: TimelineClip) => void;
}) {
  const isLocked = Boolean(clip.locked || trackLocked);
  const isMuted = Boolean(clip.muted || trackMuted);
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
    if (isLocked) {
      onSelect();
      return;
    }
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
      snapSec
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
      snapSec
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
    if (isLocked) return;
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
      totalDurationSec,
      snapSec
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
      totalDurationSec,
      snapSec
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
      onContextMenu={(event) => onContextMenu(event, clip)}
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
      className={`group absolute top-1.5 bottom-1.5 flex flex-col justify-start overflow-hidden rounded-lg border px-2.5 pt-1 text-left text-[11px] font-medium select-none transition-shadow ${
        isLocked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
      } ${clip.accentClass} ${
        selected ? 'ring-2 ring-pink-600 dark:ring-pink-400 shadow-md z-10' : 'hover:brightness-95 dark:hover:brightness-110'
      } ${isDragging || trimPreview ? 'opacity-85 z-20 shadow-lg' : isMuted ? 'opacity-45' : ''}`}
    >
      {!isLocked && (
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
      )}
      <span className="relative z-10 flex w-full items-center gap-1 leading-tight pointer-events-none">
        {isLocked && <Lock className="size-2.5 shrink-0 opacity-80" aria-hidden="true" />}
        {isAudioTrack && clip.muted && <VolumeX className="size-2.5 shrink-0 opacity-80" aria-hidden="true" />}
        <span className="truncate">{clip.label}</span>
      </span>
      {isAudioTrack && <AudioWaveformSvg seed={clip.id} />}
      {!isLocked && (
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
      )}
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
  onCopyClip,
  onPasteClip,
  hasClipboard = false,
  onToggleClipMute,
  onToggleClipLock,
  trackControls = DEFAULT_TRACK_CONTROLS,
  onToggleTrackMute,
  onToggleTrackLock,
  snapEnabled = true,
  onToggleSnap,
  heightPct,
  totalDurationSec = 30,
  currentTimeSec = 4,
  onCurrentTimeChange,
}: TimelineProps) {
  const t = useTranslations('StudioEditor.timeline');
  const [zoomScale, setZoomScale] = useState(1);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [clipMenu, setClipMenu] = useState<{ clip: TimelineClip; x: number; y: number } | null>(null);
  const clipMenuRef = useRef<HTMLDivElement>(null);
  const effectiveSnapSec = snapEnabled ? TIMELINE_SNAP_SEC : 0;
  const modKey = getModKeyLabel();

  const ticks = [0, 5, 10, 15, 20, 25, 30].filter((sec) => sec <= totalDurationSec);
  const rulerRef = useRef<HTMLDivElement>(null);

  const selectedClip = clips.find((c) => c.id === selectedClipId) || null;
  const isSelectedLocked = Boolean(
    selectedClip && (selectedClip.locked || trackControls[selectedClip.track]?.locked)
  );
  const sameTrackClips = selectedClip
    ? clips
        .filter((c) => c.track === selectedClip.track)
        .sort((a, b) => a.startSec - b.startSec || (a.order ?? 0) - (b.order ?? 0))
    : [];
  const selectedTrackIdx = selectedClip ? sameTrackClips.findIndex((c) => c.id === selectedClip.id) : -1;
  const canMoveLeft = Boolean(!isSelectedLocked && onReorderClip && selectedTrackIdx > 0);
  const canMoveRight = Boolean(
    !isSelectedLocked && onReorderClip && selectedTrackIdx >= 0 && selectedTrackIdx < sameTrackClips.length - 1
  );
  const canSplitClip = (clip: TimelineClip | null) =>
    Boolean(
      clip &&
        !clip.locked &&
        !trackControls[clip.track]?.locked &&
        currentTimeSec >= clip.startSec + MIN_CLIP_DURATION &&
        currentTimeSec <= clip.startSec + clip.durationSec - MIN_CLIP_DURATION
    );
  const canSplit = canSplitClip(selectedClip);

  useEffect(() => {
    if (!clipMenu) return;
    const handleOutside = (event: MouseEvent) => {
      if (clipMenuRef.current && !clipMenuRef.current.contains(event.target as Node)) {
        setClipMenu(null);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setClipMenu(null);
        return;
      }
      if (!clipMenuRef.current) return;
      const buttons = Array.from(
        clipMenuRef.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
      );
      if (buttons.length === 0) return;
      const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        buttons[(idx + 1) % buttons.length]?.focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        buttons[(idx - 1 + buttons.length) % buttons.length]?.focus();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    const raf = requestAnimationFrame(() => {
      clipMenuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    });
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [clipMenu]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName ?? '')) return;

      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedClipId && !isSelectedLocked) {
        event.preventDefault();
        onDeleteClip(selectedClipId);
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd' && selectedClipId && onDuplicateClip && !isSelectedLocked) {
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
  }, [selectedClipId, selectedClip, isSelectedLocked, canSplit, currentTimeSec, onDeleteClip, onDuplicateClip, onSplitClip]);

  const seekFromClientX = (clientX: number) => {
    if (!rulerRef.current) return;
    const rect = rulerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onCurrentTimeChange(ratio * totalDurationSec);
  };

  const playheadPct = Math.min(100, Math.max(0, (currentTimeSec / totalDurationSec) * 100));

  return (
    <div
      style={heightPct ? { height: `${heightPct}%` } : undefined}
      className={`${heightPct ? 'min-h-[180px]' : 'h-64 sm:h-72'} shrink-0 border-t border-border bg-zinc-50 dark:bg-zinc-950/90 flex flex-col select-none`}
    >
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
                    className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border/80 bg-background px-2.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted disabled:opacity-45 disabled:cursor-default cursor-pointer"
                  >
                    <Scissors className="size-3.5" />
                    <span>{t('split')}</span>
                  </button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="top">
                {canSplit ? t('shortcutSplit') : t('splitDisabledTooltip')}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          {onDuplicateClip && (
            <button
              type="button"
              disabled={!selectedClipId || isSelectedLocked}
              onClick={() => selectedClipId && onDuplicateClip(selectedClipId)}
              aria-label={t('duplicate')}
              title={t('shortcutDuplicate', { mod: modKey })}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/80 bg-background px-2 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted disabled:opacity-40 disabled:cursor-default cursor-pointer"
            >
              <Copy className="size-3.5" />
              <span className="hidden lg:inline">{t('duplicate')}</span>
            </button>
          )}

          <button
            type="button"
            disabled={!selectedClipId || isSelectedLocked}
            onClick={() => selectedClipId && onDeleteClip(selectedClipId)}
            aria-label={t('delete')}
            title={t('shortcutDelete')}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/80 bg-background px-2 text-xs font-medium text-red-600 dark:text-red-400 shadow-2xs transition-colors hover:bg-red-500/10 disabled:opacity-40 disabled:cursor-default cursor-pointer"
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
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border/80 bg-background text-foreground shadow-2xs transition-colors hover:bg-muted disabled:opacity-35 disabled:cursor-default cursor-pointer"
              >
                <ChevronLeft className="size-3.5" />
              </button>
              <button
                type="button"
                disabled={!canMoveRight}
                onClick={() => selectedClip && onReorderClip(selectedClip.id, 'right')}
                aria-label={t('moveLater')}
                title={t('moveLater')}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border/80 bg-background text-foreground shadow-2xs transition-colors hover:bg-muted disabled:opacity-35 disabled:cursor-default cursor-pointer"
              >
                <ChevronRight className="size-3.5" />
              </button>
            </div>
          )}

          {onToggleSnap ? (
            <button
              type="button"
              onClick={onToggleSnap}
              aria-pressed={snapEnabled}
              title={t('snapToggleTooltip')}
              data-testid="timeline-snap-toggle"
              className={`hidden md:inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-[10px] font-mono font-medium transition-colors cursor-pointer ${
                snapEnabled
                  ? 'border-amber-700/35 bg-amber-50/60 text-zinc-900 dark:border-[#E6C27A]/35 dark:bg-[#E6C27A]/10 dark:text-zinc-100'
                  : 'border-border/70 bg-background text-muted-foreground hover:text-foreground'
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  snapEnabled ? 'bg-pink-600 dark:bg-[#E6C27A]' : 'bg-zinc-400 dark:bg-zinc-600'
                }`}
                aria-hidden="true"
              />
              <span>{snapEnabled ? `${t('snapOn')} ${TIMELINE_SNAP_SEC}s` : t('snapOff')}</span>
            </button>
          ) : (
            <span className="hidden md:inline text-[10px] font-mono text-muted-foreground pl-1">
              {t('snapHint', { step: `${TIMELINE_SNAP_SEC}s` })}
            </span>
          )}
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
            <div className="w-36 shrink-0 border-r border-border px-3 py-1.5 text-[11px] font-semibold text-foreground/80">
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
                style={{ left: `calc(9rem + ${playheadPct}% - ${(playheadPct / 100) * 9}rem)` }}
                className="absolute -top-3 bottom-0 w-0.5 bg-pink-600 dark:bg-pink-400 z-30 pointer-events-none shadow-[0_0_8px_rgba(219,39,119,0.5)]"
              >
                <div className="size-3 bg-pink-600 dark:bg-pink-400 rotate-45 -translate-x-[5px] rounded-[2px] border border-white dark:border-zinc-950 shadow-xs" />
              </div>

              {TRACK_ORDER.map(({ id, icon: Icon }, idx) => {
                const tc = trackControls[id] ?? { muted: false, locked: false };
                return (
                <div
                  key={id}
                  className={`flex items-center min-h-[54px] ${
                    idx % 2 === 0
                      ? 'bg-white dark:bg-zinc-950/60'
                      : 'bg-zinc-50/90 dark:bg-zinc-900/45'
                  }`}
                >
                  <div className="w-36 shrink-0 border-r border-border px-2.5 py-2 flex items-center justify-between gap-1 text-xs font-medium text-foreground/85 bg-zinc-100/70 dark:bg-zinc-900/70 self-stretch">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate">{t(`tracks.${id}`)}</span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {onToggleTrackMute && (
                        <button
                          type="button"
                          onClick={() => onToggleTrackMute(id)}
                          aria-label={tc.muted ? t('unmuteTrack') : t('muteTrack')}
                          aria-pressed={tc.muted}
                          title={tc.muted ? t('unmuteTrack') : t('muteTrack')}
                          className={`inline-flex size-5 items-center justify-center rounded transition-colors cursor-pointer ${
                            tc.muted
                              ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                          }`}
                        >
                          {tc.muted ? <VolumeX className="size-3" /> : <Volume2 className="size-3" />}
                        </button>
                      )}
                      {onToggleTrackLock && (
                        <button
                          type="button"
                          onClick={() => onToggleTrackLock(id)}
                          aria-label={tc.locked ? t('unlockTrack') : t('lockTrack')}
                          aria-pressed={tc.locked}
                          title={tc.locked ? t('unlockTrack') : t('lockTrack')}
                          className={`inline-flex size-5 items-center justify-center rounded transition-colors cursor-pointer ${
                            tc.locked
                              ? 'bg-pink-500/15 text-pink-700 dark:text-pink-300'
                              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                          }`}
                        >
                          {tc.locked ? <Lock className="size-3" /> : <Unlock className="size-3" />}
                        </button>
                      )}
                    </div>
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
                          trackMuted={tc.muted}
                          trackLocked={tc.locked}
                          snapSec={effectiveSnapSec}
                          totalDurationSec={totalDurationSec}
                          trimLeftLabel={t('trimLeftAria')}
                          trimRightLabel={t('trimRightAria')}
                          onSelect={() => onSelectClip(clip.id)}
                          onUpdate={onUpdateClip}
                          onContextMenu={(event, targetClip) => {
                            event.preventDefault();
                            onSelectClip(targetClip.id);
                            const x = Math.max(8, Math.min(window.innerWidth - 220, event.clientX));
                            const y = Math.max(8, Math.min(window.innerHeight - 280, event.clientY));
                            setClipMenu({ clip: targetClip, x, y });
                          }}
                        />
                      ))}
                  </div>
                </div>
                );
              })}
          </div>
        </div>
      </div>

      {/* Right-click context menu for timeline clips */}
      {clipMenu && (() => {
        const target = clips.find((c) => c.id === clipMenu.clip.id) ?? clipMenu.clip;
        const targetTrackLocked = Boolean(trackControls[target.track]?.locked);
        const targetLocked = Boolean(target.locked || targetTrackLocked);
        const isAudio = target.track === 'voice' || target.track === 'music';
        return (
          <div
            ref={clipMenuRef}
            role="menu"
            aria-label={t('contextMenuAria')}
            style={{ left: clipMenu.x, top: clipMenu.y }}
            className="fixed z-[120] min-w-48 rounded-xl border border-amber-700/35 bg-white/95 p-1 shadow-xl backdrop-blur-md dark:border-[#E6C27A]/35 dark:bg-zinc-950/95 dark:shadow-[0_8px_28px_-8px_rgba(0,0,0,0.7)]"
          >
            <button
              type="button"
              role="menuitem"
              disabled={!canSplitClip(target)}
              onClick={() => {
                onSplitClip(target.id, currentTimeSec);
                setClipMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-zinc-900 hover:bg-pink-50 hover:text-pink-700 focus-visible:bg-pink-50 focus-visible:text-pink-700 focus-visible:outline-none disabled:opacity-40 disabled:cursor-default dark:text-zinc-100 dark:hover:bg-white/10 dark:focus-visible:bg-white/10 cursor-pointer"
            >
              <Scissors className="size-3.5 shrink-0" />
              <span>{t('split')}</span>
            </button>

            {onDuplicateClip && (
              <button
                type="button"
                role="menuitem"
                disabled={targetLocked}
                onClick={() => {
                  onDuplicateClip(target.id);
                  setClipMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-zinc-900 hover:bg-pink-50 hover:text-pink-700 focus-visible:bg-pink-50 focus-visible:text-pink-700 focus-visible:outline-none disabled:opacity-40 disabled:cursor-default dark:text-zinc-100 dark:hover:bg-white/10 dark:focus-visible:bg-white/10 cursor-pointer"
              >
                <Copy className="size-3.5 shrink-0" />
                <span>{t('duplicate')}</span>
              </button>
            )}

            {onCopyClip && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onCopyClip(target.id);
                  setClipMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-zinc-900 hover:bg-pink-50 hover:text-pink-700 focus-visible:bg-pink-50 focus-visible:text-pink-700 focus-visible:outline-none dark:text-zinc-100 dark:hover:bg-white/10 dark:focus-visible:bg-white/10 cursor-pointer"
              >
                <Copy className="size-3.5 shrink-0" />
                <span>{t('copy')}</span>
              </button>
            )}

            {onPasteClip && (
              <button
                type="button"
                role="menuitem"
                disabled={!hasClipboard}
                onClick={() => {
                  onPasteClip(target.id);
                  setClipMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-zinc-900 hover:bg-pink-50 hover:text-pink-700 focus-visible:bg-pink-50 focus-visible:text-pink-700 focus-visible:outline-none disabled:opacity-40 disabled:cursor-default dark:text-zinc-100 dark:hover:bg-white/10 dark:focus-visible:bg-white/10 cursor-pointer"
              >
                <ClipboardPaste className="size-3.5 shrink-0" />
                <span>{t('paste')}</span>
              </button>
            )}

            {isAudio && onToggleClipMute && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onToggleClipMute(target.id);
                  setClipMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-zinc-900 hover:bg-pink-50 hover:text-pink-700 focus-visible:bg-pink-50 focus-visible:text-pink-700 focus-visible:outline-none dark:text-zinc-100 dark:hover:bg-white/10 dark:focus-visible:bg-white/10 cursor-pointer"
              >
                {target.muted ? <Volume2 className="size-3.5 shrink-0" /> : <VolumeX className="size-3.5 shrink-0" />}
                <span>{target.muted ? t('unmuteClip') : t('muteClip')}</span>
              </button>
            )}

            {onToggleClipLock && (
              <button
                type="button"
                role="menuitem"
                disabled={targetTrackLocked}
                onClick={() => {
                  onToggleClipLock(target.id);
                  setClipMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-zinc-900 hover:bg-pink-50 hover:text-pink-700 focus-visible:bg-pink-50 focus-visible:text-pink-700 focus-visible:outline-none disabled:opacity-40 disabled:cursor-default dark:text-zinc-100 dark:hover:bg-white/10 dark:focus-visible:bg-white/10 cursor-pointer"
              >
                {target.locked ? <Unlock className="size-3.5 shrink-0" /> : <Lock className="size-3.5 shrink-0" />}
                <span>{target.locked ? t('unlockClip') : t('lockClip')}</span>
              </button>
            )}

            <div className="my-1 h-px bg-zinc-200 dark:bg-zinc-800" />

            <button
              type="button"
              role="menuitem"
              disabled={targetLocked}
              onClick={() => {
                onDeleteClip(target.id);
                setClipMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-red-600 hover:bg-red-500/10 focus-visible:bg-red-500/10 focus-visible:outline-none disabled:opacity-40 disabled:cursor-default dark:text-red-400 cursor-pointer"
            >
              <Trash2 className="size-3.5 shrink-0" />
              <span>{t('delete')}</span>
            </button>
          </div>
        );
      })()}
    </div>
  );
}
