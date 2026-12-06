'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, Loader2, Radio, Sparkles, Check, X, Volume2, Volume1, VolumeX } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { radioScriptOptions, type RadioScriptOptionKey, type ExtractedLyricsMeta, type FlaggedLyricsLine } from '@/hooks/useRadioScript';
import { LyricsSourceTabs } from '@/components/shared/LyricsSourceTabs';
import { MusicLibraryPicker, type MusicTrackDto } from '@/components/shared/MusicLibraryPicker';
import { VideoSelector, type VideoItemDto } from '@/components/shared/VideoSelector';

interface RadioScriptFormProps {
    mode?: 'text' | 'radio';
    lyrics: string;
    onLyricsChange: (value: string) => void;
    onExtractionMeta?: (meta: ExtractedLyricsMeta) => void;
    onManualEdit?: () => void;
    requiresUserReview?: boolean;
    focusLyricsTrigger?: number;
    flaggedLines?: FlaggedLyricsLine[];
    getFieldValue: (key: RadioScriptOptionKey) => string;
    updateField: (key: RadioScriptOptionKey, value: string) => void;
    isLoading: boolean;
    onSubmit: (event: React.FormEvent) => void;
    onApplyPreset?: () => void;
    selectedMusic?: MusicTrackDto | null;
    onSelectMusic?: (track: MusicTrackDto | null) => void;
    selectedMusics?: MusicTrackDto[];
    onSelectedMusicsChange?: (tracks: MusicTrackDto[]) => void;
    musicVolume?: number;
    onMusicVolumeChange?: (volume: number) => void;
    selectedVideos?: VideoItemDto[];
    onSelectVideos?: (videos: VideoItemDto[]) => void;
    selectedVideo?: VideoItemDto | null;
    onSelectVideo?: (video: VideoItemDto | null) => void;
    onRequireAuth?: () => void;
    isLoggedIn?: boolean;
    highlightMediaSection?: boolean;
    voiceDuration?: string | null;
}

