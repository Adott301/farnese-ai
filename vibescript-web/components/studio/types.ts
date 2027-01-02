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

/** Snap-to-grid interval for timeline drag-to-move and trim (0.25s = quarter-second precision). */
export const TIMELINE_SNAP_SEC = 0.25;

/** Minimum allowed duration for any timeline clip after trim or split. */
export const MIN_CLIP_DURATION = 0.25;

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
  /** Offset in seconds into the source media where playback begins (defaults to 0). */
  trimStartSec?: number;
  /** Optional end offset in seconds into the source media. */
  trimEndSec?: number;
  /** Optional explicit ordering index within the same track. */
  order?: number;
  /** Optional clip-level mute flag (for voice/music clips). */
  muted?: boolean;
  /** Optional clip-level lock flag preventing drag/trim/split/delete. */
  locked?: boolean;
  accentClass: string;
  properties: ClipProperties;
  sourceUrl?: string;
  content?: string;
}

export interface PersistedMediaItem {
  id: string;
  name: string;
  type: 'video' | 'audio';
  durationSec: number;
  url: string;
  fileName: string;
  mimeType: string;
  size: number;
}

export interface PersistedStudioProject {
  __farneseKind: 'studio-timeline';
  version: 1;
  projectName: string;
  previewText: string;
  clips: TimelineClip[];
  mediaLibrary?: PersistedMediaItem[];
}

function stripTransientBlobUrls(clips: TimelineClip[]): TimelineClip[] {
  return clips.map((clip) => {
    if (clip.sourceUrl?.startsWith('blob:')) {
      const { sourceUrl: _transientUrl, ...metadata } = clip;
      return metadata;
    }
    return clip;
  });
}

function sanitizeMediaLibrary(items?: PersistedMediaItem[]): PersistedMediaItem[] | undefined {
  if (!Array.isArray(items) || items.length === 0) return undefined;
  const durable = items.filter(
    (item) =>
      item &&
      typeof item.id === 'string' &&
      typeof item.url === 'string' &&
      /^https?:\/\//i.test(item.url)
  );
  return durable.length > 0 ? durable : undefined;
}

export function isStudioProjectEnvelope(value: unknown): value is PersistedStudioProject {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<PersistedStudioProject> & { format?: string };
  const hasKnownKind =
    candidate.__farneseKind === 'studio-timeline' || candidate.format === 'farnese-studio';
  return (
    hasKnownKind &&
    candidate.version === 1 &&
    typeof candidate.projectName === 'string' &&
    Array.isArray(candidate.clips)
  );
}

export function serializeStudioProjectContent(
  projectName: string,
  clips: TimelineClip[],
  mediaLibrary?: PersistedMediaItem[]
): string {
  const safeClips = stripTransientBlobUrls(clips);
  const safeMediaLibrary = sanitizeMediaLibrary(mediaLibrary);
  const textClipPreview = safeClips.find((clip) => clip.track === 'text' && clip.content)?.content?.trim();
  const previewText =
    textClipPreview ||
    (safeClips.length > 0 ? `${safeClips.length} clips · ${projectName}` : projectName);

  const snapshot: PersistedStudioProject = {
    __farneseKind: 'studio-timeline',
    version: 1,
    projectName,
    previewText,
    clips: safeClips,
    ...(safeMediaLibrary ? { mediaLibrary: safeMediaLibrary } : {}),
  };
  return JSON.stringify(snapshot);
}

export function parseStudioProjectContent(content: string): PersistedStudioProject | null {
  try {
    const value: unknown = JSON.parse(content);
    if (!isStudioProjectEnvelope(value)) return null;
    const legacyOrCurrent = value as Partial<PersistedStudioProject> & { scriptPreview?: string };
    const previewText =
      typeof legacyOrCurrent.previewText === 'string'
        ? legacyOrCurrent.previewText
        : typeof legacyOrCurrent.scriptPreview === 'string'
          ? legacyOrCurrent.scriptPreview
          : '';
    const safeMediaLibrary = sanitizeMediaLibrary(legacyOrCurrent.mediaLibrary);
    return {
      __farneseKind: 'studio-timeline',
      version: 1,
      projectName: value.projectName,
      previewText,
      clips: stripTransientBlobUrls(value.clips),
      ...(safeMediaLibrary ? { mediaLibrary: safeMediaLibrary } : {}),
    };
  } catch {
    return null;
  }
}

export function getProjectScriptPreview(content: string): string {
  const parsed = parseStudioProjectContent(content);
  if (!parsed) return content;
  return parsed.previewText || parsed.projectName || '';
}

export interface TrackControlState {
  muted: boolean;
  locked: boolean;
}

export type TrackControlsMap = Record<TrackType, TrackControlState>;

export const DEFAULT_TRACK_CONTROLS: TrackControlsMap = {
  video: { muted: false, locked: false },
  voice: { muted: false, locked: false },
  music: { muted: false, locked: false },
  text: { muted: false, locked: false },
};

