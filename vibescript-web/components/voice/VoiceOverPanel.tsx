'use client';

import { useEffect, useState, useMemo, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import { Loader2, Volume2, Crown, Download, AlertCircle, ChevronLeft, ChevronRight, Check, Mic, Play, Sparkles } from 'lucide-react';
import { useVoiceOver } from '@/hooks/useVoiceOver';
import { usePlayer } from '@/ui/PlayerContext';
import { saveAudioRecord } from '@/hooks/useAudioHistory';

interface VoiceOverPanelProps {
    scriptText:    string;
    /** Tên hiển thị trên PlayerBar. Mặc định: "Voice-Over · FARNESE.AI" */
    scriptTitle?:  string;
    onAudioReady?: (audioUrl: string | null, duration?: string | null) => void;
    onDurationReady?: (duration: string | null) => void;
}

interface VoiceMetadata {
    gender: 'female' | 'male';
    description: string;
    gradient: string;
}

const VOICE_PRESETS: Record<string, VoiceMetadata> = {
    rachel: {
        gender: 'female',
        description: 'Nữ · Trung tính, tự nhiên & truyền cảm',
        gradient: 'from-pink-500/20 to-rose-500/30 text-rose-400 border-rose-500/30',
    },
    adam: {
        gender: 'male',
        description: 'Nam · Trầm ấm, sâu lắng & đĩnh đạc',
        gradient: 'from-blue-500/20 to-indigo-500/30 text-blue-400 border-blue-500/30',
    },
    bella: {
        gender: 'female',
        description: 'Nữ · Dịu dàng, nhẹ nhàng & ấm áp',
        gradient: 'from-fuchsia-500/20 to-pink-500/30 text-fuchsia-400 border-fuchsia-500/30',
    },
    sam: {
        gender: 'male',
        description: 'Nam · Tự tin, rõ ràng & thuyết minh',
        gradient: 'from-amber-500/20 to-orange-500/30 text-amber-400 border-amber-500/30',
    },
    antoni: {
        gender: 'male',
        description: 'Nam · Trẻ trung, năng động & hiện đại',
        gradient: 'from-emerald-500/20 to-teal-500/30 text-emerald-400 border-emerald-500/30',
    },
    arnold: {
        gender: 'male',
        description: 'Nam · Mạnh mẽ, dứt khoát & uy lực',
        gradient: 'from-cyan-500/20 to-blue-500/30 text-cyan-400 border-cyan-500/30',
    },
    domi: {
        gender: 'female',
        description: 'Nữ · Tươi sáng, duyên dáng & cuốn hút',
        gradient: 'from-purple-500/20 to-pink-500/30 text-purple-400 border-purple-500/30',
    },
    elli: {
        gender: 'female',
        description: 'Nữ · Trong trẻo, thanh lịch & kể chuyện',
        gradient: 'from-violet-500/20 to-indigo-500/30 text-violet-400 border-violet-500/30',
    },
    josh: {
        gender: 'male',
        description: 'Nam · Trầm ấm, tự sự & giàu cảm xúc',
        gradient: 'from-sky-500/20 to-blue-500/30 text-sky-400 border-sky-500/30',
    },
    charlotte: {
        gender: 'female',
        description: 'Nữ · Thanh lịch, sang trọng & điềm tĩnh',
        gradient: 'from-rose-500/20 to-pink-500/30 text-rose-300 border-rose-500/30',
    },
    clyde: {
        gender: 'male',
        description: 'Nam · Phong trần, trầm khàn & cá tính',
        gradient: 'from-amber-600/20 to-yellow-600/30 text-amber-400 border-amber-500/30',
    },
    dave: {
        gender: 'male',
        description: 'Nam · Trực diện, đĩnh đạc & thuyết trình',
        gradient: 'from-blue-600/20 to-cyan-600/30 text-blue-300 border-blue-500/30',
    },
    fin: {
        gender: 'male',
        description: 'Nam · Dày dặn kinh nghiệm & tin cậy',
        gradient: 'from-teal-500/20 to-emerald-500/30 text-teal-300 border-teal-500/30',
    },
    freya: {
        gender: 'female',
        description: 'Nữ · Biểu cảm, sinh động & điện ảnh',
        gradient: 'from-pink-500/20 to-purple-500/30 text-pink-300 border-pink-500/30',
    },
    giggle: {
        gender: 'female',
        description: 'Nữ · Vui vẻ, hoạt bát & thân thiện',
        gradient: 'from-yellow-500/20 to-amber-500/30 text-yellow-300 border-yellow-500/30',
    },
    glinda: {
        gender: 'female',
        description: 'Nữ · Ấm áp, cổ tích & truyền cảm hứng',
        gradient: 'from-violet-500/20 to-fuchsia-500/30 text-violet-300 border-violet-500/30',
    },
    grace: {
        gender: 'female',
        description: 'Nữ · Dịu êm, thư thái & podcast',
        gradient: 'from-rose-500/20 to-orange-500/30 text-rose-300 border-rose-500/30',
    },
};

function getVoiceMetadata(cleanName: string, rawName: string): VoiceMetadata {
    const key = cleanName.toLowerCase().trim();
    if (VOICE_PRESETS[key]) {
        return VOICE_PRESETS[key];
    }

    // Nếu tên gốc có chứa thông tin trong ngoặc
    const parenMatch = rawName.match(/\((.*?)\)/);
    if (parenMatch && parenMatch[1]) {
        const desc = parenMatch[1].trim();
        const isFemale = desc.toLowerCase().includes('nữ') || desc.toLowerCase().includes('female');
        return {
            gender: isFemale ? 'female' : 'male',
            description: desc,
            gradient: isFemale
                ? 'from-pink-500/20 to-rose-500/30 text-rose-400 border-rose-500/30'
                : 'from-blue-500/20 to-indigo-500/30 text-blue-400 border-blue-500/30',
        };
    }

    // Dự đoán theo tên
    const femaleNames = ['alice', 'emily', 'lily', 'sarah', 'mary', 'jessica', 'clara', 'sophie', 'anna', 'laura', 'mia', 'emma', 'hannah'];
    const isFemale = femaleNames.some(fn => key.includes(fn));

    return {
        gender: isFemale ? 'female' : 'male',
        description: isFemale ? 'Nữ · Giọng đọc AI tự nhiên' : 'Nam · Giọng đọc AI tự nhiên',
        gradient: isFemale
            ? 'from-pink-500/20 to-rose-500/30 text-rose-400 border-rose-500/30'
            : 'from-blue-500/20 to-indigo-500/30 text-blue-400 border-blue-500/30',
    };
}

function VoiceAvatar({ name, isSelected }: { name: string; isSelected: boolean }) {
    const meta = getVoiceMetadata(name, name);
    const initial = name.trim().charAt(0).toUpperCase();
    const [imgError, setImgError] = useState(false);
    // Sử dụng avatar bottts đồng bộ từ Dicebear
    const dicebearUrl = `https://api.dicebear.com/7.x/bottts-neutral/svg?seed=${encodeURIComponent(name)}&size=44`;

    return (
        <div className={`relative flex size-11 shrink-0 items-center justify-center rounded-full border shadow-xs overflow-hidden transition-all duration-200 ${
            isSelected
                ? 'border-primary ring-2 ring-primary/40 shadow-[0_0_12px_var(--glow)]'
                : 'border-border/80 bg-secondary/80'
        }`}>
            {!imgError ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                    src={dicebearUrl}
                    alt={name}
                    className="size-full object-cover transition-transform duration-200 group-hover:scale-105"
                    onError={() => setImgError(true)}
                    loading="lazy"
                />
            ) : (
                <div className={`flex size-full items-center justify-center bg-gradient-to-br font-bold text-sm font-mono ${meta.gradient}`}>
                    {initial}
                </div>
            )}
        </div>
    );
}

