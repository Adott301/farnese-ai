'use client';

import { useState, useRef, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useSession } from 'next-auth/react';
import { Loader2, Link2, FileText, AlertCircle, Info, ChevronDown, UploadCloud, Film, Music, X, FileUp } from 'lucide-react';
import { useCredits } from '@/ui/CreditContext';
import { readApiErrorWithCreditCheck } from '@/lib/creditErrors';
import type { ExtractedLyricsMeta, FlaggedLyricsLine } from '@/hooks/useRadioScript';

interface LyricsSourceTabsProps {
    lyrics: string;
    onLyricsChange: (value: string) => void;
    onExtractionMeta?: (meta: ExtractedLyricsMeta) => void;
    onManualEdit?: () => void;
    requiresUserReview?: boolean;
    focusTrigger?: number;
    flaggedLines?: FlaggedLyricsLine[];
    maxLength?: number;
}

export type PlatformType = 'all' | 'youtube' | 'tiktok' | 'facebook' | 'instagram';

interface PlatformOption {
    id: PlatformType;
    name: string;
    placeholder: string;
    icon: React.ReactNode;
}

function YouTubeIcon({ className = "size-4" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor">
            <path
                fill="#FF0000"
                d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"
            />
        </svg>
    );
}

function TikTokIcon({ className = "size-4" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor">
            <path
                className="text-foreground"
                d="M19.589 6.686a4.793 4.793 0 0 1-3.77-4.245V2h-3.445v13.672a2.896 2.896 0 0 1-5.201 1.743 2.895 2.895 0 0 1 2.316-4.636c.31 0 .61.05.892.144V9.421a6.34 6.34 0 0 0-.892-.063 6.341 6.341 0 1 0 6.34 6.34V8.708a8.183 8.183 0 0 0 4.76 1.523V6.786a4.832 4.832 0 0 1-1-.1z"
            />
        </svg>
    );
}

function FacebookIcon({ className = "size-4" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor">
            <path
                fill="#1877F2"
                d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"
            />
        </svg>
    );
}

function InstagramIcon({ className = "size-4" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24">
            <defs>
                <radialGradient id="igGradient" cx="20%" cy="100%" r="150%">
                    <stop offset="0%" stopColor="#fdf497" />
                    <stop offset="5%" stopColor="#fdf497" />
                    <stop offset="45%" stopColor="#fd5949" />
                    <stop offset="60%" stopColor="#d6249f" />
                    <stop offset="90%" stopColor="#285AEB" />
                </radialGradient>
            </defs>
            <path
                fill="url(#igGradient)"
                d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"
            />
        </svg>
    );
}

const PLATFORM_OPTIONS: PlatformOption[] = [
    {
        id: 'youtube',
        name: 'YouTube',
        placeholder: 'urlPlaceholders.youtube',
        icon: <YouTubeIcon />,
    },
    {
        id: 'tiktok',
        name: 'TikTok',
        placeholder: 'urlPlaceholders.tiktok',
        icon: <TikTokIcon />,
    },
    {
        id: 'facebook',
        name: 'Facebook',
        placeholder: 'urlPlaceholders.facebook',
        icon: <FacebookIcon />,
    },
    {
        id: 'instagram',
        name: 'Instagram',
        placeholder: 'urlPlaceholders.instagram',
        icon: <InstagramIcon />,
    },
];

