'use client';

import { useState, useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useSession } from 'next-auth/react';
import { 
    Video, Search, Loader2, Lock, Check, X, 
    Sparkles, Film, Clock, RefreshCw, ChevronDown, ChevronUp,
    Crown, ShieldCheck, LogIn, ChevronLeft, ChevronRight, 
    GripVertical, Trash2, Layers, Plus
} from 'lucide-react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';

// Thời gian hết hạn cache 24 giờ (ms) tuân thủ quy định Pixabay
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export interface VideoItemDto {
    id: number;
    url: string;
    thumbnail: string;
    duration: number;
    width: number;
    height: number;
    isPremium: boolean;
    tags?: string;
}

interface VideoSelectorProps {
    selectedVideos?: VideoItemDto[];
    onSelectVideos?: (videos: VideoItemDto[]) => void;
    selectedVideo?: VideoItemDto | null;
    onSelectVideo?: (video: VideoItemDto | null) => void;
    onRequireAuth?: () => void;
    isLoggedIn?: boolean;
    isPremiumUser?: boolean;
    voiceDuration?: string | null;
}

const QUICK_TAGS = ['Nature', 'Lo-Fi', 'Rain', 'Podcast', 'City', 'Coffee', 'Sunset'];

/**
 * Đọc cache từ LocalStorage (kiểm tra hạn 24 giờ)
 */
function getFromLocalStorage(query: string, isPremium: boolean): VideoItemDto[] | null {
    if (typeof window === 'undefined') return null;
    try {
        const key = `video_cache_${query.trim().toLowerCase()}_${isPremium ? 'premium' : 'free'}`;
        const raw = localStorage.getItem(key);
        if (!raw) return null;

        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.timestamp || !Array.isArray(parsed.data)) {
            return null;
        }

        // Kiểm tra thời gian hết hạn 24 giờ
        if (Date.now() - parsed.timestamp > CACHE_TTL_MS) {
            localStorage.removeItem(key);
            return null;
        }

        return parsed.data as VideoItemDto[];
    } catch {
        return null;
    }
}

/**
 * Lưu kết quả vào LocalStorage kèm timestamp (24 giờ)
 */
function saveToLocalStorage(query: string, isPremium: boolean, data: VideoItemDto[]): void {
    if (typeof window === 'undefined') return;
    try {
        const key = `video_cache_${query.trim().toLowerCase()}_${isPremium ? 'premium' : 'free'}`;
        localStorage.setItem(key, JSON.stringify({
            timestamp: Date.now(),
            data
        }));
    } catch {
        // Bỏ qua nếu bộ nhớ LocalStorage bị đầy
    }
}