export function RadioScriptForm({
    mode = 'radio',
    lyrics,
    onLyricsChange,
    onExtractionMeta,
    onManualEdit,
    requiresUserReview,
    focusLyricsTrigger,
    flaggedLines,
    getFieldValue,
    updateField,
    isLoading,
    onSubmit,
    onApplyPreset,
    selectedMusic: externalSelectedMusic,
    onSelectMusic,
    selectedMusics: externalSelectedMusics,
    onSelectedMusicsChange,
    musicVolume: externalMusicVolume,
    onMusicVolumeChange,
    selectedVideos,
    onSelectVideos,
    selectedVideo: externalSelectedVideo,
    onSelectVideo,
    onRequireAuth,
    isLoggedIn,
    highlightMediaSection,
    voiceDuration,
}: RadioScriptFormProps) {
    const tForm = useTranslations('RadioForm');
    const [internalSelectedMusics, setInternalSelectedMusics] = useState<MusicTrackDto[]>([]);
    const [internalMusicVolume, setInternalMusicVolume] = useState<number>(0.25);
    const [internalSelectedVideo, setInternalSelectedVideo] = useState<VideoItemDto | null>(null);

    // Chuẩn hóa selectedMusics
    const selectedMusics: MusicTrackDto[] = externalSelectedMusics !== undefined
        ? externalSelectedMusics
        : (externalSelectedMusic ? [externalSelectedMusic] : internalSelectedMusics);

    const musicVolume = externalMusicVolume !== undefined ? externalMusicVolume : internalMusicVolume;
    const selectedVideo = externalSelectedVideo !== undefined ? externalSelectedVideo : internalSelectedVideo;

    const handleSelectVideo = (video: VideoItemDto | null) => {
        setInternalSelectedVideo(video);
        onSelectVideo?.(video);
    };

    const handleMusicsChange = (tracks: MusicTrackDto[]) => {
        setInternalSelectedMusics(tracks);
        onSelectedMusicsChange?.(tracks);
        if (!onSelectedMusicsChange) {
            onSelectMusic?.(tracks[0] ?? null);
        }
    };

    const handleVolumeChange = (newVolume: number) => {
        setInternalMusicVolume(newVolume);
        onMusicVolumeChange?.(newVolume);
    };

    return (
        <form id="lyrics" onSubmit={onSubmit} className="space-y-8 min-w-0 scroll-mt-24">
            {/* ── Card 1: Lời bài hát & Cấu hình ── */}
            <Card className="p-6">
                <span id="lyrics-input-section" className="scroll-mt-24" />
                {/* Quick preset for text mode */}
                {mode === 'text' && onApplyPreset && (
                    <button
                        type="button"
                        onClick={onApplyPreset}
                        className="mb-5 flex w-full items-center gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-800/40 px-4 py-3 text-left transition hover:border-primary/40 hover:bg-primary/5"
                    >
                        <Sparkles className="size-4 text-accent shrink-0" />
                        <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground">{tForm('quickPreset')}</p>
                            <p className="text-[0.6875rem] text-muted-foreground truncate">{tForm('quickPresetDesc')}</p>
                        </div>
                        <span className="ml-auto shrink-0 text-[0.625rem] font-mono text-accent border border-accent/30 rounded-full px-2 py-0.5">{tForm('apply')}</span>
                    </button>
                )}

                {/* Header */}
                <div className="mb-4 flex items-center justify-between">
                    <label className="text-sm font-semibold text-foreground">{tForm('lyricsLabel')}</label>
                </div>

                {/* Lyrics input — YouTube URL hoặc paste thẳng */}
                <LyricsSourceTabs
                    lyrics={lyrics}
                    onLyricsChange={onLyricsChange}
                    onExtractionMeta={onExtractionMeta}
                    onManualEdit={onManualEdit}
                    requiresUserReview={requiresUserReview}
                    focusTrigger={focusLyricsTrigger}
                    flaggedLines={flaggedLines}
                    maxLength={3000}
                />

                {/* Options: Mood, Length, Style, Language — căn hàng ngang 4 cột */}
                <div className="mt-5 grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
                    {(Object.entries(radioScriptOptions) as [RadioScriptOptionKey, readonly string[]][]).map(
                        ([key, values]) => {
                            const getOptionLabel = (val: string): string => {
                                try {
                                    const optionKey = `options.${key}.${val}`;
                                    if (tForm.has(optionKey)) {
                                        return tForm(optionKey);
                                    }
                                } catch {
                                    // fallback to raw value
                                }
                                return val;
                            };

                            return (
                                <div key={key} className="relative min-w-0">
                                    <label className="mb-1.5 block font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
                                        {tForm(key)}
                                    </label>
                                    <select
                                        value={getFieldValue(key)}
                                        onChange={(e) => updateField(key, e.target.value)}
                                        className="w-full appearance-none rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/70 px-3 py-2.5 pr-8 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                                    >
                                        {values.map((v) => (
                                            <option key={v} value={v}>
                                                {getOptionLabel(v)}
                                            </option>
                                        ))}
                                    </select>
                                    <ChevronDown className="pointer-events-none absolute right-2.5 bottom-3 size-4 text-muted-foreground" />
                                </div>
                            );
                        }
                    )}
                </div>

                {/* Submit CTA inside Card 1 */}
                <button
                    type="submit"
                    disabled={isLoading}
                    className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:-translate-y-0.5 hover:brightness-105 disabled:opacity-70 disabled:hover:translate-y-0"
                >
                    {isLoading ? (
                        <Loader2 className="size-4 animate-spin text-accent" />
                    ) : mode === 'text' ? (
                        <Sparkles className="size-4 text-accent" />
                    ) : (
                        <Radio className="size-4" />
                    )}
                    {isLoading
                        ? (mode === 'text' ? tForm('generatingText') : tForm('generatingRadio'))
                        : (mode === 'text' ? tForm('generateText') : tForm('generateRadio'))}
                </button>
            </Card>

            {/* ── Card 2 & Card 3: Thư viện Nhạc nền & Video nền (chỉ trong chế độ Complete Podcast) ── */}
            {mode === 'radio' && (
                <>
                    <Card
                        id="wizard-media"
                        className={`p-6 transition-all duration-500 ${
                            highlightMediaSection
                                ? 'ring-2 ring-primary/80 shadow-[0_0_35px_rgba(var(--primary),0.35)]'
                                : ''
                        }`}
                    >
                        <div className="space-y-4">
                            <MusicLibraryPicker
                                selectedMusics={selectedMusics}
                                onSelectedMusicsChange={handleMusicsChange}
                                maxSelection={3}
                                embedded={true}
                            />

                            {/* Thanh trượt điều chỉnh âm lượng nhạc nền */}
                            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 p-3.5">
                                <div className="mb-2.5 flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        {musicVolume === 0 ? (
                                            <VolumeX className="size-4 text-muted-foreground" />
                                        ) : musicVolume < 0.3 ? (
                                            <Volume1 className="size-4 text-primary" />
                                        ) : (
                                            <Volume2 className="size-4 text-primary" />
                                        )}
                                        <span className="text-xs font-medium text-foreground">
                                            {tForm('bgMusicVolume')}
                                        </span>
                                    </div>
                                    <span className="rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-xs font-semibold text-primary">
                                        {Math.round(musicVolume * 100)}%
                                    </span>
                                </div>

                                <div className="flex items-center gap-3">
                                    <span className="text-[0.625rem] font-mono text-muted-foreground">0%</span>
                                    <input
                                        type="range"
                                        min="0"
                                        max="100"
                                        step="1"
                                        value={Math.round(musicVolume * 100)}
                                        onChange={(e) => handleVolumeChange(Number(e.target.value) / 100)}
                                        className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-secondary accent-primary transition hover:accent-accent focus:outline-none"
                                        title={tForm('bgMusicVolume')}
                                    />
                                    <span className="text-[0.625rem] font-mono text-muted-foreground">100%</span>
                                </div>

                                <div className="mt-2 flex items-center justify-between text-[0.6875rem] text-muted-foreground">
                                    <span className="text-[0.625rem]">{tForm('volumeTip')}</span>
                                    <button
                                        type="button"
                                        onClick={() => handleVolumeChange(0.25)}
                                        className="text-[0.625rem] text-primary/80 hover:text-primary underline underline-offset-2"
                                    >
                                        {tForm('resetVolume')}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </Card>

                    <Card id="video" className="p-6 scroll-mt-24">
                        <VideoSelector
                            selectedVideos={selectedVideos}
                            onSelectVideos={onSelectVideos}
                            selectedVideo={selectedVideo}
                            onSelectVideo={handleSelectVideo}
                            onRequireAuth={onRequireAuth}
                            isLoggedIn={isLoggedIn}
                            voiceDuration={voiceDuration}
                        />
                    </Card>
                </>
            )}
        </form>
    );
}