export function LyricsSourceTabs({
    lyrics,
    onLyricsChange,
    onExtractionMeta,
    onManualEdit,
    requiresUserReview,
    focusTrigger,
    flaggedLines,
    maxLength = 3000,
}: LyricsSourceTabsProps) {
    const tSource = useTranslations('LyricsSource');
    const { data: session } = useSession();
    const { refreshCredits, notifyInsufficientCredits } = useCredits();
    const token = session?.accessToken || (session as unknown as { token?: string })?.token;

    function formatExtractError(rawMsg: string): string {
        const lower = rawMsg.toLowerCase();
        if (lower.includes('source_not_available') || lower.includes('kiểm tra bot') || lower.includes('bot check')) {
            return tSource('errorSourceNotAvailable');
        }
        if (lower.includes('phiên đăng nhập') || lower.includes('hết lượt') || lower.includes('credit')) {
            return rawMsg;
        }
        if (lower.includes('link không được hỗ trợ') || lower.includes('unsupported url') || lower.includes('not supported')) {
            return tSource('errorUnsupportedUrl');
        }
        if (lower.includes('riêng tư') || lower.includes('private') || lower.includes('yêu cầu đăng nhập') || lower.includes('login required')) {
            return tSource('errorPrivate');
        }
        if (lower.includes('quá thời gian') || lower.includes('timeout') || lower.includes('timed out')) {
            return tSource('errorTimeout');
        }
        if (lower.includes('không thể tải audio')) {
            return tSource('errorDownloadAudio');
        }
        if (lower.includes('không nhận diện được giọng nói') || lower.includes('không tìm thấy lời bài hát') || lower.includes('quá ít') || lower.includes('ít hơn 20')) {
            return tSource('errorNoLyrics');
        }
        return tSource('errorExtractGeneric');
    }

    const [modeSelection, setModeSelection] = useState<{ mode: 'text' | 'url' | 'upload'; trigger: number }>({
        mode: 'text',
        trigger: focusTrigger ?? 0,
    });
    const mode = (focusTrigger ?? 0) > modeSelection.trigger ? 'text' : modeSelection.mode;

    function setMode(nextMode: 'text' | 'url' | 'upload') {
        setModeSelection({ mode: nextMode, trigger: focusTrigger ?? 0 });
    }
    const [selectedPlatform, setSelectedPlatform] = useState<PlatformOption>(PLATFORM_OPTIONS[0]);
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    const [url, setUrl] = useState('');
    const [isExtracting, setIsExtracting] = useState(false);
    const [extractError, setExtractError] = useState('');
    const [sourceTitle, setSourceTitle] = useState('');

    // State cho tab Upload File
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [uploadError, setUploadError] = useState('');
    const [isDragging, setIsDragging] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const backdropRef = useRef<HTMLDivElement>(null);
    const [internalRequiresReview, setInternalRequiresReview] = useState(false);
    const [flaggedNav, setFlaggedNav] = useState<{ count: number; idx: number }>({ count: 0, idx: 0 });

    const showReviewBanner = (requiresUserReview ?? internalRequiresReview) && lyrics.trim().length > 0;

    function focusManualTextarea() {
        requestAnimationFrame(() => {
            textareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            textareaRef.current?.focus();
        });
    }

    function switchToManualPaste() {
        setMode('text');
        setIsDropdownOpen(false);
        focusManualTextarea();
    }

    useEffect(() => {
        if (focusTrigger && focusTrigger > 0) {
            focusManualTextarea();
        }
    }, [focusTrigger]);

    // Đóng dropdown khi click ra ngoài
    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsDropdownOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    function handleSelectPlatform(platform: PlatformOption) {
        setSelectedPlatform(platform);
        setMode('url');
        setIsDropdownOpen(false);
        setExtractError('');
    }

    function formatFileSize(bytes: number): string {
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    function getFileType(fileName: string): 'video' | 'audio' | 'document' | 'other' {
        const ext = fileName.split('.').pop()?.toLowerCase() || '';
        if (['mp4', 'mov', 'webm', 'mkv', 'avi'].includes(ext)) return 'video';
        if (['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg'].includes(ext)) return 'audio';
        if (['pdf', 'docx', 'txt'].includes(ext)) return 'document';
        return 'other';
    }

    function validateAndSetFile(file: File) {
        setUploadError('');
        const ext = file.name.split('.').pop()?.toLowerCase() || '';
        const isMedia = ['mp4', 'mov', 'webm', 'mkv', 'avi', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg'].includes(ext);
        const isDoc = ['pdf', 'docx', 'txt'].includes(ext);

        if (!isMedia && !isDoc) {
            setUploadError(tSource('errorUnsupportedFormat'));
            return;
        }

        if (isMedia && file.size > 50 * 1024 * 1024) {
            setUploadError(tSource('errorFileTooLargeMedia'));
            return;
        }

        if (isDoc && file.size > 10 * 1024 * 1024) {
            setUploadError(tSource('errorFileTooLargeDoc'));
            return;
        }

        setSelectedFile(file);
    }

    async function handleUploadProcess() {
        if (!selectedFile) return;

        setIsUploading(true);
        setUploadError('');
        setSourceTitle('');

        try {
            const formData = new FormData();
            formData.append('file', selectedFile);

            const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
            const res = await fetch(`${apiBase}/api/LyricsExtraction/upload`, {
                method: 'POST',
                headers: {
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: formData,
            });

            if (!res.ok) {
                if (res.status === 401 && typeof window !== 'undefined') {
                    const seg = window.location.pathname.split('/')[1] || 'vi';
                    window.location.href = `/${seg}/login?reason=session_expired`;
                    return;
                }
                const errMsg = await readApiErrorWithCreditCheck(
                    res,
                    tSource('errorUploadGeneric'),
                    notifyInsufficientCredits
                );
                throw new Error(errMsg);
            }

            const data = await res.json();
            refreshCredits();

            if (data.status === 'insufficient' || !data.lyrics || data.lyrics.trim().length === 0) {
                const emptyMsg = data.message || tSource('errorNoLyricsFile');
                setUploadError(emptyMsg);
                if (data.sourceTitle) setSourceTitle(data.sourceTitle);
                return;
            }

            const uploadReview = Boolean(data.requires_user_review ?? data.requiresUserReview);
            setInternalRequiresReview(uploadReview);
            onExtractionMeta?.({
                lyricsRaw: data.lyrics_raw ?? data.lyricsRaw ?? data.lyrics,
                sourceType: data.source_type ?? data.sourceType ?? 'file_upload',
                confidence: data.confidence ?? 'high',
                requiresUserReview: uploadReview,
                videoTitle: data.video_title ?? data.videoTitle ?? data.sourceTitle ?? '',
                platform: data.platform ?? '',
            });
            onLyricsChange(data.lyrics);
            if (data.sourceTitle) setSourceTitle(data.sourceTitle);
            // Tự động chuyển về tab text để hiển thị kết quả
            setMode('text');
        } catch (err) {
            const rawMsg = err instanceof Error ? err.message : tSource('errorProcessFile');
            setUploadError(rawMsg);
        } finally {
            setIsUploading(false);
        }
    }

    async function handleExtract() {
        if (!url.trim()) return;

        setIsExtracting(true);
        setExtractError('');
        setSourceTitle('');

        try {
            const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
            const res = await fetch(`${apiBase}/api/LyricsExtraction/from-url`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({ url }),
            });

            if (!res.ok) {
                if (res.status === 401 && typeof window !== 'undefined') {
                    const seg = window.location.pathname.split('/')[1] || 'vi';
                    window.location.href = `/${seg}/login?reason=session_expired`;
                    return;
                }
                const errClone = await res.clone().json().catch(() => null);
                if (errClone?.code === 'SOURCE_NOT_AVAILABLE') {
                    setExtractError(tSource('errorSourceNotAvailable'));
                    return;
                }
                const errMsg = await readApiErrorWithCreditCheck(
                    res,
                    tSource('errorExtractGeneric'),
                    notifyInsufficientCredits
                );
                throw new Error(errMsg);
            }

            const data = await res.json();
            refreshCredits();

            // Nếu API trả về insufficient hoặc chuỗi rỗng (không có lời bài hát hoặc < 40 từ thật)
            if (data.status === 'insufficient' || !data.lyrics || data.lyrics.trim().length === 0) {
                const emptyMsg = data.message || tSource('errorNoLyrics');
                setExtractError(emptyMsg);
                if (data.sourceTitle) setSourceTitle(data.sourceTitle);
                return;
            }

            const urlReview = Boolean(data.requires_user_review ?? data.requiresUserReview);
            setInternalRequiresReview(urlReview);
            onExtractionMeta?.({
                lyricsRaw: data.lyrics_raw ?? data.lyricsRaw ?? data.lyrics,
                sourceType: data.source_type ?? data.sourceType ?? 'whisper',
                confidence: data.confidence ?? 'high',
                requiresUserReview: urlReview,
                videoTitle: data.video_title ?? data.videoTitle ?? data.sourceTitle ?? '',
                platform: data.platform ?? '',
            });
            onLyricsChange(data.lyrics);
            if (data.sourceTitle) setSourceTitle(data.sourceTitle);
            // Tự chuyển về tab text để người dùng thấy kết quả
            setMode('text');
        } catch (err) {
            const rawMsg = err instanceof Error ? err.message : tSource('errorProcessUrl');
            setExtractError(formatExtractError(rawMsg));
        } finally {
            setIsExtracting(false);
        }
    }

    function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleExtract();
        }
    }

    return (
        <div>
            {/* Tab switcher */}
            <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-full bg-background p-1 w-fit border border-border">
                {/* Nút Paste Text */}
                <button
                    type="button"
                    onClick={() => {
                        setMode('text');
                        setIsDropdownOpen(false);
                    }}
                    className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium transition ${
                        mode === 'text'
                            ? 'bg-primary text-primary-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                    }`}
                >
                    <FileText className="size-3" />
                    {tSource('pasteTab')}
                </button>

                {/* Dropdown "Từ Link" kèm icon mũi tên ChevronDown */}
                <div className="relative" ref={dropdownRef}>
                    <button
                        type="button"
                        onClick={() => {
                            if (mode !== 'url') {
                                setMode('url');
                            }
                            setIsDropdownOpen(prev => !prev);
                        }}
                        className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition ${
                            mode === 'url'
                                ? 'bg-primary text-primary-foreground shadow-sm'
                                : 'text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        {mode === 'url' ? (
                            <span className="shrink-0">{selectedPlatform.icon}</span>
                        ) : (
                            <Link2 className="size-3" />
                        )}
                        <span>{tSource('youtubeTab')}</span>
                        <ChevronDown className={`size-3 transition-transform duration-200 ${isDropdownOpen ? 'rotate-180' : ''}`} />
                    </button>

                    {/* Menu xổ xuống 4 nền tảng */}
                    {isDropdownOpen && (
                        <div className="absolute left-0 mt-2 z-30 w-44 rounded-2xl border border-border bg-card p-1.5 shadow-xl shadow-black/10 backdrop-blur-md animate-in fade-in zoom-in-95 duration-150">
                            <div className="px-2.5 py-1 mb-1 border-b border-border/50 text-[10px] font-mono uppercase tracking-wider text-muted-foreground/70">
                                {tSource('selectPlatform')}
                            </div>
                            {PLATFORM_OPTIONS.map((plat) => {
                                const isSelected = mode === 'url' && selectedPlatform.id === plat.id;
                                return (
                                    <button
                                        key={plat.id}
                                        type="button"
                                        onClick={() => handleSelectPlatform(plat)}
                                        className={`w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition-all ${
                                            isSelected
                                                ? 'bg-primary/15 text-primary font-semibold'
                                                : 'text-foreground hover:bg-muted'
                                        }`}
                                    >
                                        <span className="shrink-0">{plat.icon}</span>
                                        <span>{plat.name}</span>
                                        {isSelected && (
                                            <span className="ml-auto size-1.5 rounded-full bg-primary" />
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Nút Upload File */}
                <button
                    type="button"
                    onClick={() => {
                        setMode('upload');
                        setIsDropdownOpen(false);
                    }}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition ${
                        mode === 'upload'
                            ? 'bg-primary text-primary-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                    }`}
                >
                    <UploadCloud className="size-3" />
                    <span>{tSource('fileTab')}</span>
                </button>
            </div>

            {/* Video URL input */}
            {mode === 'url' && (
                <div className="mb-4 space-y-2.5">
                    <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1 min-w-0">
                            {/* Icon nền tảng tương ứng hiển thị ở đầu ô input */}
                            <div className="absolute left-3.5 top-1/2 -translate-y-1/2 shrink-0 pointer-events-none">
                                {selectedPlatform.icon}
                            </div>
                            <input
                                type="url"
                                value={url}
                                onChange={(e) => setUrl(e.target.value)}
                                onKeyDown={handleKeyDown}
                                placeholder={tSource(selectedPlatform.placeholder as never)}
                                disabled={isExtracting}
                                className="w-full rounded-xl border border-input bg-background pl-10 pr-3 py-2.5 text-sm outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:opacity-60 placeholder:text-muted-foreground/60"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={handleExtract}
                            disabled={isExtracting || !url.trim()}
                            className="flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-[0_0_16px_var(--glow)] transition hover:-translate-y-0.5 disabled:opacity-50 disabled:hover:translate-y-0 shrink-0 whitespace-nowrap"
                        >
                            {isExtracting ? <Loader2 className="size-4 animate-spin text-accent" /> : <Link2 className="size-4" />}
                            <span>{isExtracting ? tSource('extractingBtn') : tSource('extractBtn')}</span>
                        </button>
                    </div>

                    {/* Trạng thái Loading chi tiết kèm Progress Bar */}
                    {isExtracting && (
                        <div className="rounded-xl border border-primary/30 bg-primary/10 p-3 animate-in fade-in duration-200">
                            <div className="flex items-center gap-2.5 text-xs font-medium text-primary">
                                <Loader2 className="size-4 animate-spin shrink-0 text-accent" />
                                <span>{tSource('extractingWait')}</span>
                            </div>
                            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-primary/20">
                                <div className="h-full w-2/3 animate-[pulse_1.2s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-primary to-accent" />
                            </div>
                        </div>
                    )}

                    {/* Thông báo lỗi / hướng dẫn dán lời bài hát */}
                    {extractError && !isExtracting && (
                        <div className="flex flex-col gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive animate-in fade-in duration-200">
                            <div className="flex items-start gap-2">
                                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                                <p className="leading-relaxed">{extractError}</p>
                            </div>
                            <div className="pl-6">
                                <button
                                    type="button"
                                    onClick={switchToManualPaste}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-background/80 px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-background transition"
                                >
                                    <FileText className="size-3" />
                                    {tSource('switchToPaste')}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Source title hint */}
                    {sourceTitle && !isExtracting && (
                        <p className="flex items-center gap-1.5 text-xs text-accent">
                            <Link2 className="size-3" />
                            {tSource('extractedFrom', { title: sourceTitle })}
                        </p>
                    )}

                    {/* Ghi chú hướng dẫn hỗ trợ nền tảng */}
                    <div className="flex items-start gap-1.5 text-[11px] text-muted-foreground pt-0.5">
                        <Info className="size-3.5 shrink-0 mt-0.5 text-muted-foreground/80" />
                        <p>{tSource('supportedPlatformsHint')}</p>
                    </div>
                </div>
            )}

            {/* Upload File Panel */}
            {mode === 'upload' && (
                <div className="mb-4 space-y-3">
                    {/* Hidden file input */}
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".mp4,.mov,.webm,.mkv,.avi,.mp3,.wav,.m4a,.aac,.flac,.ogg,.pdf,.docx,.txt"
                        className="hidden"
                        onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) validateAndSetFile(file);
                            e.target.value = '';
                        }}
                    />

                    {!selectedFile ? (
                        /* Drag and Drop Zone */
                        <div
                            onDragOver={(e) => {
                                e.preventDefault();
                                setIsDragging(true);
                            }}
                            onDragLeave={() => setIsDragging(false)}
                            onDrop={(e) => {
                                e.preventDefault();
                                setIsDragging(false);
                                const file = e.dataTransfer.files?.[0];
                                if (file) validateAndSetFile(file);
                            }}
                            onClick={() => fileInputRef.current?.click()}
                            className={`group relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-all ${
                                isDragging
                                    ? 'border-primary bg-primary/10 scale-[1.01]'
                                    : 'border-border/70 hover:border-primary/60 hover:bg-muted/40 bg-card/40'
                            }`}
                        >
                            <div className="size-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
                                <UploadCloud className="size-6" />
                            </div>
                            <p className="text-sm font-semibold text-foreground mb-1">
                                {tSource('dragDropPrompt')}
                                <span className="text-primary underline">{tSource('chooseFromDevice')}</span>
                            </p>
                            <p className="text-xs text-muted-foreground max-w-md leading-relaxed">
                                {tSource('uploadHint')}
                            </p>
                        </div>
                    ) : (
                        /* Selected File Card */
                        <div className="rounded-2xl border border-border bg-card/60 p-4 space-y-3">
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="size-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                                        {getFileType(selectedFile.name) === 'video' ? (
                                            <Film className="size-5" />
                                        ) : getFileType(selectedFile.name) === 'audio' ? (
                                            <Music className="size-5" />
                                        ) : (
                                            <FileText className="size-5" />
                                        )}
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-sm font-medium text-foreground truncate">{selectedFile.name}</p>
                                        <p className="text-xs text-muted-foreground">
                                            {formatFileSize(selectedFile.size)} · {
                                                getFileType(selectedFile.name) === 'video'
                                                    ? 'Video (Whisper VAD)'
                                                    : getFileType(selectedFile.name) === 'audio'
                                                    ? 'Audio (Whisper VAD)'
                                                    : 'Document'
                                            }
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSelectedFile(null);
                                            setUploadError('');
                                        }}
                                        disabled={isUploading}
                                        className="size-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition"
                                        title="Cancel"
                                    >
                                        <X className="size-4" />
                                    </button>
                                </div>
                            </div>

                            {/* Action Button */}
                            <div className="flex items-center gap-3 pt-1">
                                <button
                                    type="button"
                                    onClick={handleUploadProcess}
                                    disabled={isUploading}
                                    className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-[0_0_16px_var(--glow)] transition hover:-translate-y-0.5 disabled:opacity-50 disabled:hover:translate-y-0"
                                >
                                    {isUploading ? (
                                        <>
                                            <Loader2 className="size-4 animate-spin text-accent" />
                                            <span>{tSource('processingFile')}</span>
                                        </>
                                    ) : (
                                        <>
                                            <FileUp className="size-4" />
                                            <span>{tSource('extractFileBtn')}</span>
                                        </>
                                    )}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={isUploading}
                                    className="px-3.5 py-2.5 text-xs font-medium rounded-xl border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition"
                                >
                                    {tSource('changeFile')}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Loading State with Progress Bar */}
                    {isUploading && (
                        <div className="rounded-xl border border-primary/30 bg-primary/10 p-3 animate-in fade-in duration-200">
                            <div className="flex items-center gap-2.5 text-xs font-medium text-primary">
                                <Loader2 className="size-4 animate-spin shrink-0 text-accent" />
                                <span>{tSource('extractingWait')}</span>
                            </div>
                            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-primary/20">
                                <div className="h-full w-2/3 animate-[pulse_1.2s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-primary to-accent" />
                            </div>
                        </div>
                    )}

                    {/* Error Alert */}
                    {uploadError && !isUploading && (
                        <div className="flex flex-col gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive animate-in fade-in duration-200">
                            <div className="flex items-start gap-2">
                                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                                <p className="leading-relaxed">{uploadError}</p>
                            </div>
                            <div className="pl-6">
                                <button
                                    type="button"
                                    onClick={switchToManualPaste}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-background/80 px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-background transition"
                                >
                                    <FileText className="size-3" />
                                    {tSource('switchToPaste')}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Info Tips */}
                    <div className="flex items-start gap-1.5 text-[11px] text-muted-foreground pt-0.5">
                        <Info className="size-3.5 shrink-0 mt-0.5 text-muted-foreground/80" />
                        <p>{tSource('supportedPlatformsHint')}</p>
                    </div>
                </div>
            )}

            {/* Banner cảnh báo khi requires_user_review = true */}
            {showReviewBanner && (
                <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    <span>{tSource('reviewRequiredBanner')}</span>
                </div>
            )}

            {/* G.2: Thanh điều hướng & tô sáng các dòng bị gắn cờ từ 422 LYRICS_UNRELIABLE */}
            {flaggedLines && flaggedLines.length > 0 && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/50 bg-amber-500/15 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                    <div className="flex items-center gap-2">
                        <AlertCircle className="size-4 shrink-0" />
                        <span>{tSource('flaggedLinesSummary', { count: flaggedLines.length })}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            const list = flaggedLines;
                            if (!list || list.length === 0) return;
                            const nextIdx = flaggedNav.count === list.length ? (flaggedNav.idx + 1) % list.length : 0;
                            setFlaggedNav({ count: list.length, idx: nextIdx });
                            const target = list[nextIdx];
                            const rawLines = lyrics.split('\n');
                            let offset = 0;
                            let matchIdx = target.lineNo - 1;
                            if (matchIdx < 0 || matchIdx >= rawLines.length) {
                                const found = rawLines.findIndex((l) => l.trim() === target.text.trim());
                                if (found >= 0) matchIdx = found;
                            }
                            if (matchIdx >= 0 && matchIdx < rawLines.length) {
                                for (let i = 0; i < matchIdx; i++) {
                                    offset += rawLines[i].length + 1;
                                }
                                const len = rawLines[matchIdx].length;
                                requestAnimationFrame(() => {
                                    const ta = textareaRef.current;
                                    if (!ta) return;
                                    ta.focus();
                                    ta.setSelectionRange(offset, offset + len);
                                    const approxLineHeight = 28;
                                    ta.scrollTop = Math.max(0, matchIdx * approxLineHeight - 80);
                                    if (backdropRef.current) {
                                        backdropRef.current.scrollTop = ta.scrollTop;
                                    }
                                });
                            }
                        }}
                        className="rounded-lg border border-amber-600/40 bg-background/80 px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-background transition"
                    >
                        {tSource('jumpNextFlaggedLine')} ({(flaggedNav.count === flaggedLines.length ? flaggedNav.idx : 0) + 1}/{flaggedLines.length})
                    </button>
                </div>
            )}

            {/* Textarea (kèm lớp nền tô sáng dòng nghi ngờ khi có flaggedLines) */}
            <div className="relative">
                {flaggedLines && flaggedLines.length > 0 && (
                    <div
                        ref={backdropRef}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl p-4 pb-10 text-sm leading-7 whitespace-pre-wrap break-words text-transparent"
                    >
                        {lyrics.split('\n').map((line, idx) => {
                            const isFlagged = flaggedLines.some(
                                (f) => f.lineNo === idx + 1 || (line.trim().length > 0 && f.text.trim() === line.trim())
                            );
                            return (
                                <div
                                    key={idx}
                                    className={isFlagged ? 'bg-amber-400/25 rounded-xs' : undefined}
                                >
                                    {line || ' '}
                                </div>
                            );
                        })}
                    </div>
                )}
                <textarea
                    ref={textareaRef}
                    value={lyrics}
                    onScroll={(e) => {
                        if (backdropRef.current) {
                            backdropRef.current.scrollTop = e.currentTarget.scrollTop;
                        }
                    }}
                    onChange={(e) => {
                        setInternalRequiresReview(false);
                        onManualEdit?.();
                        onLyricsChange(e.target.value.slice(0, maxLength));
                    }}
                    placeholder={
                        mode === 'url' && !lyrics
                            ? tSource('youtubePlaceholder')
                            : mode === 'upload' && !lyrics
                            ? tSource('uploadPrompt')
                            : tSource('pastePlaceholder')
                    }
                    className={`relative z-10 min-h-56 w-full resize-none rounded-2xl border border-input p-4 pb-10 text-sm leading-7 text-foreground outline-none transition placeholder:text-muted-foreground/60 focus:border-accent focus:ring-2 focus:ring-accent/20 ${
                        flaggedLines && flaggedLines.length > 0 ? 'bg-transparent' : 'bg-background'
                    }`}
                />
                <span
                    className={`absolute bottom-3 right-3 font-mono text-xs px-2 py-0.5 rounded-md bg-background/85 backdrop-blur-xs border transition-colors ${
                        lyrics.length >= (maxLength - 200)
                            ? 'border-destructive/40 text-destructive font-semibold'
                            : lyrics.length >= 2500
                            ? 'border-amber-500/40 text-amber-500 font-medium'
                            : 'border-border/50 text-muted-foreground'
                    }`}
                >
                    {lyrics.length}/{maxLength}
                </span>
            </div>
        </div>
    );
}

