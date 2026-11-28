'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, Loader2, Radio, Sparkles, Check, X, Volume2, Volume1, VolumeX } from 'lucide-react';
import { radioScriptOptions, type RadioScriptOptionKey } from '@/hooks/useRadioScript';
import { LyricsSourceTabs } from '@/components/shared/LyricsSourceTabs';
import { MusicLibraryPicker, type MusicTrackDto } from '@/components/shared/MusicLibraryPicker';
import { VideoSelector, type VideoItemDto } from '@/components/shared/VideoSelector';

interface RadioScriptFormProps {
    mode?: 'text' | 'radio';
    lyrics: string;
    onLyricsChange: (value: string) => void;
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
        <form id="lyrics" onSubmit={onSubmit} className="rounded-3xl border border-border bg-card p-4 sm:p-7 shadow-2xl shadow-black/10 min-w-0 scroll-mt-24">
            <span id="lyrics-input-section" className="scroll-mt-24" />
            {/* Quick preset for text mode */}
            {mode === 'text' && onApplyPreset && (
                <button
                    type="button"
                    onClick={onApplyPreset}
                    className="mb-5 flex w-full items-center gap-3 rounded-2xl border border-border bg-gradient-to-r from-primary/8 to-secondary-container/5 px-4 py-3 text-left transition hover:border-accent/30 hover:shadow-[0_0_16px_var(--glow)]"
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
            <div className="mb-5 flex items-center justify-between">
                <label className="text-sm font-medium">{tForm('lyricsLabel')}</label>
                {/* Bộ đếm ký tự nằm trong LyricsSourceTabs (bottom-right của textarea) */}
            </div>

            {/* Lyrics input — YouTube URL hoặc paste thẳng */}
            <LyricsSourceTabs lyrics={lyrics} onLyricsChange={onLyricsChange} maxLength={3000} />

            {/* Options: Mood, Length, Style, Language */}
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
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
                                <label className="mb-2 block font-mono text-[0.625rem] uppercase tracking-[0.16em] text-muted-foreground">
                                    {tForm(key)}
                                </label>
                                <select
                                    value={getFieldValue(key)}
                                    onChange={(e) => updateField(key, e.target.value)}
                                    className="w-full appearance-none rounded-xl border border-input bg-background px-3 py-3 pr-8 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
                                >
                                    {values.map((v) => (
                                        <option key={v} value={v}>
                                            {getOptionLabel(v)}
                                        </option>
                                    ))}
                                </select>
                                <ChevronDown className="pointer-events-none absolute right-3 bottom-3.5 size-4 text-muted-foreground" />
                            </div>
                        );
                    }
                )}
            </div>

            {/* Chỉ hiển thị Nhạc nền & Video trong chế độ Radio (Podcast hoàn chỉnh) */}
            {mode === 'radio' && (
                <div
                    id="wizard-media"
                    className={`transition-all duration-500 rounded-2xl ${
                        highlightMediaSection
                            ? 'p-2 ring-2 ring-primary/80 shadow-[0_0_35px_rgba(var(--primary),0.35)]'
                            : ''
                    }`}
                >
                    {/* Thư viện chọn nhạc nền (Hỗ trợ Multi-track tối đa 3 bài) */}
                    <div className="mt-6 space-y-3">
                        <MusicLibraryPicker
                            selectedMusics={selectedMusics}
                            onSelectedMusicsChange={handleMusicsChange}
                            maxSelection={3}
                        />

                        {/* Thanh trượt điều chỉnh âm lượng nhạc nền */}
                        <div className="rounded-2xl border border-border/70 bg-background/50 p-3.5 backdrop-blur-sm">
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

                    {/* Thư viện chọn Video nền */}
                    <div id="video" className="mt-6 scroll-mt-24">
                        <VideoSelector
                            selectedVideos={selectedVideos}
                            onSelectVideos={onSelectVideos}
                            selectedVideo={selectedVideo}
                            onSelectVideo={handleSelectVideo}
                            onRequireAuth={onRequireAuth}
                            isLoggedIn={isLoggedIn}
                            voiceDuration={voiceDuration}
                        />
                    </div>
                </div>
            )}

            <button
                type="submit"
                disabled={isLoading}
                className="mt-8 flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3.5 text-sm font-semibold text-primary-foreground shadow-[0_0_28px_var(--glow)] transition hover:-translate-y-0.5 hover:shadow-[0_0_38px_var(--glow)] disabled:opacity-70 disabled:hover:translate-y-0"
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
        </form>
    );
}