export interface StudioAssetItem {
  id: string;
  tab: ToolTabId;
  title: string;
  meta: string;
  track: TrackType;
  durationSec: number;
  accentClass: string;
  sourceUrl?: string;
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
 * Computes snapped, non-overlapping trim bounds for a clip's left or right edge.
 * - Left edge keeps the right edge fixed and clamps to [prevEnd, end - MIN_CLIP_DURATION].
 * - Right edge keeps startSec fixed and clamps to [start + MIN_CLIP_DURATION, nextStart].
 */
export function computeTrimBounds(
  clips: TimelineClip[],
  clipId: string,
  edge: 'left' | 'right',
  initialStart: number,
  initialDuration: number,
  deltaSec: number,
  totalDurationSec: number,
  snapSec: number = TIMELINE_SNAP_SEC
): { startSec: number; durationSec: number } {
  const target = clips.find((c) => c.id === clipId);
  if (!target) {
    return { startSec: initialStart, durationSec: initialDuration };
  }

  const others = clips
    .filter((c) => c.track === target.track && c.id !== clipId)
    .sort((a, b) => a.startSec - b.startSec);

  const initialEnd = initialStart + initialDuration;

  if (edge === 'left') {
    const prevEnd = others
      .filter((c) => c.startSec + c.durationSec <= initialStart + 0.001)
      .reduce((max, c) => Math.max(max, c.startSec + c.durationSec), 0);
    const minStart = Math.max(0, prevEnd);
    const maxStart = Math.max(minStart, initialEnd - MIN_CLIP_DURATION);
    const nextStart = Math.max(
      minStart,
      Math.min(maxStart, snapToGrid(initialStart + deltaSec, snapSec))
    );
    return {
      startSec: Number(nextStart.toFixed(2)),
      durationSec: Number(Math.max(MIN_CLIP_DURATION, initialEnd - nextStart).toFixed(2)),
    };
  }

  const nextNeighborStart = others
    .filter((c) => c.startSec >= initialEnd - 0.001)
    .reduce((min, c) => Math.min(min, c.startSec), totalDurationSec);
  const maxEnd = Math.min(totalDurationSec, nextNeighborStart);
  const minEnd = Math.min(maxEnd, initialStart + MIN_CLIP_DURATION);
  const nextEnd = Math.max(
    minEnd,
    Math.min(maxEnd, snapToGrid(initialEnd + deltaSec, snapSec))
  );
  return {
    startSec: initialStart,
    durationSec: Number(Math.max(MIN_CLIP_DURATION, nextEnd - initialStart).toFixed(2)),
  };
}

/**
 * Duplicates a clip immediately after it on the same track without overlapping neighbors.
 * If the immediate gap is too small, places the duplicate at the end of that track.
 */
export function duplicateClipInTrack(
  clips: TimelineClip[],
  clipId: string,
  totalDurationSec: number
): { clips: TimelineClip[]; newClipId: string | null } {
  const source = clips.find((c) => c.id === clipId);
  if (!source) return { clips, newClipId: null };

  const sameTrack = clips
    .filter((c) => c.track === source.track)
    .sort((a, b) => a.startSec - b.startSec || (a.order ?? 0) - (b.order ?? 0));

  const sourceEnd = snapToGrid(source.startSec + source.durationSec, TIMELINE_SNAP_SEC);
  const nextNeighbor = sameTrack.find(
    (c) => c.id !== source.id && c.startSec >= source.startSec + source.durationSec - 0.001
  );

  const trackEnd = sameTrack.reduce(
    (max, c) => Math.max(max, c.startSec + c.durationSec),
    0
  );

  const fitsAfterSource =
    !nextNeighbor || nextNeighbor.startSec - sourceEnd >= source.durationSec - 0.001;
  const rawStart = fitsAfterSource ? sourceEnd : snapToGrid(trackEnd, TIMELINE_SNAP_SEC);
  const maxStart = Math.max(0, totalDurationSec);
  const nextStart = Math.min(rawStart, maxStart);

  const newClipId = `${source.id}-copy-${Date.now()}`;
  const clone: TimelineClip = {
    ...source,
    id: newClipId,
    trackId: source.trackId ?? source.track,
    type: source.type ?? getClipCategory(source.track),
    startSec: Number(nextStart.toFixed(2)),
    properties: { ...source.properties },
  };

  const nextAll = [...clips, clone];
  // Keep explicit order values sequential within the affected track
  const orderedIds = nextAll
    .filter((c) => c.track === source.track)
    .sort((a, b) => a.startSec - b.startSec)
    .map((c) => c.id);
  const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));

  return {
    clips: nextAll.map((c) =>
      orderMap.has(c.id) ? { ...c, order: orderMap.get(c.id) } : c
    ),
    newClipId,
  };
}

export interface RenderTimelineClipPayload {
  url: string;
  startSec: number;
  durationSec: number;
  trimStartSec?: number;
  trimEndSec?: number;
}

/**
 * Serializes video clips with timeline placement and source trim offsets for POST /api/Video/render-timeline.
 */
export function serializeVideoClipsForRender(clips: TimelineClip[]): RenderTimelineClipPayload[] {
  return clips
    .filter((c) => c.track === 'video' && Boolean(c.sourceUrl))
    .sort((a, b) => a.startSec - b.startSec)
    .map((c) => {
      const trimStartSec = c.trimStartSec !== undefined ? Number(Math.max(0, c.trimStartSec).toFixed(2)) : undefined;
      const trimEndSec =
        c.trimEndSec !== undefined
          ? Number(Math.max((trimStartSec ?? 0) + 0.01, c.trimEndSec).toFixed(2))
          : trimStartSec !== undefined
            ? Number((trimStartSec + c.durationSec).toFixed(2))
            : undefined;
      return {
        url: c.sourceUrl as string,
        startSec: Number(c.startSec.toFixed(2)),
        durationSec: Number(c.durationSec.toFixed(2)),
        ...(trimStartSec !== undefined ? { trimStartSec } : {}),
        ...(trimEndSec !== undefined ? { trimEndSec } : {}),
      };
    });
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
