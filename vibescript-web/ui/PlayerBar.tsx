'use client';

import {
    Play, Pause, SkipBack, SkipForward,
    Shuffle, Repeat2, Volume2, VolumeX,
    Download, Music2,
} from 'lucide-react';
import { usePlayer } from './PlayerContext';

/* ── Helpers ──────────────────────────────────────── */
function fmtTime(seconds: number): string {
    if (!isFinite(seconds) || isNaN(seconds)) return '0:00';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
}

function trackBg(val: number, max: number): string {
    const pct = max > 0 ? (val / max) * 100 : 0;
    return `linear-gradient(to right, var(--primary) ${pct}%, var(--input) ${pct}%)`;
}

export default function PlayerBar() {
    const {
        currentTrack,
        isPlaying,
        currentTime,
        duration,
        volume,
        isMuted,
        togglePlay,
        seek,
        setVolume,
        toggleMute,
        restart,
    } = usePlayer();

    const hasTrack    = currentTrack !== null;
    const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0;

    function handleDownload() {
        if (!currentTrack) return;
        const a = document.createElement('a');
        a.href = currentTrack.audioUrl;
        a.download = `${currentTrack.title.replace(/\s+/g, '-')}.mp3`;
        a.click();
    }

    return (
        <footer
            aria-label="Player controls"
            className="h-[5.5rem] shrink-0 border-t border-border bg-card/95 backdrop-blur-2xl
                flex items-center px-3 sm:px-4 gap-2 sm:gap-4 relative z-20 select-none min-w-0"
        >
            {/* Ambient glow */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-primary/5 via-transparent to-secondary-container/5" />

            {/* ── LEFT — track info ──────────────────────────────── */}
            {/* Mobile: icon only (w-auto) | Desktop: icon + text (w-52 max-w-52) */}
            <div className="flex items-center gap-3 shrink-0 sm:w-52 sm:max-w-52 min-w-0">
                <div className="relative size-11 sm:size-12 rounded-xl bg-gradient-to-br from-primary/20 to-secondary-container/20 border border-border flex items-center justify-center shrink-0 overflow-hidden">
                    <Music2 className="size-4 sm:size-5 text-primary" />
                    {isPlaying && (
                        <span className="absolute inset-0 animate-pulse bg-primary/10 rounded-xl" />
                    )}
                </div>
                {/* Track text — hidden on mobile */}
                <div className="hidden sm:block min-w-0">
                    <p className="text-sm font-medium text-foreground truncate leading-tight">
                        {currentTrack ? currentTrack.title : 'Chưa có script nào active'}
                    </p>
                    <p className="text-[0.6875rem] text-muted-foreground truncate mt-0.5">
                        {currentTrack ? 'AI Voice-Over · FARNESE.AI' : 'Generate a script to begin'}
                    </p>
                </div>
            </div>

            {/* ── CENTER — controls + progress ─────────────────────── */}
            <div className="flex-1 flex flex-col items-center justify-center gap-1.5 sm:gap-2 min-w-0">

                {/* Control buttons */}
                <div className="flex items-center gap-3 sm:gap-4">
                    {/* Shuffle — hidden on mobile */}
                    <button
                        title="Shuffle"
                        disabled={!hasTrack}
                        className="hidden sm:block text-muted-foreground hover:text-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                        <Shuffle className="size-4" />
                    </button>

                    {/* Restart — hidden on mobile */}
                    <button
                        onClick={restart}
                        title="Restart"
                        disabled={!hasTrack}
                        className="hidden sm:block text-muted-foreground hover:text-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                        <SkipBack className="size-4.5" />
                    </button>

                    {/* Play / Pause — bigger on mobile for thumb tap */}
                    <button
                        id="player-play-pause"
                        onClick={togglePlay}
                        disabled={!hasTrack}
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                        className="size-11 sm:size-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center
                            shadow-[0_0_22px_var(--glow)] hover:shadow-[0_0_36px_var(--glow)]
                            hover:scale-105 active:scale-95 transition-all duration-150
                            disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100 disabled:shadow-none"
                    >
                        {isPlaying
                            ? <Pause className="size-5 sm:size-4" />
                            : <Play  className="size-5 sm:size-4 ml-0.5" />
                        }
                    </button>

                    {/* Skip — hidden on mobile */}
                    <button
                        title="Next"
                        disabled={!hasTrack}
                        className="hidden sm:block text-muted-foreground hover:text-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                        <SkipForward className="size-4.5" />
                    </button>

                    {/* Repeat — hidden on mobile */}
                    <button
                        title="Repeat"
                        disabled={!hasTrack}
                        className="hidden sm:block text-muted-foreground hover:text-foreground transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                        <Repeat2 className="size-4" />
                    </button>
                </div>

                {/* Progress bar — simplified on mobile (no timestamps) */}
                <div className="flex items-center gap-1.5 sm:gap-2 w-full max-w-[18.75rem] sm:max-w-[26.25rem]">
                    {/* Timestamps — hidden on mobile */}
                    <span className="hidden sm:inline font-mono text-[0.625rem] text-muted-foreground w-8 text-right shrink-0">
                        {fmtTime(currentTime)}
                    </span>

                    <div
                        role="slider"
                        aria-label="Seek"
                        aria-valuemin={0}
                        aria-valuemax={duration}
                        aria-valuenow={currentTime}
                        className={`group flex-1 relative h-1 sm:h-0.5 rounded-full ${hasTrack ? 'cursor-pointer' : 'cursor-default'}`}
                        style={{ background: 'rgba(255,255,255,0.1)' }}
                        onClick={e => {
                            if (!hasTrack || duration === 0) return;
                            const r = e.currentTarget.getBoundingClientRect();
                            const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
                            seek(ratio * duration);
                        }}
                    >
                        <div
                            className="absolute inset-y-0 left-0 rounded-full bg-primary transition-none"
                            style={{ width: `${progressPct}%` }}
                        />
                        <div
                            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 size-3 rounded-full bg-primary
                                opacity-0 group-hover:opacity-100 transition-opacity shadow-[0_0_6px_var(--glow)]"
                            style={{ left: `${progressPct}%` }}
                        />
                    </div>

                    <span className="hidden sm:inline font-mono text-[0.625rem] text-muted-foreground w-8 shrink-0">
                        {fmtTime(duration)}
                    </span>
                </div>
            </div>

            {/* ── RIGHT — volume + export ───────────────────────────── */}
            {/* Mobile: Download icon only | Desktop: mute + slider + Export label */}
            <div className="flex items-center gap-2 sm:gap-3 sm:w-52 justify-end shrink-0 whitespace-nowrap">

                {/* Mute button — hidden on mobile */}
                <button
                    onClick={toggleMute}
                    title={isMuted ? 'Unmute' : 'Mute'}
                    className="hidden sm:block text-muted-foreground hover:text-foreground transition-colors"
                >
                    {isMuted || volume === 0
                        ? <VolumeX className="size-4" />
                        : <Volume2 className="size-4" />
                    }
                </button>

                {/* Volume slider — hidden on mobile */}
                <input
                    type="range"
                    min={0} max={100}
                    value={isMuted ? 0 : volume}
                    onChange={e => setVolume(+e.target.value)}
                    className="hidden sm:block w-20 h-0.5 appearance-none rounded-full cursor-pointer
                        [&::-webkit-slider-thumb]:appearance-none
                        [&::-webkit-slider-thumb]:size-3
                        [&::-webkit-slider-thumb]:rounded-full
                        [&::-webkit-slider-thumb]:bg-primary
                        [&::-webkit-slider-thumb]:shadow-[0_0_6px_var(--glow)]"
                    style={{ background: trackBg(isMuted ? 0 : volume, 100) }}
                />

                {/* Export: icon only on mobile, icon+label on desktop */}
                <button
                    id="player-export-btn"
                    onClick={handleDownload}
                    disabled={!hasTrack}
                    title="Download MP3"
                    className="flex items-center gap-1.5 rounded-full border border-border bg-card
                        px-2 py-1.5 sm:px-3 sm:py-1
                        text-[0.6875rem] font-medium text-muted-foreground
                        hover:border-accent/40 hover:text-foreground hover:bg-muted transition
                        disabled:opacity-30 disabled:cursor-not-allowed"
                >
                    <Download className="size-3.5 sm:size-3" />
                    <span className="hidden sm:inline">Export</span>
                </button>
            </div>
        </footer>
    );
}