export function VoiceOverPanel({ scriptText, scriptTitle, onAudioReady, onDurationReady }: VoiceOverPanelProps) {
    const tVoice = useTranslations('VoiceOver');
    const {
        voices,
        selectedVoiceId,
        setSelectedVoiceId,
        audioUrl,
        duration,
        isSynthesizing,
        error,
        generateVoiceOver,
    } = useVoiceOver();

    const { loadTrack } = usePlayer();
    const { data: session } = useSession();
    const token = session?.accessToken;
    const lastSavedUrlRef = useRef<string | null>(null);

    const trackTitle = scriptTitle ?? 'Voice-Over · FARNESE.AI';

    /* ── Khi audioUrl xuất hiện/thay đổi → nạp vào PlayerBar & lưu lịch sử & callback ── */
    useEffect(() => {
        if (audioUrl) {
            loadTrack({ title: trackTitle, audioUrl });
            if (lastSavedUrlRef.current !== audioUrl) {
                lastSavedUrlRef.current = audioUrl;
                saveAudioRecord({
                    fileName: trackTitle,
                    duration: duration || '',
                    audioUrl,
                }, token);
            }
        }
        onAudioReady?.(audioUrl, duration);
        onDurationReady?.(duration);
        // loadTrack là stable callback (useCallback), trackTitle ít thay đổi
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [audioUrl, duration, onAudioReady, onDurationReady, token, trackTitle]);

    /* ── Download MP3 ────────────────────────────────────────── */
    function handleDownload() {
        if (!audioUrl) return;
        const a = document.createElement('a');
        a.href = audioUrl;
        a.download = `${trackTitle.replace(/[^a-zA-Z0-9\-_\s]/g, '').trim().replace(/\s+/g, '-')}.mp3`;
        a.click();
    }

    /* ── Phân trang danh sách giọng đọc (5 giọng/trang) ── */
    const [currentPage, setCurrentPage] = useState<number>(1);
    const itemsPerPage = 5;

    const totalPages = Math.max(1, Math.ceil(voices.length / itemsPerPage));

    // Đảm bảo currentPage luôn nằm trong giới hạn hợp lệ nếu danh sách thay đổi
    useEffect(() => {
        if (currentPage > totalPages) {
            setCurrentPage(totalPages);
        }
    }, [totalPages, currentPage]);

    const startIndex = (currentPage - 1) * itemsPerPage;
    const currentVoices = useMemo(() => {
        return voices.slice(startIndex, startIndex + itemsPerPage);
    }, [voices, startIndex, itemsPerPage]);

    return (
        <div className="mt-6 rounded-2xl border border-border bg-card/50 p-5 transition-all">
            {/* Header */}
            <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <Volume2 className="size-4 text-accent" />
                    <h3 className="text-sm font-medium text-foreground">{tVoice('title')}</h3>
                </div>
                {voices.length > 0 && (
                    <span className="font-mono text-[0.6875rem] text-muted-foreground/70">
                        {tVoice('voiceCount', { count: voices.length })}
                    </span>
                )}
            </div>

            {/* Voice list: [Avatar] [Tên + Mô tả] [Radio button] */}
            <div className="mb-3 grid gap-2.5">
                {voices.length === 0 ? (
                    <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
                        <Loader2 className="size-4 animate-spin text-primary" />
                        <span>{tVoice('loadingVoices')}</span>
                    </div>
                ) : (
                    currentVoices.map((voice) => {
                        const isSelected = selectedVoiceId === voice.voiceId;
                        // Tách tên thuần (loại bỏ phần mô tả trong ngoặc đơn nếu có)
                        const cleanName = voice.name.includes('(')
                            ? voice.name.split('(')[0].trim()
                            : voice.name;
                        const meta = getVoiceMetadata(cleanName, voice.name);
                        const voiceKey = `voices.${cleanName.toLowerCase()}`;
                        let voiceDesc = meta.description;
                        try {
                            if (tVoice.has(voiceKey)) {
                                voiceDesc = tVoice(voiceKey);
                            } else {
                                voiceDesc = meta.gender === 'female'
                                    ? `${tVoice('female')} · AI Voice`
                                    : `${tVoice('male')} · AI Voice`;
                            }
                        } catch {
                            // fallback
                        }

                        return (
                            <label
                                key={voice.voiceId}
                                className={`group flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3 transition-all duration-200 ${
                                    isSelected
                                        ? 'border-primary bg-primary/10 ring-1 ring-primary/40 shadow-sm shadow-primary/10'
                                        : 'border-border/80 bg-card/60 hover:border-primary/40 hover:bg-muted/40'
                                }`}
                            >
                                {/* 1. Avatar tròn bên trái */}
                                <VoiceAvatar name={cleanName} isSelected={isSelected} />

                                {/* 2. Tên + Mô tả ngắn */}
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                        <span className={`text-sm font-semibold truncate transition-colors ${
                                            isSelected ? 'text-primary' : 'text-foreground'
                                        }`}>
                                            {cleanName}
                                        </span>
                                        {voice.isPremium && (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 text-[0.625rem] font-medium text-amber-500 shrink-0">
                                                <Crown className="size-2.5" /> Premium
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                                        {voiceDesc}
                                    </p>
                                </div>

                                {/* 3. Radio button bên phải */}
                                <div className="shrink-0 pl-1">
                                    <div className={`flex size-5 items-center justify-center rounded-full border transition-all duration-200 ${
                                        isSelected
                                            ? 'border-primary bg-primary text-primary-foreground shadow-[0_0_8px_var(--glow)]'
                                            : 'border-muted-foreground/40 bg-background group-hover:border-primary/60'
                                    }`}>
                                        {isSelected && (
                                            <div className="size-2 rounded-full bg-white shadow-xs" />
                                        )}
                                    </div>
                                    <input
                                        type="radio"
                                        name="voice"
                                        value={voice.voiceId}
                                        checked={isSelected}
                                        onChange={() => setSelectedVoiceId(voice.voiceId)}
                                        className="sr-only"
                                    />
                                </div>
                            </label>
                        );
                    })
                )}
            </div>

            {/* Pagination Controls (5 giọng/trang) */}
            {totalPages > 1 && (
                <div className="mb-4 flex items-center justify-between border-t border-border/60 pt-3 text-xs">
                    <button
                        type="button"
                        onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                        disabled={currentPage <= 1}
                        className="flex items-center gap-1 rounded-lg border border-border/70 bg-background px-2.5 py-1.5 font-medium text-muted-foreground transition hover:border-primary hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border/70 disabled:hover:text-muted-foreground"
                    >
                        <ChevronLeft className="size-3.5" />
                        <span>{tVoice('prevPage')}</span>
                    </button>

                    <div className="flex items-center gap-1.5 font-mono text-[0.6875rem] text-muted-foreground">
                        <span>{tVoice('pageInfo', { current: currentPage, total: totalPages })}</span>
                    </div>

                    <button
                        type="button"
                        onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                        disabled={currentPage >= totalPages}
                        className="flex items-center gap-1 rounded-lg border border-border/70 bg-background px-2.5 py-1.5 font-medium text-muted-foreground transition hover:border-primary hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border/70 disabled:hover:text-muted-foreground"
                    >
                        <span>{tVoice('nextPage')}</span>
                        <ChevronRight className="size-3.5" />
                    </button>
                </div>
            )}

            {/* Error */}
            {error && (
                <div className="mb-3 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5">
                    <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                    <p className="text-xs leading-5 text-destructive">{error}</p>
                </div>
            )}

            {/* Primary CTA Button: Tạo Voice-Over */}
            <button
                type="button"
                onClick={() => generateVoiceOver(scriptText)}
                disabled={!scriptText || isSynthesizing || voices.length === 0}
                className={`group relative flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-primary via-primary/95 to-accent py-3.5 sm:py-4 px-6 text-sm sm:text-base font-bold text-primary-foreground shadow-[0_0_25px_var(--glow)] transition-all duration-300 ${
                    isSynthesizing
                        ? 'opacity-80 cursor-wait'
                        : 'hover:scale-[1.01] hover:brightness-110 hover:shadow-[0_0_35px_var(--glow)] active:scale-[0.99]'
                } disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100 disabled:hover:brightness-100 disabled:hover:shadow-none`}
            >
                {isSynthesizing ? (
                    <>
                        <Loader2 className="size-5 animate-spin" />
                        <span>{tVoice('generatingBtn')}</span>
                    </>
                ) : (
                    <>
                        <Mic className="size-5 transition-transform duration-200 group-hover:scale-110" />
                        <span>{tVoice('generateBtn')}</span>
                    </>
                )}
            </button>

            {/* Hint text dưới nút */}
            <p className="mt-2.5 text-center text-xs text-muted-foreground">
                {tVoice('generateHint')}
            </p>

            {/* Inline audio preview & duration display */}
            {audioUrl && (
                <div className="mt-4 space-y-2.5">
                    <audio controls src={audioUrl} className="w-full rounded-xl">
                        Your browser does not support audio playback.
                    </audio>

                    {duration && (
                        <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2 text-xs text-foreground shadow-xs animate-in fade-in duration-200">
                            <span className="text-sm">⏱️</span>
                            <span className="font-medium text-foreground/90">{tVoice('durationLabel')}</span>
                            <span className="rounded-md border border-primary/40 bg-primary/15 px-2 py-0.5 font-mono text-xs font-bold text-primary">
                                {duration}
                            </span>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
