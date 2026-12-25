export type EditorMode = 'ai' | 'pro';

export type ToolTabId = 'media' | 'text' | 'audio' | 'effects' | 'ai';

export type TrackType = 'video' | 'voice' | 'music' | 'text';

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
  label: string;
  startSec: number;
  durationSec: number;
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

export const INITIAL_PRO_CLIPS: TimelineClip[] = [
  {
    id: 'clip-video-1',
    track: 'video',
    label: 'Intro Studio Scene.mp4',
    startSec: 0,
    durationSec: 11,
    accentClass: 'bg-sky-500/15 border-sky-500/50 text-sky-950 dark:bg-sky-500/20 dark:border-sky-400/50 dark:text-sky-100',
    properties: { x: 0, y: 0, scale: 100, color: '#ffffff', speed: 1.0 },
  },
  {
    id: 'clip-video-2',
    track: 'video',
    label: 'Podcast B-Roll.mp4',
    startSec: 11,
    durationSec: 12,
    accentClass: 'bg-sky-500/15 border-sky-500/50 text-sky-950 dark:bg-sky-500/20 dark:border-sky-400/50 dark:text-sky-100',
    properties: { x: 0, y: 0, scale: 105, color: '#f472b6', speed: 1.0 },
  },
  {
    id: 'clip-voice-1',
    track: 'voice',
    label: 'AI Voice-Over.mp3',
    startSec: 1,
    durationSec: 18,
    accentClass: 'bg-emerald-500/15 border-emerald-500/50 text-emerald-950 dark:bg-emerald-500/20 dark:border-emerald-400/50 dark:text-emerald-100',
    properties: { x: 0, y: 0, scale: 100, color: '#10b981', speed: 1.0 },
  },
  {
    id: 'clip-music-1',
    track: 'music',
    label: 'Lofi Chill Beat.wav',
    startSec: 0,
    durationSec: 25,
    accentClass: 'bg-teal-500/15 border-teal-500/50 text-teal-950 dark:bg-teal-500/20 dark:border-teal-400/50 dark:text-teal-100',
    properties: { x: 0, y: 0, scale: 80, color: '#14b8a6', speed: 1.0 },
  },
  {
    id: 'clip-text-1',
    track: 'text',
    label: 'Subtitle: "Welcome to Farnese Studio"',
    startSec: 1.5,
    durationSec: 9,
    content: 'Welcome to Farnese Studio',
    accentClass: 'bg-pink-500/15 border-pink-500/50 text-pink-950 dark:bg-pink-500/20 dark:border-pink-400/50 dark:text-pink-100',
    properties: { x: 50, y: 82, scale: 100, color: '#ffffff', speed: 1.0 },
  },
];
