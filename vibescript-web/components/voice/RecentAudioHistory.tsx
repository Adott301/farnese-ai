'use client';

import { useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { History, Play, Pause, Download, Music2, Clock, Volume2, Sparkles } from 'lucide-react';
import { useAudioHistory, formatRelativeTime, type AudioHistoryItem } from '@/hooks/useAudioHistory';
import { usePlayer } from '@/ui/PlayerContext';

export function RecentAudioHistory() {
    const locale = useLocale();
    const tRecent = useTranslations('RecentAudio');
    const { history, isLoading } = useAudioHistory();
    const { currentTrack, isPlaying, loadTrack, togglePlay } = usePlayer();
    const [localPlayingId, setLocalPlayingId] = useState<string | null>(null);

    const handlePlayItem = (item: AudioHistoryItem) => {
        // Nếu dùng global player context
        if (currentTrack?.audioUrl === item.audioUrl) {
            togglePlay();
        } else {
            loadTrack({
                title: item.fileName,
                audioUrl: item.audioUrl,
            });
            setLocalPlayingId(item.id);
        }
    };

    const handleDownload = (item: AudioHistoryItem) => {
        const a = document.createElement('a');
        a.href = item.audioUrl;
        const cleanName = item.fileName.replace(/[^a-zA-Z0-9\-_.\s]/g, '').trim().replace(/\s+/g, '-');
        a.download = cleanName.endsWith('.mp3') ? cleanName : `${cleanName}.mp3`;
        a.target = '_blank';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    };

    return (
        <section aria-label={tRecent('title')} className="rounded-2xl border border-border/80 bg-card/60 p-4 sm:p-5 shadow-xs backdrop-blur-xs transition-all">
            {/* Header */}
            <div className="mb-3.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <div className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary border border-primary/20">
                        <History className="size-4" />
                    </div>
                    <div>
                        <h3 className="text-sm font-semibold text-foreground leading-tight">
                            {tRecent('title')}
                        </h3>
                        <p className="text-[0.6875rem] text-muted-foreground">
                            {tRecent('subtitle')}
                        </p>
                    </div>
                </div>

                {history.length > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-secondary/80 px-2 py-0.5 font-mono text-[0.625rem] font-medium text-muted-foreground border border-border/60">
                        <Clock className="size-2.5" />
                        {tRecent('countBadge', { count: history.length })}
                    </span>
                )}
            </div>

            {/* Content */}
            {isLoading ? (
                <div className="space-y-2 py-2" aria-hidden>
                    {[1, 2, 3].map((i) => (
                        <div key={i} className="flex items-center gap-3 rounded-xl border border-border/40 p-2.5 animate-pulse bg-muted/30">
                            <div className="size-8 rounded-lg bg-muted shrink-0" />
                            <div className="flex-1 space-y-1.5">
                                <div className="h-3 w-3/4 rounded-sm bg-muted" />
                                <div className="h-2 w-1/3 rounded-sm bg-muted/70" />
                            </div>
                        </div>
                    ))}
                </div>
            ) : history.length === 0 ? (
                /* Empty state */
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 bg-background/50 px-4 py-6 text-center">
                    <div className="flex size-10 items-center justify-center rounded-full bg-muted/60 text-muted-foreground mb-2">
                        <Music2 className="size-5 opacity-60" />
                    </div>
                    <p className="text-xs font-medium text-foreground">
                        {tRecent('emptyTitle')}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5 max-w-[12.5rem]">
                        {tRecent('emptyDesc')}
                    </p>
                </div>
            ) : (
                /* List of 3 recent audio files */
                <div className="space-y-2">
                    {history.map((item) => {
                        const isThisPlaying = (currentTrack?.audioUrl === item.audioUrl && isPlaying) || localPlayingId === item.id && isPlaying;

                        return (
                            <div
                                key={item.id}
                                className={`group flex items-center justify-between gap-3 rounded-xl border p-2.5 transition-all duration-200 ${
                                    isThisPlaying
                                        ? 'border-primary/60 bg-primary/10 shadow-xs ring-1 ring-primary/30'
                                        : 'border-border/70 bg-card/70 hover:border-primary/40 hover:bg-muted/40'
                                }`}
                            >
                                {/* Left: Play button */}
                                <button
                                    type="button"
                                    onClick={() => handlePlayItem(item)}
                                    title={isThisPlaying ? tRecent('pauseTitle') : tRecent('playTitle')}
                                    className={`flex size-8 shrink-0 items-center justify-center rounded-lg transition-all duration-200 active:scale-95 ${
                                        isThisPlaying
                                            ? 'bg-primary text-primary-foreground shadow-[0_0_10px_var(--glow)] ring-2 ring-primary/40'
                                            : 'bg-secondary text-secondary-foreground hover:bg-primary hover:text-primary-foreground'
                                    }`}
                                >
                                    {isThisPlaying ? (
                                        <Pause className="size-3.5 fill-current" />
                                    ) : (
                                        <Play className="size-3.5 ml-0.5 fill-current" />
                                    )}
                                </button>

                                {/* Middle: Title, Duration & Relative Time */}
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                        <p
                                            title={item.fileName}
                                            className={`text-xs font-semibold truncate transition-colors ${
                                                isThisPlaying ? 'text-primary' : 'text-foreground group-hover:text-primary'
                                            }`}
                                        >
                                            {item.fileName}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 mt-0.5 text-[0.625rem] text-muted-foreground">
                                        <span className="flex items-center gap-0.5 truncate">
                                            <Clock className="size-2.5 shrink-0" />
                                            {formatRelativeTime(item.createdAt, locale)}
                                        </span>
                                        {item.duration && (
                                            <>
                                                <span>•</span>
                                                <span className="rounded bg-muted px-1.5 py-0.2 font-mono font-medium text-foreground/80">
                                                    {item.duration}
                                                </span>
                                            </>
                                        )}
                                    </div>
                                </div>

                                {/* Right: Download button */}
                                <button
                                    type="button"
                                    onClick={() => handleDownload(item)}
                                    title={tRecent('downloadTitle')}
                                    className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border/70 bg-background text-muted-foreground transition hover:border-primary hover:text-primary hover:bg-primary/10 active:scale-95"
                                >
                                    <Download className="size-3.5" />
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}
        </section>
    );
}

