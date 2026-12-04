'use client';

import { useState, useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { 
    Music2, Play, Pause, Lock, Check, Crown, 
    Loader2, AlertCircle, X, Sparkles,
    Clock, Trash2
} from 'lucide-react';
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from '@/components/ui/accordion';

export interface MusicTrackDto {
    id: string;
    name: string;
    title: string;
    category: string;
    url: string;
    audioUrl: string;
    fileName: string;
    isPremium: boolean;
    startTime?: number;
    endTime?: number;
    volume?: number;
}

export interface MusicCategoryDto {
    name: string;
    trackCount: number;
}

export interface MusicLibraryPickerProps {
    // Multi-track music support
    selectedMusics?: MusicTrackDto[];
    onSelectedMusicsChange?: (tracks: MusicTrackDto[]) => void;
    maxSelection?: number;

    // Backward compatibility for single track callers
    onSelectMusic?: (track: MusicTrackDto) => void;
    selectedMusicId?: string | null;
    embedded?: boolean;
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';

export function MusicLibraryPicker({
    selectedMusics: externalSelectedMusics,
    onSelectedMusicsChange,
    maxSelection = 3,
    onSelectMusic,
    selectedMusicId,
    embedded = false,
}: MusicLibraryPickerProps) {
    const tMusic = useTranslations('MusicPicker');
    const [categories, setCategories] = useState<MusicCategoryDto[]>([]);
    const [openCategories, setOpenCategories] = useState<string[]>([]);
    const [tracksByCategory, setTracksByCategory] = useState<Record<string, MusicTrackDto[]>>({});
    const [loadingCategoryMap, setLoadingCategoryMap] = useState<Record<string, boolean>>({});
    
    const [isLoadingCategories, setIsLoadingCategories] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [limitWarning, setLimitWarning] = useState<string | null>(null);

    // Internal state nếu component được dùng ở chế độ uncontrolled
    const [internalSelectedMusics, setInternalSelectedMusics] = useState<MusicTrackDto[]>([]);
    const isControlled = externalSelectedMusics !== undefined;
    const selectedMusics = isControlled ? (externalSelectedMusics || []) : internalSelectedMusics;

    // Audio preview state
    const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
    const audioRef = useRef<HTMLAudioElement | null>(null);

    // Premium alert/modal state
    const [premiumModalTrack, setPremiumModalTrack] = useState<MusicTrackDto | null>(null);

    // 1. Fetch categories khi component mount (mặc định đóng tất cả Accordion)
    useEffect(() => {
        const controller = new AbortController();
        setIsLoadingCategories(true);
        setError(null);

        fetch(`${API_BASE}/api/music/categories`, { signal: controller.signal })
            .then(async (res) => {
                if (!res.ok) throw new Error(tMusic('errorLoadCategories'));
                return res.json() as Promise<MusicCategoryDto[]>;
            })
            .then((data) => {
                setCategories(data);
            })
            .catch((err) => {
                if (err.name !== 'AbortError') {
                    console.error('Error fetching categories:', err);
                    setError(tMusic('errorConnect'));
                }
            })
            .finally(() => setIsLoadingCategories(false));

        return () => controller.abort();
    }, []);

    // 2. Fetch tracks cho từng thể loại khi người dùng mở Accordion tương ứng
    useEffect(() => {
        const missingCategories = openCategories.filter(
            (catName) => tracksByCategory[catName] === undefined && !loadingCategoryMap[catName]
        );
        if (missingCategories.length === 0) return;

        missingCategories.forEach((catName) => {
            setLoadingCategoryMap((prev) => ({ ...prev, [catName]: true }));

            fetch(`${API_BASE}/api/music/list?category=${encodeURIComponent(catName)}`)
                .then(async (res) => {
                    if (!res.ok) throw new Error(tMusic('errorLoadTracks'));
                    return res.json() as Promise<MusicTrackDto[]>;
                })
                .then((data) => {
                    setTracksByCategory((prev) => ({ ...prev, [catName]: data }));
                })
                .catch((err) => {
                    console.error(`Error fetching tracks for ${catName}:`, err);
                })
                .finally(() => {
                    setLoadingCategoryMap((prev) => ({ ...prev, [catName]: false }));
                });
        });
    }, [openCategories, tracksByCategory, loadingCategoryMap, tMusic]);

    // Dọn dẹp audio khi unmount
    useEffect(() => {
        return () => {
            if (audioRef.current) {
                audioRef.current.pause();
            }
        };
    }, []);

    // Helper tạo URL đầy đủ cho file âm thanh
    const getFullAudioUrl = (url: string) => {
        if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:')) {
            return url;
        }
        const cleanPath = url.startsWith('/') ? url : `/${url}`;
        return `${API_BASE}${cleanPath}`;
    };

    // Toggle phát / tạm dừng bài hát
    const handleTogglePlay = (track: MusicTrackDto) => {
        if (!audioRef.current) return;

        if (playingTrackId === track.id) {
            audioRef.current.pause();
            setPlayingTrackId(null);
        } else {
            const targetUrl = getFullAudioUrl(track.audioUrl || track.url);
            audioRef.current.src = targetUrl;
            audioRef.current.play().catch((e) => {
                console.error('Playback error:', e);
                setPlayingTrackId(null);
            });
            setPlayingTrackId(track.id);
        }
    };

    // Helper so sánh 2 bài hát theo id hoặc fileName
    const isTrackMatch = (t1?: MusicTrackDto | null, t2?: MusicTrackDto | null) => {
        if (!t1 || !t2) return false;
        if (t1.id && t2.id && t1.id === t2.id) return true;
        if (t1.fileName && t2.fileName && t1.fileName === t2.fileName) return true;
        return false;
    };

    // Cập nhật danh sách nhạc đã chọn
    const updateTracks = (newList: MusicTrackDto[]) => {
        if (!isControlled) {
            setInternalSelectedMusics(newList);
        }
        onSelectedMusicsChange?.(newList);
    };

    // Xử lý khi nhấn nút Chọn / Bỏ chọn bài hát
    const handleToggleSelectTrack = (track: MusicTrackDto) => {
        if (track.isPremium) {
            setPremiumModalTrack(track);
            return;
        }

        const isAlreadySelected = selectedMusics.some((t) => isTrackMatch(t, track));

        if (isAlreadySelected) {
            // Đã chọn -> Bỏ chọn (toggle)
            handleRemoveTrack(track);
        } else {
            // Kiểm tra giới hạn tối đa (maxSelection, mặc định 3 bài)
            if (selectedMusics.length >= maxSelection) {
                setLimitWarning(tMusic('maxReached', { max: maxSelection }));
                setTimeout(() => setLimitWarning(null), 4000);
                return;
            }

            // Gán mốc thời gian mặc định tuần tự cho bài mới
            const newIndex = selectedMusics.length;
            const defaultStart = newIndex * 30;
            const defaultEnd = (newIndex + 1) * 30;

            const trackWithTiming: MusicTrackDto = {
                ...track,
                startTime: track.startTime ?? defaultStart,
                endTime: track.endTime ?? defaultEnd,
            };

            const updated = [...selectedMusics, trackWithTiming];
            updateTracks(updated);
            if (!onSelectedMusicsChange) {
                onSelectMusic?.(trackWithTiming);
            }
        }
    };

    // Xóa một bài khỏi danh sách đã chọn
    const handleRemoveTrack = (trackOrId: MusicTrackDto | string) => {
        const updated = typeof trackOrId === 'string'
            ? selectedMusics.filter((t) => t.id !== trackOrId && t.fileName !== trackOrId)
            : selectedMusics.filter((t) => !isTrackMatch(t, trackOrId));
        updateTracks(updated);
    };

    // Xóa toàn bộ danh sách đã chọn
    const handleClearAll = () => {
        updateTracks([]);
    };

    // Cập nhật timing (thời điểm bắt đầu/kết thúc) cho một bài nhạc
    const handleUpdateTiming = (trackId: string, field: 'startTime' | 'endTime', value: number) => {
        const val = Math.max(0, isNaN(value) ? 0 : value);
        const updated = selectedMusics.map((t) => {
            if (t.id === trackId) {
                return { ...t, [field]: val };
            }
            return t;
        });
        updateTracks(updated);
    };

    // Tự động phân bổ lại mốc thời gian tuần tự (0-30s, 30-60s, 60-90s)
    const handleAutoDistributeTiming = () => {
        const step = 30;
        const updated = selectedMusics.map((t, idx) => ({
            ...t,
            startTime: idx * step,
            endTime: (idx + 1) * step,
        }));
        updateTracks(updated);
    };

    return (
        <div className={embedded ? '' : 'rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5'}>
            {/* Audio element ẩn để phát preview */}
            <audio
                ref={audioRef}
                onEnded={() => setPlayingTrackId(null)}
                onPause={() => {}}
            />

            {/* Header thư viện */}
            <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <div className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Music2 className="size-4" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h3 className="text-sm font-semibold text-foreground">{tMusic('title')}</h3>
                            <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary border border-primary/25">
                                {tMusic('subtitle', { max: maxSelection })}
                            </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                            {tMusic('description', { max: maxSelection })}
                        </p>
                    </div>
                </div>

                {openCategories.length > 0 && (() => {
                    const lastOpen = openCategories[openCategories.length - 1];
                    const catTracks = tracksByCategory[lastOpen];
                    if (!catTracks) return null;
                    return (
                        <span className="hidden font-mono text-[11px] text-muted-foreground sm:inline-block">
                            {tMusic('trackCount', { count: catTracks.length, category: lastOpen })}
                        </span>
                    );
                })()}
            </div>

            {/* Cảnh báo giới hạn số bài */}
            {limitWarning && (
                <div className="mb-4 flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-300 animate-in fade-in duration-200">
                    <div className="flex items-center gap-2">
                        <AlertCircle className="size-4 shrink-0" />
                        <span>{limitWarning}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setLimitWarning(null)}
                        className="p-1 hover:text-white"
                    >
                        <X className="size-3.5" />
                    </button>
                </div>
            )}

            {error && (
                <div className="mb-4 flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
                    <AlertCircle className="size-4 shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            {/* ── DANH SÁCH BÀI ĐÃ CHỌN (Multi-track Selected Cards) ── */}
            <div className="mb-4 rounded-xl border border-border/70 bg-card/40 p-3">
                <div className="mb-2 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-foreground">
                            {tMusic('selectedTitle', { current: selectedMusics.length, max: maxSelection })}
                        </span>
                        {selectedMusics.length > 1 && (
                            <button
                                type="button"
                                onClick={handleAutoDistributeTiming}
                                className="flex items-center gap-1 rounded-md border border-border bg-background/80 px-2 py-0.5 text-[10px] font-medium text-muted-foreground hover:text-foreground hover:border-primary/40 transition"
                                title={tMusic('autoDistribute')}
                            >
                                <Clock className="size-2.5 text-primary" />
                                <span>{tMusic('autoDistribute')}</span>
                            </button>
                        )}
                    </div>
                    {selectedMusics.length > 0 && (
                        <button
                            type="button"
                            onClick={handleClearAll}
                            className="text-[11px] text-muted-foreground hover:text-destructive transition flex items-center gap-1"
                        >
                            <Trash2 className="size-3" />
                            <span>{tMusic('clearAll')}</span>
                        </button>
                    )}
                </div>

                {selectedMusics.length === 0 ? (
                    <div className="flex items-center justify-center rounded-lg border border-dashed border-border/70 py-4 text-center text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                            <Music2 className="size-3.5 opacity-60" />
                            {tMusic('emptySelected', { max: maxSelection })}
                        </span>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {selectedMusics.map((track, idx) => {
                            const isPlaying = playingTrackId === track.id;
                            const badgeColors = [
                                'bg-primary/20 text-primary border-primary/40',
                                'bg-violet-500/20 text-violet-300 border-violet-500/40',
                                'bg-amber-500/20 text-amber-300 border-amber-500/40',
                            ];
                            const badgeClass = badgeColors[idx % badgeColors.length];

                            return (
                                <div
                                    key={track.id}
                                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/80 p-2.5 transition hover:border-primary/50 shadow-xs"
                                >
                                    {/* Bên trái: STT, Play, Tên bài */}
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <span className={`flex size-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold border ${badgeClass}`}>
                                            #{idx + 1}
                                        </span>

                                        <button
                                            type="button"
                                            onClick={() => handleTogglePlay(track)}
                                            title={isPlaying ? tMusic('previewPause') : tMusic('previewPlay')}
                                            className={`flex size-6 shrink-0 items-center justify-center rounded-md transition-all ${
                                                isPlaying
                                                    ? 'bg-primary text-primary-foreground shadow-[0_0_8px_var(--glow)] animate-pulse'
                                                    : 'bg-card text-foreground hover:bg-primary/20 hover:text-primary border border-border/50'
                                            }`}
                                        >
                                            {isPlaying ? <Pause className="size-3" /> : <Play className="ml-0.5 size-3" />}
                                        </button>

                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-xs font-semibold text-foreground">
                                                {track.title || track.name}
                                            </p>
                                            <p className="text-[10px] text-muted-foreground truncate">
                                                {track.category} · {track.fileName}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Bên phải: Điều chỉnh thời gian phát & Nút Xóa */}
                                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                                        {/* Timing Input */}
                                        <div className="flex items-center gap-1 rounded-md border border-border/60 bg-card/60 px-2 py-1 text-[11px] text-muted-foreground">
                                            <Clock className="size-3 text-muted-foreground/80 shrink-0" />
                                            <span className="text-[10px]">{tMusic('playRange')}</span>
                                            <input
                                                type="number"
                                                min={0}
                                                value={track.startTime ?? idx * 30}
                                                onChange={(e) => handleUpdateTiming(track.id, 'startTime', parseFloat(e.target.value))}
                                                className="w-10 rounded border border-border/70 bg-background px-1 py-0.5 text-center text-[10px] font-mono text-foreground focus:border-primary focus:outline-hidden"
                                                title={tMusic('startSecTitle')}
                                            />
                                            <span>-</span>
                                            <input
                                                type="number"
                                                min={0}
                                                value={track.endTime ?? (idx + 1) * 30}
                                                onChange={(e) => handleUpdateTiming(track.id, 'endTime', parseFloat(e.target.value))}
                                                className="w-10 rounded border border-border/70 bg-background px-1 py-0.5 text-center text-[10px] font-mono text-foreground focus:border-primary focus:outline-hidden"
                                                title={tMusic('endSecTitle')}
                                            />
                                            <span className="text-[10px]">{tMusic('seconds')}</span>
                                        </div>

                                        {/* Nút Xóa thẻ */}
                                        <button
                                            type="button"
                                            onClick={() => handleRemoveTrack(track.id)}
                                            className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border/60 text-muted-foreground hover:bg-destructive/15 hover:text-destructive hover:border-destructive/30 transition"
                                            title={tMusic('removeTrackTitle')}
                                        >
                                            <X className="size-3.5" />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Danh sách thể loại dạng Accordion dọc (click để xổ xuống danh sách bài hát) */}
            <div>
                {isLoadingCategories ? (
                    <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
                        <Loader2 className="size-3.5 animate-spin text-primary" />
                        <span>{tMusic('loadingCategories')}</span>
                    </div>
                ) : (
                    <Accordion
                        type="multiple"
                        value={openCategories}
                        onValueChange={setOpenCategories}
                        className="space-y-2"
                    >
                        {categories.map((cat) => {
                            const catTracks = tracksByCategory[cat.name] || [];
                            const isCatLoading = Boolean(loadingCategoryMap[cat.name]) && tracksByCategory[cat.name] === undefined;
                            const selectedCountInCat = selectedMusics.filter(
                                (m) => m.category?.toLowerCase() === cat.name.toLowerCase()
                            ).length;

                            return (
                                <AccordionItem
                                    key={cat.name}
                                    value={cat.name}
                                    className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-800/30 px-3.5 transition-colors data-[state=open]:border-primary/40 data-[state=open]:bg-white dark:data-[state=open]:bg-zinc-900"
                                >
                                    <AccordionTrigger className="py-3 hover:text-primary">
                                        <div className="flex items-center justify-between gap-2 pr-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <Music2 className="size-3.5 shrink-0 text-primary" />
                                                <span className="text-xs sm:text-sm font-semibold text-foreground truncate">
                                                    {cat.name}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                {selectedCountInCat > 0 && (
                                                    <span className="rounded-full bg-primary/15 border border-primary/30 px-2 py-0.5 text-[10px] font-semibold text-primary">
                                                        {selectedCountInCat}
                                                    </span>
                                                )}
                                                <span className="rounded-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                                                    {cat.trackCount}
                                                </span>
                                            </div>
                                        </div>
                                    </AccordionTrigger>

                                    <AccordionContent className="pt-1 pb-3.5">
                                        {isCatLoading ? (
                                            <div className="flex h-24 items-center justify-center gap-2 text-xs text-muted-foreground">
                                                <Loader2 className="size-4 animate-spin text-primary" />
                                                <span>{tMusic('loadingTracks')}</span>
                                            </div>
                                        ) : catTracks.length === 0 ? (
                                            <div className="flex h-20 flex-col items-center justify-center gap-1 text-center text-xs text-muted-foreground">
                                                <Music2 className="size-5 opacity-30" />
                                                <span>{tMusic('noTracksFound')}</span>
                                            </div>
                                        ) : (
                                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 max-h-[280px] overflow-y-auto custom-scrollbar pr-1">
                                                {catTracks.map((track) => {
                                                    const isPlaying = playingTrackId === track.id;
                                                    const selectedIndex = selectedMusics.findIndex((t) => isTrackMatch(t, track));
                                                    const isSelected = selectedIndex >= 0 || (selectedMusicId ? (track.id === selectedMusicId || track.fileName === selectedMusicId) : false);
                                                    const isMaxReached = selectedMusics.length >= maxSelection && !isSelected;

                                                    return (
                                                        <div
                                                            key={track.id}
                                                            className={`group flex items-center justify-between gap-3 rounded-xl border p-2.5 transition-all ${
                                                                isSelected
                                                                    ? 'border-primary/80 bg-primary/10 shadow-xs'
                                                                    : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/40 hover:border-zinc-300 dark:hover:border-zinc-700 hover:bg-white dark:hover:bg-zinc-800/80'
                                                            }`}
                                                        >
                                                            {/* Bên trái: Nút Play & Tên bài */}
                                                            <div className="flex min-w-0 items-center gap-2.5">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleTogglePlay(track)}
                                                                    title={isPlaying ? tMusic('previewPause') : tMusic('previewPlay')}
                                                                    className={`flex size-8 shrink-0 items-center justify-center rounded-lg transition-all ${
                                                                        isPlaying
                                                                            ? 'bg-primary text-primary-foreground shadow-[0_0_12px_var(--glow)] animate-pulse'
                                                                            : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-foreground hover:bg-primary/15 hover:text-primary'
                                                                    }`}
                                                                >
                                                                    {isPlaying ? (
                                                                        <Pause className="size-4" />
                                                                    ) : (
                                                                        <Play className="ml-0.5 size-4" />
                                                                    )}
                                                                </button>

                                                                <div className="min-w-0">
                                                                    <div className="flex items-center gap-1.5">
                                                                        <p className="truncate text-xs font-medium text-foreground">
                                                                            {track.title || track.name}
                                                                        </p>
                                                                        {track.isPremium && (
                                                                            <span className="flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                                                                <Crown className="size-2.5" />
                                                                                PRO
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    <p className="text-[10px] text-muted-foreground truncate">
                                                                        {track.category} · {track.fileName}
                                                                    </p>
                                                                </div>
                                                            </div>

                                                            {/* Bên phải: Nút Chọn hoặc Khóa */}
                                                            <div className="shrink-0">
                                                                {track.isPremium ? (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setPremiumModalTrack(track)}
                                                                        className="flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300 transition-colors hover:bg-amber-500/20"
                                                                        title={tMusic('locked')}
                                                                    >
                                                                        <Lock className="size-3" />
                                                                        <span>{tMusic('locked')}</span>
                                                                    </button>
                                                                ) : isSelected ? (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleToggleSelectTrack(track)}
                                                                        className="flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-[11px] font-semibold text-primary-foreground shadow-xs hover:brightness-95 transition"
                                                                        title={tMusic('selectedBtn')}
                                                                    >
                                                                        <Check className="size-3" />
                                                                        <span>{tMusic('selectedBtn')} {selectedIndex >= 0 ? `(#${selectedIndex + 1})` : ''}</span>
                                                                    </button>
                                                                ) : (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleToggleSelectTrack(track)}
                                                                        disabled={isMaxReached}
                                                                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-all ${
                                                                            isMaxReached
                                                                                ? 'border-zinc-200 dark:border-zinc-800 bg-muted/30 text-muted-foreground/60 cursor-not-allowed'
                                                                                : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-foreground hover:border-primary/60 hover:bg-primary/10 hover:text-primary'
                                                                        }`}
                                                                        title={isMaxReached ? tMusic('maxReached', { max: maxSelection }) : tMusic('selectBtn')}
                                                                    >
                                                                        {tMusic('selectBtn')}
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </AccordionContent>
                                </AccordionItem>
                            );
                        })}
                    </Accordion>
                )}
            </div>

            {/* Modal cảnh báo Premium */}
            {premiumModalTrack && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="relative w-full max-w-sm rounded-3xl border border-amber-500/30 bg-card p-6 shadow-2xl shadow-black/60">
                        {/* Nút đóng */}
                        <button
                            type="button"
                            onClick={() => setPremiumModalTrack(null)}
                            className="absolute right-4 top-4 rounded-xl p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                            <X className="size-4" />
                        </button>

                        <div className="flex flex-col items-center text-center">
                            <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300 shadow-[0_0_24px_rgba(245,158,11,0.25)] border border-amber-500/30">
                                <Crown className="size-7" />
                            </div>

                            <div className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-wider text-amber-300 border border-amber-500/20 mb-2">
                                <Sparkles className="size-3" />
                                {tMusic('premiumTrack')}
                            </div>

                            <h4 className="text-base font-semibold text-foreground">
                                {tMusic('unlockTitle', { title: premiumModalTrack.title })}
                            </h4>

                            <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                                {tMusic('unlockDesc')}
                            </p>

                            <div className="mt-6 flex w-full flex-col gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPremiumModalTrack(null);
                                    }}
                                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-4 py-2.5 text-xs font-semibold text-black shadow-[0_0_20px_rgba(245,158,11,0.3)] transition hover:brightness-110"
                                >
                                    <Crown className="size-3.5" />
                                    {tMusic('upgradePremiumNow')}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPremiumModalTrack(null)}
                                    className="w-full rounded-xl border border-border bg-background/50 px-4 py-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                                >
                                    {tMusic('later')}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
