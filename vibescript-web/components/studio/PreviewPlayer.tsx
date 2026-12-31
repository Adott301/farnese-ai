'use client';

import React, { useEffect, useRef } from 'react';
import { Play, Pause, SkipBack, SkipForward, Volume2, Maximize2, Film, Mic, Music, Type } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { TimelineClip, TrackType } from './types';

interface PreviewPlayerProps {
  isPlaying: boolean;
  onTogglePlay: () => void;
  currentTimeSec: number;
  totalDurationSec: number;
  onSeek: (timeSec: number) => void;
  clips: TimelineClip[];
  selectedClip: TimelineClip | null;
}

function formatTimecode(sec: number): string {
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const TRACK_ICON: Record<TrackType, React.ComponentType<{ className?: string }>> = {
  video: Film,
  voice: Mic,
  music: Music,
  text: Type,
};

export function PreviewPlayer({
  isPlaying,
  onTogglePlay,
  currentTimeSec,
  totalDurationSec,
  onSeek,
  clips,
  selectedClip,
}: PreviewPlayerProps) {
  const t = useTranslations('StudioEditor.preview');
  const tTracks = useTranslations('StudioEditor.timeline.tracks');
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const activeClips = clips.filter(
    (clip) => currentTimeSec >= clip.startSec && currentTimeSec <= clip.startSec + clip.durationSec
  );
  const activeVideo = activeClips.find((c) => c.track === 'video');
  const activeVoice = activeClips.find((c) => c.track === 'voice');
  const activeMusic = activeClips.find((c) => c.track === 'music');
  const activeText = activeClips.find((c) => c.track === 'text');
  const primaryDisplayClip = activeVideo || selectedClip || activeClips[0] || null;
  const mediaAudioSource = (activeVoice?.sourceUrl ? activeVoice : null) || (activeMusic?.sourceUrl ? activeMusic : null);
  const progressPct = Math.min(100, Math.max(0, (currentTimeSec / Math.max(totalDurationSec, 1)) * 100));

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      if (mediaAudioSource?.sourceUrl) {
        const targetOffset = Math.max(
          0,
          currentTimeSec - mediaAudioSource.startSec + (mediaAudioSource.trimStartSec ?? 0)
        );
        if (Math.abs(audio.currentTime - targetOffset) > 0.35) {
          try {
            audio.currentTime = targetOffset;
          } catch {
            // metadata may not be loaded yet
          }
        }
        if (isPlaying) void audio.play().catch(() => undefined);
        else audio.pause();
      } else {
        audio.pause();
      }
    }

    const video = videoRef.current;
    if (video) {
      if (activeVideo?.sourceUrl) {
        const targetOffset = Math.max(
          0,
          currentTimeSec - activeVideo.startSec + (activeVideo.trimStartSec ?? 0)
        );
        if (Math.abs(video.currentTime - targetOffset) > 0.35) {
          try {
            video.currentTime = targetOffset;
          } catch {
            // metadata may not be loaded yet
          }
        }
        if (isPlaying) void video.play().catch(() => undefined);
        else video.pause();
      } else {
        video.pause();
      }
    }
  }, [
    isPlaying,
    currentTimeSec,
    mediaAudioSource?.id,
    mediaAudioSource?.sourceUrl,
    mediaAudioSource?.startSec,
    mediaAudioSource?.trimStartSec,
    activeVideo?.id,
    activeVideo?.sourceUrl,
    activeVideo?.startSec,
    activeVideo?.trimStartSec,
  ]);

  // Clean up media playback on unmount
  useEffect(() => {
    const audio = audioRef.current;
    const video = videoRef.current;
    return () => {
      audio?.pause();
      video?.pause();
    };
  }, []);

  return (
    <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-3 sm:p-4 bg-zinc-100/80 dark:bg-zinc-950/60">
      {/* 16:9 Stage */}
      <div className="relative w-full max-w-3xl aspect-video max-h-full rounded-2xl bg-zinc-950 border border-black/10 dark:border-white/10 shadow-xl overflow-hidden flex items-center justify-center group">
        {/* Subtle studio gradient backdrop */}
        <div
          className="absolute inset-0 opacity-60 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 50% 45%, rgba(236, 72, 153, 0.18), rgba(9, 9, 11, 0.96) 72%)',
          }}
        />

        {activeVideo?.sourceUrl && (
          <video
            ref={videoRef}
            src={activeVideo.sourceUrl}
            className="absolute inset-0 size-full object-contain z-0"
          />
        )}

        {/* Active Clips Status Bar (top-left) */}
        <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1.5 max-w-[72%]">
          {activeClips.length > 0 ? (
            activeClips.map((clip) => {
              const Icon = TRACK_ICON[clip.track];
              return (
                <span
                  key={clip.id}
                  className="inline-flex items-center gap-1 rounded-md bg-black/65 border border-white/15 px-2 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur-sm max-w-[180px]"
                >
                  <Icon className="size-3 shrink-0 text-pink-400" />
                  <span className="truncate">{tTracks(clip.track)}: {clip.label}</span>
                </span>
              );
            })
          ) : (
            <span className="inline-flex items-center rounded-md bg-black/60 border border-white/10 px-2 py-0.5 text-[10px] text-white/60">
              {t('noActiveClip')}
            </span>
          )}
        </div>

        {/* Center Preview State */}
        <div className="relative z-10 flex flex-col items-center text-center px-6 gap-2.5">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? t('pause') : t('play')}
            className="flex size-13 items-center justify-center rounded-full bg-white/15 hover:bg-pink-600 text-white backdrop-blur-md border border-white/25 shadow-xl transition active:scale-95 cursor-pointer"
          >
            {isPlaying ? <Pause className="size-5" /> : <Play className="size-5 ml-0.5" />}
          </button>
          <div className="space-y-1">
            <p className="text-xs sm:text-sm font-semibold text-white/95">
              {primaryDisplayClip ? primaryDisplayClip.label : t('defaultTitle')}
            </p>
            <p className="text-[11px] text-white/65">
              {isPlaying ? t('playingStatus') : t('pausedStatus')} · {formatTimecode(currentTimeSec)}
            </p>
          </div>
        </div>

        {/* Active Text / Subtitle Overlay */}
        {activeText && (
          <div
            className="absolute bottom-8 left-1/2 z-20 max-w-[85%] rounded-lg bg-black/75 px-3 py-1.5 text-center backdrop-blur-sm border border-white/10"
            style={{
              color: activeText.properties.color || '#ffffff',
              transform: `translateX(-50%) scale(${Math.max(0.7, Math.min(1.4, activeText.properties.scale / 100))})`,
            }}
          >
            <p className="text-xs sm:text-sm font-medium leading-snug">
              {activeText.content || activeText.label}
            </p>
          </div>
        )}

        {mediaAudioSource?.sourceUrl && (
          <audio ref={audioRef} src={mediaAudioSource.sourceUrl} className="hidden" />
        )}

        {/* Aspect ratio badge */}
        <div className="absolute top-3 right-3 z-20 px-2 py-0.5 rounded-md bg-black/60 border border-white/15 text-[10px] font-mono text-white/80">
          16:9 • 1080p
        </div>

        {/* Stage bottom progress bar */}
        <div className="absolute inset-x-0 bottom-0 h-1 bg-white/15 z-20">
          <div
            className="h-full bg-pink-500 transition-[width] duration-75"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Transport Controls */}
      <div className="mt-2.5 w-full max-w-3xl flex items-center justify-between px-2 text-xs text-muted-foreground">
        <div className="font-mono tabular-nums text-[11px] text-foreground">
          {formatTimecode(currentTimeSec)}{' '}
          <span className="text-muted-foreground">/ {formatTimecode(totalDurationSec)}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSeek(Math.max(0, currentTimeSec - 5))}
            aria-label={t('skipBack')}
            title={t('skipBack')}
            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition cursor-pointer"
          >
            <SkipBack className="size-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? t('pause') : t('play')}
            className="flex size-8 items-center justify-center rounded-full bg-pink-600 hover:bg-pink-500 text-white shadow-sm transition cursor-pointer"
          >
            {isPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5 ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={() => onSeek(Math.min(totalDurationSec, currentTimeSec + 5))}
            aria-label={t('skipForward')}
            title={t('skipForward')}
            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition cursor-pointer"
          >
            <SkipForward className="size-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 text-muted-foreground">
          <Volume2 className="size-4" />
          <Maximize2 className="size-3.5" />
        </div>
      </div>
    </div>
  );
}