export function VideoSelector({
    selectedVideos,
    onSelectVideos,
    selectedVideo,
    onSelectVideo,
    onRequireAuth,
    isLoggedIn: externalIsLoggedIn,
    isPremiumUser: externalIsPremiumUser,
    voiceDuration,
}: VideoSelectorProps) {
    const tVideo = useTranslations('VideoSelector');
    const { data: session } = useSession();
    const token = session?.accessToken || (session as unknown as { token?: string })?.token;
    const effectiveSelectedVideos: VideoItemDto[] = selectedVideos !== undefined
        ? selectedVideos
        : (selectedVideo ? [selectedVideo] : []);

    const updateSelectedVideos = (newVideos: VideoItemDto[]) => {
        if (onSelectVideos) {
            onSelectVideos(newVideos);
        }
        if (onSelectVideo) {
            onSelectVideo(newVideos.length > 0 ? newVideos[0] : null);
        }
    };

    const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

    const handleDragStart = (e: React.DragEvent, index: number) => {
        setDraggedIndex(index);
        e.dataTransfer.effectAllowed = 'move';
    };

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
    };

    const handleDrop = (e: React.DragEvent, targetIndex: number) => {
        e.preventDefault();
        if (draggedIndex === null || draggedIndex === targetIndex) return;

        const updated = [...effectiveSelectedVideos];
        const [movedItem] = updated.splice(draggedIndex, 1);
        updated.splice(targetIndex, 0, movedItem);
        updateSelectedVideos(updated);
        setDraggedIndex(null);
    };

    const handleMoveLeft = (index: number) => {
        if (index <= 0) return;
        const updated = [...effectiveSelectedVideos];
        const temp = updated[index - 1];
        updated[index - 1] = updated[index];
        updated[index] = temp;
        updateSelectedVideos(updated);
    };

    const handleMoveRight = (index: number) => {
        if (index >= effectiveSelectedVideos.length - 1) return;
        const updated = [...effectiveSelectedVideos];
        const temp = updated[index + 1];
        updated[index + 1] = updated[index];
        updated[index] = temp;
        updateSelectedVideos(updated);
    };

    const handleRemoveClip = (index: number) => {
        const updated = effectiveSelectedVideos.filter((_, i) => i !== index);
        updateSelectedVideos(updated);
    };

    const totalTimelineDuration = effectiveSelectedVideos.reduce((sum, v) => sum + (v.duration || 0), 0);

    const [isOpen, setIsOpen] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [activeTag, setActiveTag] = useState<string>('');
    const [filterMode, setFilterMode] = useState<'all' | 'free' | 'premium'>('all');
    const [videos, setVideos] = useState<VideoItemDto[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [hasSearched, setHasSearched] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Quản lý trạng thái xác thực nội bộ & Modal Đăng ký
    const [internalIsLoggedIn, setInternalIsLoggedIn] = useState(false);
    const [internalIsPremiumUser, setInternalIsPremiumUser] = useState(false);
    const [showAuthModal, setShowAuthModal] = useState(false);

    // State lưu cache trên Frontend: Record<query_mode, VideoItemDto[]>
    const [videoCache, setVideoCache] = useState<Record<string, VideoItemDto[]>>({});

    // Thông báo nhẹ nhàng dạng text sau khi thử lại 3 lần thất bại
    const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
    const noticeTimerRef = useRef<NodeJS.Timeout | null>(null);

    // Refs bảo vệ: Không tự động gọi API, huỷ request đang chờ, cooldown
    const isLoadingRef = useRef(false);
    const lastFetchTimeRef = useRef<number>(0);
    const abortControllerRef = useRef<AbortController | null>(null);

    // Đồng bộ trạng thái đăng nhập từ localStorage
    useEffect(() => {
        if (typeof window !== 'undefined') {
            const rawUser = localStorage.getItem('vibescript_user');
            if (rawUser) {
                try {
                    const parsed = JSON.parse(rawUser);
                    setInternalIsLoggedIn(true);
                    if (parsed?.plan === 'premium') {
                        setInternalIsPremiumUser(true);
                    }
                } catch {
                    setInternalIsLoggedIn(true);
                }
            }
        }
    }, [externalIsLoggedIn, externalIsPremiumUser]);

    const isUserLoggedIn = externalIsLoggedIn !== undefined ? externalIsLoggedIn : internalIsLoggedIn;
    const isUserPremium = externalIsPremiumUser !== undefined ? externalIsPremiumUser : internalIsPremiumUser;

    const showNotice = (message: string) => {
        setNoticeMessage(message);
        if (noticeTimerRef.current) {
            clearTimeout(noticeTimerRef.current);
        }
        noticeTimerRef.current = setTimeout(() => {
            setNoticeMessage(null);
        }, 5000);
    };

    const handleRequireAuthClick = () => {
        if (onRequireAuth) {
            onRequireAuth();
        } else {
            setShowAuthModal(true);
        }
    };

    // Đăng ký/đăng nhập nhanh từ Modal
    const handleQuickAuth = () => {
        if (typeof window !== 'undefined') {
            localStorage.setItem('vibescript_user', JSON.stringify({
                id: 'usr_' + Date.now(),
                email: 'member@farnese.ai',
                plan: 'premium',
                authenticatedAt: new Date().toISOString()
            }));
        }
        setInternalIsLoggedIn(true);
        setInternalIsPremiumUser(true);
        setShowAuthModal(false);
    };

    // Dọn dẹp khi unmount
    useEffect(() => {
        return () => {
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
            if (noticeTimerRef.current) {
                clearTimeout(noticeTimerRef.current);
            }
        };
    }, []);

    /**
     * Hàm gọi tìm kiếm - TỰ ĐỘNG RETRY 3 LẦN NẾU GẶP 429, KHÔNG HIỆN TOAST LỖI:
     * 1. Bấm nút "Tìm" (onClick)
     * 2. Nhấn phím Enter trong ô input (onKeyDown)
     * 3. Bấm vào các nút gợi ý #Nature, #Rain... (onClick)
     * 4. Bấm nút Làm mới (Refresh)
     *
     * CƠ CHẾ:
     * - Cache hit (Memory hoặc LocalStorage) -> Hiển thị tức thì 0ms.
     * - Khi gặp 429: Duy trì trạng thái loading ("Đang tải thêm video..."), tự động chờ 3s rồi retry tối đa 3 lần.
     * - Không xoá danh sách video cũ trong suốt quá trình chờ.
     * - Sau 3 lần thất bại: Hiện dòng text nhỏ màu xám "Vui lòng thử lại sau." (biến mất sau 5s).
     */
    const triggerSearch = async (customQuery?: string) => {
        const queryToSearch = (customQuery ?? searchQuery).trim() || activeTag || 'Nature';
        const isPrem = filterMode === 'premium' || isUserPremium;
        const cacheKey = `${queryToSearch.toLowerCase()}_${isPrem ? 'premium' : 'free'}`;

        // ── 1. ƯU TIÊN CACHE TỨC THÌ TRONG MEMORY (0ms) ───────────
        if (videoCache[cacheKey] && videoCache[cacheKey].length > 0) {
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
                abortControllerRef.current = null;
            }
            isLoadingRef.current = false;
            setIsLoading(false);
            setVideos(videoCache[cacheKey]);
            setHasSearched(true);
            setError(null);
            return;
        }

        // ── 2. ƯU TIÊN CACHE TỨC THÌ TRONG LOCALSTORAGE (0ms) ─────
        const localCached = getFromLocalStorage(queryToSearch, isPrem);
        if (localCached && localCached.length > 0) {
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
                abortControllerRef.current = null;
            }
            isLoadingRef.current = false;
            setIsLoading(false);
            setVideos(localCached);
            setVideoCache(prev => ({ ...prev, [cacheKey]: localCached }));
            setHasSearched(true);
            setError(null);
            return;
        }

        // ── 3. NẾU CHƯA CÓ TRONG CACHE MỚI KIỂM TRA COOLDOWN & GỌI API ──
        const now = Date.now();
        if (now - lastFetchTimeRef.current < 500) {
            return;
        }

        // Huỷ bỏ request mạng cũ hoàn toàn
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        const controller = new AbortController();
        abortControllerRef.current = controller;

        lastFetchTimeRef.current = now;
        isLoadingRef.current = true;
        setIsLoading(true);
        setError(null);
        setHasSearched(true);

        const MAX_RETRIES = 3;
        const RETRY_DELAY_MS = 3000;
        let attempt = 0;

        try {
            while (attempt <= MAX_RETRIES && !controller.signal.aborted) {
                try {
                    const url = `${API_BASE}/api/video/search?query=${encodeURIComponent(queryToSearch)}&isPremium=${isPrem}`;
                    const res = await fetch(url, {
                        signal: controller.signal,
                        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
                    });

                    if (!res.ok) {
                        const status = res.status;
                        const errData = await res.json().catch(() => null);
                        const errMsg = errData?.message || '';

                        const isRateLimit = status === 429 ||
                            errMsg.toLowerCase().includes('rate limit') ||
                            errMsg.toLowerCase().includes('giới hạn');

                        if (isRateLimit) {
                            if (attempt < MAX_RETRIES) {
                                attempt++;
                                // Duy trì trạng thái loading và tự động đợi 3 giây để thử lại
                                await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
                                if (controller.signal.aborted) return;
                                continue;
                            } else {
                                // Đã thử lại 3 lần mà vẫn bị hạn chế
                                if (abortControllerRef.current === controller) {
                                    showNotice(tVideo('rateLimitNotice'));
                                }
                                return;
                            }
                        }

                        throw new Error(errMsg || tVideo('serverError', { status }));
                    }

                    const data: VideoItemDto[] = await res.json();
                    const validData = data || [];

                    // Chỉ cập nhật nếu đây vẫn là request mới nhất
                    if (abortControllerRef.current === controller) {
                        setVideos(validData);

                        if (validData.length > 0) {
                            setVideoCache(prev => ({ ...prev, [cacheKey]: validData }));
                            saveToLocalStorage(queryToSearch, isPrem, validData);
                        }
                    }
                    break;
                } catch (innerErr: unknown) {
                    if (innerErr instanceof DOMException && innerErr.name === 'AbortError') {
                        return;
                    }

                    const msg = innerErr instanceof Error ? innerErr.message : '';
                    const isRateLimit = msg.includes('429') ||
                        msg.toLowerCase().includes('rate limit') ||
                        msg.toLowerCase().includes('giới hạn');

                    if (isRateLimit && attempt < MAX_RETRIES) {
                        attempt++;
                        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
                        if (controller.signal.aborted) return;
                        continue;
                    }

                    if (isRateLimit) {
                        if (abortControllerRef.current === controller) {
                            showNotice(tVideo('rateLimitNotice'));
                        }
                        return;
                    }

                    console.error('[VideoSelector fetch attempt error]', innerErr);
                    if (abortControllerRef.current === controller) {
                        setError(msg || tVideo('errorLoad'));
                    }
                    break;
                }
            }
        } finally {
            if (abortControllerRef.current === controller) {
                isLoadingRef.current = false;
                setIsLoading(false);
            }
        }
    };

    // Khi người dùng bấm vào các nút gợi ý (#Nature, #Rain...)
    const handleTagClick = (tag: string) => {
        setActiveTag(tag);
        setSearchQuery(tag);
        triggerSearch(tag);
    };

    const handleSelectClick = (video: VideoItemDto, isLocked: boolean) => {
        if (isLocked) {
            handleRequireAuthClick();
            return;
        }

        const isAlreadySelected = effectiveSelectedVideos.some((v) => v.id === video.id);
        if (isAlreadySelected) {
            // Bỏ chọn video này khỏi timeline
            updateSelectedVideos(effectiveSelectedVideos.filter((v) => v.id !== video.id));
        } else {
            // Thêm vào cuối timeline
            updateSelectedVideos([...effectiveSelectedVideos, video]);
        }
    };

    const filteredVideos = videos.filter((v) => {
        if (filterMode === 'free') return !v.isPremium;
        if (filterMode === 'premium') return v.isPremium;
        return true;
    });

    const formatResolution = (w: number, h: number) => {
        if (w >= 3840 || h >= 2160) return '4K';
        if (w >= 2560 || h >= 1440) return '2K';
        if (w >= 1920 || h >= 1080) return '1080p';
        if (w >= 1280 || h >= 720) return '720p';
        return `${w}x${h}`;
    };

    return (
        <div className="rounded-2xl border border-border/70 bg-card/60 p-4 sm:p-5 shadow-lg backdrop-blur-sm">
            {/* Header / Collapse Toggle */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                    <div className="flex size-7 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400 border border-sky-500/30">
                        <Video className="size-4" />
                    </div>
                    <div>
                        <h3 className="text-xs font-semibold text-foreground">
                            {tVideo('title')}
                        </h3>
                        <p className="text-[11px] text-muted-foreground">{tVideo('subtitle')}</p>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={() => setIsOpen(!isOpen)}
                    className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition rounded-lg p-1 hover:bg-muted"
                >
                    {isOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                </button>
            </div>

            {/* Banner gợi ý độ dài Video dựa trên thời lượng giọng đọc Voice-Over */}
            {voiceDuration && (
                <div className="mt-3.5 flex items-center gap-2.5 rounded-xl border border-sky-500/35 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-200 animate-in fade-in duration-200">
                    <span className="text-base shrink-0">⏱️</span>
                    <p className="leading-relaxed">
                        {tVideo('voiceDurationEst', { duration: voiceDuration })}
                    </p>
                </div>
            )}

            {/* Banner hiển thị số video đã chọn trong Timeline */}
            {effectiveSelectedVideos.length > 0 && (
                <div className="mt-3.5 flex items-center justify-between rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 py-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                        {/* Mini thumbnail strip */}
                        <div className="flex -space-x-3 overflow-hidden shrink-0">
                            {effectiveSelectedVideos.slice(0, 3).map((v, i) => (
                                <img
                                    key={`${v.id}_${i}`}
                                    src={v.thumbnail}
                                    alt=""
                                    className="inline-block size-9 rounded-lg object-cover ring-2 ring-background border border-sky-500/40"
                                />
                            ))}
                            {effectiveSelectedVideos.length > 3 && (
                                <div className="inline-flex size-9 items-center justify-center rounded-lg bg-sky-950 text-[10px] font-bold text-sky-300 ring-2 ring-background border border-sky-500/40">
                                    +{effectiveSelectedVideos.length - 3}
                                </div>
                            )}
                        </div>
                        <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground truncate flex items-center gap-1.5">
                                <Check className="size-3.5 text-sky-400 shrink-0" />
                                <span>
                                    {tVideo('timelineTitle', { count: effectiveSelectedVideos.length, duration: `${totalTimelineDuration}s` })}
                                </span>
                            </p>
                            <p className="text-[10px] text-muted-foreground truncate">
                                {tVideo('timelineDesc', { duration: `${totalTimelineDuration}s` })}
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => updateSelectedVideos([])}
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-red-500/20 hover:text-red-400 transition"
                        title={tVideo('clearAll')}
                    >
                        <Trash2 className="size-3.5" />
                    </button>
                </div>
            )}

            {/* Thân component khi mở (isOpen) */}
            {isOpen && (
                <div className="mt-4 space-y-3.5">
                    {/* Search Bar (Dùng div thay vì form, xử lý qua onClick và onKeyDown) */}
                    <div className="flex gap-2">
                        <div className="relative flex-1">
                            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        triggerSearch();
                                    }
                                }}
                                placeholder={tVideo('searchPlaceholder')}
                                className="w-full rounded-xl border border-input bg-background/80 py-2 pl-9 pr-8 text-xs placeholder:text-muted-foreground focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500/30"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                >
                                    <X className="size-3" />
                                </button>
                            )}
                        </div>

                        <button
                            type="button"
                            onClick={() => triggerSearch()}
                            disabled={isLoading}
                            className="flex items-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white px-3.5 py-2 text-xs font-medium transition disabled:opacity-60"
                        >
                            {isLoading ? <Loader2 className="size-3.5 animate-spin" /> : <Search className="size-3.5" />}
                            <span>{tVideo('searchBtn')}</span>
                        </button>
                    </div>

                    {/* Quick Tags - Không disable để người dùng bấm chuyển đổi tức thì */}
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] text-muted-foreground mr-1">{tVideo('quickTags')}</span>
                        {QUICK_TAGS.map((tag) => (
                            <button
                                key={tag}
                                type="button"
                                onClick={() => handleTagClick(tag)}
                                className={`rounded-lg px-2.5 py-1 text-[11px] transition active:scale-95 ${
                                    activeTag === tag
                                        ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40 font-semibold'
                                        : 'bg-secondary/60 text-muted-foreground hover:text-foreground hover:bg-secondary border border-border/50'
                                }`}
                            >
                                #{tag}
                            </button>
                        ))}
                    </div>

                    {/* Filter Mode Tabs (Tất cả / Miễn phí / Premium 🔒) */}
                    <div className="flex items-center justify-between border-t border-border/40 pt-2.5">
                        <div className="flex items-center gap-1 rounded-lg bg-background/60 p-0.5 border border-border/40">
                            <button
                                type="button"
                                onClick={() => setFilterMode('all')}
                                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                                    filterMode === 'all'
                                        ? 'bg-sky-500 text-white shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground'
                                }`}
                            >
                                {tVideo('filterAll')}
                            </button>
                            <button
                                type="button"
                                onClick={() => setFilterMode('free')}
                                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                                    filterMode === 'free'
                                        ? 'bg-sky-500 text-white shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground'
                                }`}
                            >
                                {tVideo('filterFree')}
                            </button>
                            <button
                                type="button"
                                onClick={() => setFilterMode('premium')}
                                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition flex items-center gap-1 ${
                                    filterMode === 'premium'
                                        ? 'bg-amber-500 text-black font-semibold shadow-xs'
                                        : 'text-amber-400 hover:text-amber-300'
                                }`}
                            >
                                <Lock className="size-2.5" /> {tVideo('filterPremium')}
                            </button>
                        </div>

                        <button
                            type="button"
                            onClick={() => triggerSearch()}
                            className="text-muted-foreground hover:text-foreground p-1 rounded-md transition"
                            title={tVideo('refreshList')}
                        >
                            <RefreshCw className={`size-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                        </button>
                    </div>

                    {/* Error display (Chỉ hiển thị khi lỗi không phải rate-limit) */}
                    {error && (
                        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                            {error}
                        </div>
                    )}

                    {/* Video Area: Hiển thị trạng thái "Đang tải thêm video..." & Giữ nguyên danh sách video cũ */}
                    {videos.length === 0 ? (
                        isLoading ? (
                            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground gap-2">
                                <Loader2 className="size-5 animate-spin text-sky-400" />
                                <span className="text-xs text-muted-foreground">{tVideo('loadingVideos')}</span>
                            </div>
                        ) : !hasSearched ? (
                            <div className="rounded-xl border border-dashed border-sky-500/30 bg-sky-500/5 py-7 px-4 text-center">
                                <Film className="mx-auto size-7 text-sky-400/70 mb-2" />
                                <p className="text-xs font-semibold text-foreground">{tVideo('readyTitle')}</p>
                                <p className="text-[11px] text-muted-foreground mt-1 max-w-sm mx-auto">
                                    {tVideo('readyDesc')}
                                </p>
                            </div>
                        ) : (
                            <div className="rounded-xl border border-dashed border-border/60 py-8 text-center">
                                <Film className="mx-auto size-7 text-muted-foreground/50 mb-1.5" />
                                <p className="text-xs font-medium text-foreground">{tVideo('noVideosFound', { query: searchQuery })}</p>
                                <p className="text-[11px] text-muted-foreground mt-0.5">{tVideo('noVideosFoundDesc')}</p>
                            </div>
                        )
                    ) : (
                        <div className="relative">
                            {/* Loading Overlay: Hiển thị chữ "Đang tải thêm video..." đè nhẹ lên video cũ */}
                            {isLoading && (
                                <div className="absolute inset-0 z-20 flex items-center justify-center rounded-xl bg-black/40 backdrop-blur-[1.5px] transition-all animate-in fade-in duration-150">
                                    <div className="flex items-center gap-2 rounded-xl border border-sky-500/40 bg-zinc-950/90 px-3.5 py-2 text-xs font-medium text-sky-300 shadow-xl shadow-black/40">
                                        <Loader2 className="size-4 animate-spin text-sky-400" />
                                        <span>{tVideo('loadingVideos')}</span>
                                    </div>
                                </div>
                            )}

                            {filteredVideos.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-border/60 py-8 text-center">
                                    <Film className="mx-auto size-7 text-muted-foreground/50 mb-1.5" />
                                    <p className="text-xs font-medium text-foreground">{tVideo('noVideosMatchFilter')}</p>
                                    <p className="text-[11px] text-muted-foreground mt-0.5">{tVideo('noVideosMatchFilterDesc')}</p>
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[21.25rem] overflow-y-auto pr-1 scrollbar-thin">
                                    {filteredVideos.map((video, index) => {
                                        const selectedIndex = effectiveSelectedVideos.findIndex((v) => v.id === video.id);
                                        const isSelected = selectedIndex !== -1;

                                        // ── LOGIC PHÂN BIỆT FREE / PREMIUM ────────────────────────
                                        // 1. Chưa đăng nhập: 3 video đầu (index < 3) là Free (trừ khi video là Premium từ API).
                                        //    Từ video thứ 4 trở đi (index >= 3) bị khóa hoàn toàn.
                                        const isLockedByPosition = !isUserLoggedIn && index >= 3;

                                        // 2. Đã đăng nhập: các video free ở index >= 3 được mở khóa hoàn toàn.
                                        //    Video có cờ isPremium từ API vẫn yêu cầu tài khoản Premium thực sự.
                                        const isLockedByPremiumApi = video.isPremium && !isUserPremium;

                                        const isLocked = isLockedByPosition || isLockedByPremiumApi;

                                        return (
                                            <div
                                                key={video.id}
                                                onClick={() => {
                                                    if (isLocked) handleRequireAuthClick();
                                                }}
                                                className={`group relative overflow-hidden rounded-xl border transition-all ${
                                                    isLocked ? 'cursor-pointer' : ''
                                                } ${
                                                    isSelected
                                                        ? 'border-sky-400 ring-2 ring-sky-400/30 bg-sky-500/10 shadow-[0_0_15px_rgba(56,189,248,0.2)]'
                                                        : isLocked
                                                        ? 'border-border/60 bg-background/30 hover:border-amber-500/40'
                                                        : 'border-border/60 bg-background/50 hover:border-sky-500/50 hover:shadow-md'
                                                }`}
                                            >
                                                {/* Thumbnail Container */}
                                                <div className="relative aspect-video w-full overflow-hidden bg-black/60">
                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                    <img
                                                        src={video.thumbnail}
                                                        alt="Video thumbnail"
                                                        loading="lazy"
                                                        className={`h-full w-full object-cover transition-transform duration-300 ${
                                                            isLocked ? 'filter blur-[1.5px] scale-100 opacity-70' : 'group-hover:scale-105'
                                                        }`}
                                                    />

                                                    {/* Gradient Overlay */}
                                                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 pointer-events-none" />

                                                    {/* Top-Left: Resolution badge or Clip # Index */}
                                                    {isSelected ? (
                                                        <span className="absolute top-1.5 left-1.5 z-10 rounded-md bg-sky-500 px-1.5 py-0.5 text-[9px] font-bold text-white shadow-xs">
                                                            #{selectedIndex + 1}
                                                        </span>
                                                    ) : (
                                                        <span className="absolute top-1.5 left-1.5 rounded-md bg-black/60 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white/90 backdrop-blur-xs">
                                                            {formatResolution(video.width, video.height)}
                                                        </span>
                                                    )}

                                                    {/* Top-Right: Premium Lock Badge */}
                                                    {(video.isPremium || isLockedByPosition) && (
                                                        <span className="absolute top-1.5 right-1.5 flex items-center gap-0.5 rounded-md bg-amber-500/90 px-1.5 py-0.5 text-[9px] font-bold text-black shadow-xs backdrop-blur-xs">
                                                            <Lock className="size-2.5" /> Premium
                                                        </span>
                                                    )}

                                                    {/* Bottom-Right: Duration */}
                                                    <span className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 font-mono text-[9px] text-white/90 backdrop-blur-xs">
                                                        <Clock className="size-2.5 text-sky-400" />
                                                        {video.duration}s
                                                    </span>

                                                    {/* Lock Overlay khi video bị giới hạn */}
                                                    {isLocked && (
                                                        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 backdrop-blur-[1px] p-2 text-center">
                                                            <div className="flex size-7 items-center justify-center rounded-full bg-amber-500/25 text-amber-300 border border-amber-500/50 shadow-md mb-1">
                                                                <Lock className="size-3.5" />
                                                            </div>
                                                            <span className="text-[10px] font-bold text-amber-200 drop-shadow-sm">
                                                                {isLockedByPosition ? tVideo('freeLimit') : tVideo('highQuality')}
                                                            </span>
                                                        </div>
                                                    )}

                                                    {/* Selected Overlay Checkmark */}
                                                    {isSelected && !isLocked && (
                                                        <div className="absolute inset-0 flex flex-col items-center justify-center bg-sky-950/40 backdrop-blur-[1px]">
                                                            <div className="flex size-7 items-center justify-center rounded-full bg-sky-500 text-white shadow-lg">
                                                                <Check className="size-4 stroke-[3]" />
                                                            </div>
                                                            <span className="text-[10px] font-bold text-sky-200 mt-1 drop-shadow">
                                                                Clip #{selectedIndex + 1}
                                                            </span>
                                                        </div>
                                                    )}
                                                </div>

                                                {/* Action Button */}
                                                <div className="p-1.5">
                                                    {isLocked ? (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleRequireAuthClick();
                                                            }}
                                                            className="w-full rounded-lg py-1.5 text-[11px] font-semibold bg-gradient-to-r from-amber-500/20 to-amber-600/20 hover:from-amber-500/30 hover:to-amber-600/30 text-amber-300 border border-amber-500/40 transition flex items-center justify-center gap-1 shadow-xs"
                                                        >
                                                            <Lock className="size-3" /> {tVideo('unlockPremium')}
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleSelectClick(video, false);
                                                            }}
                                                            className={`w-full rounded-lg py-1.5 text-[11px] font-medium transition flex items-center justify-center gap-1 ${
                                                                isSelected
                                                                    ? 'bg-sky-500 text-white font-semibold shadow-xs'
                                                                    : 'bg-secondary/80 hover:bg-secondary text-foreground'
                                                            }`}
                                                        >
                                                            {isSelected ? (
                                                                <>
                                                                    <Check className="size-3" /> {tVideo('selected')} (#{selectedIndex + 1})
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <Plus className="size-3" /> {tVideo('addClip')}
                                                                </>
                                                            )}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Dòng chữ nhỏ thúc đẩy đăng ký Premium cho người dùng chưa đăng nhập */}
                    {!isUserLoggedIn && filteredVideos.length > 0 && (
                        <div className="mt-3 flex items-center justify-between rounded-xl border border-amber-500/25 bg-amber-500/5 px-3.5 py-2">
                            <p className="text-[11px] text-amber-300/90 flex items-center gap-1.5">
                                <Sparkles className="size-3.5 text-amber-400 shrink-0" />
                                <span>{tVideo('upgradePrompt')}</span>
                            </p>
                            <button
                                type="button"
                                onClick={handleRequireAuthClick}
                                className="text-[10px] font-bold text-amber-400 hover:text-amber-300 underline underline-offset-2 ml-2 shrink-0 transition"
                            >
                                {tVideo('upgradeBtn')}
                            </button>
                        </div>
                    )}

                    {/* Thông báo nhẹ nhàng dạng text sau khi retry 3 lần thất bại */}
                    {noticeMessage && (
                        <div className="pt-1 text-right">
                            <span className="text-[11px] text-muted-foreground/70 italic animate-in fade-in duration-300">
                                {noticeMessage}
                            </span>
                        </div>
                    )}

                    {/* ── KHU VỰC TIMELINE (DẢI NGANG) ────────────────── */}
                    <div className="mt-4 rounded-xl border border-sky-500/30 bg-black/40 p-3 sm:p-4 shadow-inner">
                        <div className="flex items-center justify-between mb-2.5">
                            <div className="flex items-center gap-2">
                                <div className="flex size-6 items-center justify-center rounded-md bg-sky-500/20 text-sky-400">
                                    <Layers className="size-3.5" />
                                </div>
                                <div>
                                    <h4 className="text-xs font-semibold text-foreground flex items-center gap-2">
                                        {tVideo('timelineStripTitle')}
                                        <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-medium text-sky-300 border border-sky-500/30">
                                            {tVideo('clipCountBadge', { count: effectiveSelectedVideos.length })}
                                        </span>
                                    </h4>
                                    <p className="text-[10px] text-muted-foreground">{tVideo('timelineStripDesc')}</p>
                                </div>
                            </div>

                            {effectiveSelectedVideos.length > 0 && (
                                <div className="flex items-center gap-2.5">
                                    <span className="text-[10px] font-mono text-muted-foreground flex items-center gap-1">
                                        <Clock className="size-3 text-sky-400" />
                                        {tVideo('totalDurationLabel')}: <span className="text-sky-300 font-semibold">{totalTimelineDuration}s</span>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => updateSelectedVideos([])}
                                        className="flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-medium text-red-400 hover:bg-red-500/10 transition"
                                        title={tVideo('clearAll')}
                                    >
                                        <Trash2 className="size-3" />
                                        <span>{tVideo('clearAll')}</span>
                                    </button>
                                </div>
                            )}
                        </div>

                        {effectiveSelectedVideos.length === 0 ? (
                            <div className="rounded-lg border border-dashed border-border/60 py-5 px-3 text-center bg-background/20">
                                <p className="text-xs text-muted-foreground">
                                    {tVideo('emptyTimeline')}
                                </p>
                            </div>
                        ) : (
                            <div className="flex items-center gap-2.5 overflow-x-auto pb-2 pt-1 scrollbar-thin">
                                {effectiveSelectedVideos.map((clip, idx) => (
                                    <div
                                        key={`${clip.id}_${idx}`}
                                        draggable
                                        onDragStart={(e) => handleDragStart(e, idx)}
                                        onDragOver={handleDragOver}
                                        onDrop={(e) => handleDrop(e, idx)}
                                        className={`group relative shrink-0 w-36 rounded-xl border transition-all overflow-hidden bg-card ${
                                            draggedIndex === idx
                                                ? 'opacity-40 border-dashed border-sky-400'
                                                : 'border-sky-500/40 hover:border-sky-400 hover:shadow-lg shadow-black/40'
                                        }`}
                                    >
                                        {/* Thumbnail */}
                                        <div className="relative aspect-video w-full overflow-hidden bg-black/60">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img
                                                src={clip.thumbnail}
                                                alt=""
                                                className="h-full w-full object-cover pointer-events-none select-none"
                                            />
                                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 pointer-events-none" />

                                            {/* Thứ tự clip: Clip #1, #2 */}
                                            <span className="absolute top-1 left-1 rounded-md bg-sky-500 px-1.5 py-0.5 text-[9px] font-bold text-white shadow-xs">
                                                #{idx + 1}
                                            </span>

                                            {/* Thời lượng */}
                                            <span className="absolute top-1 right-1 rounded-md bg-black/70 px-1 py-0.5 font-mono text-[9px] text-white/90">
                                                {clip.duration}s
                                            </span>

                                            {/* Nút xóa clip khỏi timeline */}
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleRemoveClip(idx);
                                                }}
                                                className="absolute bottom-1 right-1 rounded-md bg-black/70 p-1 text-muted-foreground hover:bg-red-500 hover:text-white transition"
                                                title={tVideo('removeClip')}
                                            >
                                                <X className="size-3" />
                                            </button>
                                        </div>

                                        {/* Dải điều hướng trái / phải & Kéo thả */}
                                        <div className="flex items-center justify-between px-1.5 py-1 bg-secondary/80 border-t border-border/40 text-[10px]">
                                            <button
                                                type="button"
                                                disabled={idx === 0}
                                                onClick={() => handleMoveLeft(idx)}
                                                className="rounded p-0.5 text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-20 disabled:hover:bg-transparent"
                                                title={tVideo('moveLeft')}
                                            >
                                                <ChevronLeft className="size-3.5" />
                                            </button>

                                            <span className="text-[9px] font-mono text-muted-foreground flex items-center gap-0.5 select-none cursor-grab active:cursor-grabbing" title={tVideo('timelineStripDesc')}>
                                                <GripVertical className="size-3 text-sky-400" />
                                                Clip {idx + 1}
                                            </span>

                                            <button
                                                type="button"
                                                disabled={idx === effectiveSelectedVideos.length - 1}
                                                onClick={() => handleMoveRight(idx)}
                                                className="rounded p-0.5 text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-20 disabled:hover:bg-transparent"
                                                title={tVideo('moveRight')}
                                            >
                                                <ChevronRight className="size-3.5" />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Modal yêu cầu đăng ký / đăng nhập để mở khóa video */}
            {showAuthModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="relative w-full max-w-md rounded-3xl border border-amber-500/30 bg-card p-6 shadow-2xl shadow-amber-500/10 animate-in zoom-in-95 duration-200">
                        {/* Nút đóng modal */}
                        <button
                            type="button"
                            onClick={() => setShowAuthModal(false)}
                            className="absolute right-4 top-4 rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition"
                        >
                            <X className="size-4" />
                        </button>

                        {/* Icon & Title */}
                        <div className="mb-4 flex items-center gap-3">
                            <div className="flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500 to-primary text-white shadow-lg shadow-amber-500/20">
                                <Crown className="size-6 text-amber-100" />
                            </div>
                            <div>
                                <h3 className="text-base font-bold text-foreground">{tVideo('authModalTitle')}</h3>
                                <p className="text-xs text-muted-foreground">{tVideo('authModalSubtitle')}</p>
                            </div>
                        </div>

                        {/* Quyền lợi thành viên */}
                        <div className="mb-6 space-y-2.5 rounded-2xl border border-border/60 bg-background/60 p-4 text-xs">
                            <div className="flex items-start gap-2.5">
                                <ShieldCheck className="size-4 text-amber-400 shrink-0 mt-0.5" />
                                <span className="text-foreground/90">{tVideo('authBenefit1')}</span>
                            </div>
                            <div className="flex items-start gap-2.5">
                                <Sparkles className="size-4 text-amber-400 shrink-0 mt-0.5" />
                                <span className="text-foreground/90">{tVideo('authBenefit2')}</span>
                            </div>
                            <div className="flex items-start gap-2.5">
                                <Check className="size-4 text-amber-400 shrink-0 mt-0.5" />
                                <span className="text-foreground/90">{tVideo('authBenefit3')}</span>
                            </div>
                        </div>

                        {/* Actions */}
                        <div className="space-y-2.5">
                            <button
                                type="button"
                                onClick={handleQuickAuth}
                                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-primary px-5 py-3 text-sm font-semibold text-white shadow-[0_0_20px_rgba(245,158,11,0.25)] transition hover:brightness-110 hover:-translate-y-0.5 active:scale-98"
                            >
                                <LogIn className="size-4" />
                                <span>{tVideo('authBtnNow')}</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => setShowAuthModal(false)}
                                className="w-full rounded-xl py-2.5 text-xs text-muted-foreground hover:text-foreground transition text-center"
                            >
                                {tVideo('authBtnLater')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
