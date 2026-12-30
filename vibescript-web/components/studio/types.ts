export type EditorMode = 'ai' | 'pro';

export type ToolTabId = 'media' | 'text' | 'audio' | 'effects' | 'ai';

export type TrackType = 'video' | 'voice' | 'music' | 'text';

/** Normalized coarse track category for timeline compatibility and serialization. */
export type TimelineTrackType = 'video' | 'audio' | 'text';

export interface TimelineTrack {
  id: TrackType;
  type: TimelineTrackType;
  role: TrackType;
}

/** Snap-to-grid interval for timeline drag-to-move (0.25s = quarter-second precision). */
export const TIMELINE_SNAP_SEC = 0.25;

/** Bounded undo/redo stack depth for timeline edits. */
export const TIMELINE_MAX_HISTORY = 30;

export interface ClipProperties {
  x: number;
  y: number;
  scale: number;
  color: string;
  speed: number;
}

export interface TimelineClip {
  id: string;
  track: TrackType;
  /** Normalized track identifier (defaults to `track` for backward compatibility). */
  trackId?: string;
  /** Normalized coarse clip category (`video` | `audio` | `text`). */
  type?: TimelineTrackType;
  label: string;
  startSec: number;
  durationSec: number;
  /** Optional explicit ordering index within the same track. */
  order?: number;
  accentClass: string;
  properties: ClipProperties;
  sourceUrl?: string;
  content?: string;
}

export interface StudioAssetItem {
  id: string;
  tab: ToolTabId;
  title: string;
  meta: string;
  track: TrackType;
  durationSec: number;
  accentClass: string;
  content?: string;
  properties?: Partial<ClipProperties>;
}

export function getClipCategory(track: TrackType): TimelineTrackType {
  if (track === 'video') return 'video';
  if (track === 'text') return 'text';
  return 'audio';
}

export function snapToGrid(valueSec: number, gridSec: number = TIMELINE_SNAP_SEC): number {
  if (gridSec <= 0) return valueSec;
  return Number((Math.round(valueSec / gridSec) * gridSec).toFixed(2));
}

export function clampClipStart(
  startSec: number,
  durationSec: number,
  totalDurationSec: number,
  gridSec: number = TIMELINE_SNAP_SEC
): number {
  const maxStart = Math.max(0, totalDurationSec - durationSec);
  const snapped = snapToGrid(startSec, gridSec);
  return Math.max(0, Math.min(maxStart, snapped));
}

/**
 * Reorders a clip one slot earlier/later within its own track, packing the two swapped
 * clips' start positions cleanly so they never overlap or go negative.
 */
export function reorderClipInTrack(
  clips: TimelineClip[],
  clipId: string,
  direction: 'left' | 'right',
  totalDurationSec: number
): TimelineClip[] {
  const target = clips.find((c) => c.id === clipId);
  if (!target) return clips;

  const sameTrack = clips
    .filter((c) => c.track === target.track)
    .sort((a, b) => a.startSec - b.startSec || (a.order ?? 0) - (b.order ?? 0));

  const idx = sameTrack.findIndex((c) => c.id === clipId);
  const swapIdx = direction === 'left' ? idx - 1 : idx + 1;
  if (idx < 0 || swapIdx < 0 || swapIdx >= sameTrack.length) return clips;

  const reordered = [...sameTrack];
  const [moved] = reordered.splice(idx, 1);
  reordered.splice(swapIdx, 0, moved);

  // Re-pack swapped track sequentially starting at the earliest clip's startSec
  let cursor = Math.max(0, sameTrack[0].startSec);
  const updatedById = new Map<string, TimelineClip>();
  reordered.forEach((clip, orderIdx) => {
    const startSec = clampClipStart(cursor, clip.durationSec, totalDurationSec, TIMELINE_SNAP_SEC);
    updatedById.set(clip.id, {
      ...clip,
      trackId: clip.trackId ?? clip.track,
      type: clip.type ?? getClipCategory(clip.track),
      startSec,
      order: orderIdx,
    });
    cursor = Number((startSec + clip.durationSec).toFixed(2));
  });

  return clips.map((clip) => updatedById.get(clip.id) ?? clip);
}

/**
 * Preserves backward-compatible payload serialization for POST /api/Video/render-timeline.
 */
export function serializeVideoClipsForRender(clips: TimelineClip[]): Array<{
  url: string;
  durationSec: number;
  startSec: number;
}> {
  return clips
    .filter((c) => c.track === 'video' && Boolean(c.sourceUrl))
    .sort((a, b) => a.startSec - b.startSec)
    .map((c) => ({
      url: c.sourceUrl as string,
      durationSec: c.durationSec,
      startSec: c.startSec,
    }));
}

export const INITIAL_PRO_CLIPS: TimelineClip[] = [
  {
    id: 'clip-video-1',
    track: 'video',
    trackId: 'video',
    type: 'video',
    order: 0,
    label: 'Intro Studio Scene.mp4',
    startSec: 0,
    durationSec: 11,
    accentClass: 'bg-sky-500/15 border-sky-500/50 text-sky-950 dark:bg-sky-500/20 dark:border-sky-400/50 dark:text-sky-100',
    properties: { x: 0, y: 0, scale: 100, color: '#ffffff', speed: 1.0 },
  },
  {
    id: 'clip-video-2',
    track: 'video',
    trackId: 'video',
    type: 'video',
    order: 1,
    label: 'Podcast B-Roll.mp4',
    startSec: 11,
    durationSec: 12,
    accentClass: 'bg-sky-500/15 border-sky-500/50 text-sky-950 dark:bg-sky-500/20 dark:border-sky-400/50 dark:text-sky-100',
    properties: { x: 0, y: 0, scale: 105, color: '#f472b6', speed: 1.0 },
  },
  {
    id: 'clip-voice-1',
    track: 'voice',
    trackId: 'voice',
    type: 'audio',
    order: 0,
    label: 'AI Voice-Over.mp3',
    startSec: 1,
    durationSec: 18,
    accentClass: 'bg-emerald-500/15 border-emerald-500/50 text-emerald-950 dark:bg-emerald-500/20 dark:border-emerald-400/50 dark:text-emerald-100',
    properties: { x: 0, y: 0, scale: 100, color: '#10b981', speed: 1.0 },
  },
  {
    id: 'clip-music-1',
    track: 'music',
    trackId: 'music',
    type: 'audio',
    order: 0,
    label: 'Lofi Chill Beat.wav',
    startSec: 0,
    durationSec: 25,
    accentClass: 'bg-teal-500/15 border-teal-500/50 text-teal-950 dark:bg-teal-500/20 dark:border-teal-400/50 dark:text-teal-100',
    properties: { x: 0, y: 0, scale: 80, color: '#14b8a6', speed: 1.0 },
  },
  {
    id: 'clip-text-1',
    track: 'text',
    trackId: 'text',
    type: 'text',
    order: 0,
    label: 'Subtitle: "Welcome to Farnese Studio"',
    startSec: 1.5,
    durationSec: 9,
    content: 'Welcome to Farnese Studio',
    accentClass: 'bg-pink-500/15 border-pink-500/50 text-pink-950 dark:bg-pink-500/20 dark:border-pink-400/50 dark:text-pink-100',
    properties: { x: 50, y: 82, scale: 100, color: '#ffffff', speed: 1.0 },
  },
];
