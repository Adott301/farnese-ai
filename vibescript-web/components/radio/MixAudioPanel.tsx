'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import {
    Disc3, Loader2, Crown, Sparkles, Check,
    AlertCircle, X, Music2, Mic2, HelpCircle, UserCheck, LogIn, ShieldCheck,
    Video, Film, Play, Layers, Captions, Download, Eye
} from 'lucide-react';
import type { MusicTrackDto } from '@/components/shared/MusicLibraryPicker';
import type { VideoItemDto } from '@/components/shared/VideoSelector';
import { saveAudioRecord } from '@/hooks/useAudioHistory';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
const MAX_FREE_DOWNLOADS = 2;

function getStoredDownloadCount(): number {
    if (typeof window === 'undefined') return 0;
    try {
        const val = localStorage.getItem('download_count');
        return val ? parseInt(val, 10) || 0 : 0;
    } catch {
        return 0;
    }
}

function setStoredDownloadCount(count: number): void {
    if (typeof window === 'undefined') return;
    try {
        localStorage.setItem('download_count', count.toString());
    } catch {
        // ignore
    }
}

interface MixAudioPanelProps {
    selectedMusic?: MusicTrackDto | null;
    selectedMusics?: MusicTrackDto[];
    voiceAudioUrl: string | null;
    musicVolume: number;
    selectedVideos?: VideoItemDto[];
    selectedVideo?: VideoItemDto | null;
    onMixSuccess?: () => void;
    highlightVideoSection?: boolean;
}

/**
 * Chuyển đổi blob URL sang chuỗi Base64
 */
async function blobUrlToBase64(blobUrl: string): Promise<string> {
    const res = await fetch(blobUrl);
    const blob = await res.blob();
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
            const dataUrl = reader.result as string;
            resolve(dataUrl);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}

export function MixAudioPanel({
    selectedMusic,
    selectedMusics: externalSelectedMusics,
    voiceAudioUrl,
    musicVolume,
    selectedVideos,
    selectedVideo,
    onMixSuccess,
    highlightVideoSection,
}: MixAudioPanelProps) {
    const tMix = useTranslations('MixAudio');
    const effectiveSelectedMusics: MusicTrackDto[] =
        externalSelectedMusics && externalSelectedMusics.length > 0
            ? externalSelectedMusics
            : (selectedMusic ? [selectedMusic] : []);

    const effectiveSelectedVideos = selectedVideos && selectedVideos.length > 0
        ? selectedVideos
        : (selectedVideo ? [selectedVideo] : []);
    const totalTimelineDuration = effectiveSelectedVideos.reduce((sum, v) => sum + (v.duration || 0), 0);

    const [isMixing, setIsMixing] = useState(false);
    const [isGeneratingWav, setIsGeneratingWav] = useState(false);
    const [isRenderingVideo, setIsRenderingVideo] = useState(false);
    const [demoAudioUrl, setDemoAudioUrl] = useState<string | null>(null);
    const [renderedVideoUrl, setRenderedVideoUrl] = useState<string | null>(null);
    const [mixSuccess, setMixSuccess] = useState<string | null>(null);
    const [mixError, setMixError] = useState<string | null>(null);
    const [enableSubtitles, setEnableSubtitles] = useState<boolean>(false);

    // Quản lý trạng thái đăng nhập người dùng & Modal nâng cấp Freemium
    const [isLoggedIn, setIsLoggedIn] = useState(false);
    const [isPremiumUser, setIsPremiumUser] = useState(false);
    const [downloadCount, setDownloadCount] = useState<number>(0);
    const [showUpgradeModal, setShowUpgradeModal] = useState(false);
    const [showAuthModal, setShowAuthModal] = useState(false);

    // Kiểm tra trạng thái đăng nhập & số lượt tải từ localStorage khi mount
    useEffect(() => {
        if (typeof window !== 'undefined') {
            const user = localStorage.getItem('vibescript_user');
            if (user) {
                setIsLoggedIn(true);
                try {
                    const parsed = JSON.parse(user);
                    if (parsed.plan === 'premium') {
                        setIsPremiumUser(true);
                    }
                } catch {
                    // ignore
                }
            }
            setDownloadCount(getStoredDownloadCount());
        }
    }, []);

    // Kiểm tra quyền tải file (Miễn phí tối đa 2 lần, Premium không giới hạn)
    function canDownload(): boolean {
        if (isPremiumUser) return true;
        const current = getStoredDownloadCount();
        return current < MAX_FREE_DOWNLOADS;
    }

    // Ghi nhận tải thành công & tăng bộ đếm download_count
    function handleDownloadSuccess(fileLabel: string) {
        if (!isPremiumUser) {
            const current = getStoredDownloadCount();
            const next = current + 1;
            setStoredDownloadCount(next);
            setDownloadCount(next);
            setMixSuccess(tMix('downloadSuccessDemo', { current: next, max: MAX_FREE_DOWNLOADS, file: fileLabel }));
        } else {
            setMixSuccess(tMix('downloadSuccessPremium', { file: fileLabel }));
        }
        setTimeout(() => setMixSuccess(null), 7000);
    }

    // Reset demo cũ khi người dùng đổi bài nhạc hoặc tạo lại giọng đọc mới
    const musicFingerprint = effectiveSelectedMusics.map((m) => `${m.id}_${m.startTime}_${m.endTime}`).join(',');
    useEffect(() => {
        if (demoAudioUrl) {
            URL.revokeObjectURL(demoAudioUrl);
            setDemoAudioUrl(null);
        }
        setMixSuccess(null);
        setMixError(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [musicFingerprint, voiceAudioUrl]);

    const hasVoice = Boolean(voiceAudioUrl);
    const hasMusic = effectiveSelectedMusics.length > 0;
    const isReadyToMix = hasVoice && hasMusic;

    /* ── Tạo bản Demo MP3 để nghe thử trực tiếp trên web (Xem trước Miễn phí không giới hạn) ── */
    async function handleMixDemo() {
        if (!isReadyToMix || effectiveSelectedMusics.length === 0 || !voiceAudioUrl) return;

        setMixError(null);
        setMixSuccess(null);
        setIsMixing(true);

        try {
            const voiceBase64 = await blobUrlToBase64(voiceAudioUrl);

            const payload = {
                voiceOverBase64: voiceBase64,
                musics: effectiveSelectedMusics,
                musicPath: effectiveSelectedMusics[0]?.audioUrl || effectiveSelectedMusics[0]?.url,
                isPremium: false, // Tạo bản nghe thử
                musicVolume: typeof musicVolume === 'number' ? musicVolume : 0.25,
            };

            const res = await fetch(`${API_BASE}/api/audio/mix`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });

            if (!res.ok) {
                const errText = await res.text();
                throw new Error(errText || `Lỗi máy chủ (${res.status}) khi xử lý âm thanh nghe thử.`);
            }

            const blob = await res.blob();

            if (demoAudioUrl) {
                URL.revokeObjectURL(demoAudioUrl);
            }

            const downloadUrl = URL.createObjectURL(blob);
            setDemoAudioUrl(downloadUrl);
            saveAudioRecord({
                fileName: 'Bản Mix Podcast · FARNESE.AI',
                duration: '',
                audioUrl: downloadUrl,
            });
            setMixSuccess(tMix('mixReadySuccess'));
            onMixSuccess?.();
        } catch (err) {
            console.error('[handleMixDemo error]', err);
            const msg = err instanceof Error ? err.message : tMix('mixErrorGeneric');
            setMixError(msg);
        } finally {
            setIsMixing(false);
        }
    }

    /* ── Tải xuống file MP3 Demo (Giới hạn tối đa 2 lần tải) ───── */
    function handleDownloadDemoMp3() {
        if (!demoAudioUrl) return;

        if (!canDownload()) {
            setShowUpgradeModal(true);
            return;
        }

        try {
            const a = document.createElement('a');
            a.href = demoAudioUrl;
            a.download = `Farnese_Podcast_${Date.now()}_Demo.mp3`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);

            handleDownloadSuccess('MP3 Demo');
        } catch (err) {
            console.error('[handleDownloadDemoMp3 error]', err);
            setMixError('Đã có lỗi khi tải file MP3 Demo.');
        }
    }

    /* ── Xử lý khi nhấn nút Tải bản Premium (WAV) ─────────────── */
    function handlePremiumButtonClick() {
        if (!canDownload()) {
            setShowUpgradeModal(true);
            return;
        }
        handleDownloadPremiumWav();
    }

    /* ── Nâng cấp nhanh lên gói Premium từ Modal ──────────────── */
    function handleQuickUpgrade() {
        if (typeof window !== 'undefined') {
            localStorage.setItem('vibescript_user', JSON.stringify({
                id: 'usr_' + Date.now(),
                email: 'member@farnese.ai',
                plan: 'premium',
                authenticatedAt: new Date().toISOString()
            }));
        }
        setIsLoggedIn(true);
        setIsPremiumUser(true);
        setShowUpgradeModal(false);
        setShowAuthModal(false);
        setMixSuccess(tMix('upgradeSuccess'));
        setTimeout(() => setMixSuccess(null), 6000);
    }

    /* ── Tải bản Premium WAV chất lượng cao ──────────────────── */
    async function handleDownloadPremiumWav() {
        if (effectiveSelectedMusics.length === 0 || !voiceAudioUrl) return;

        setMixError(null);
        setIsGeneratingWav(true);

        try {
            const voiceBase64 = await blobUrlToBase64(voiceAudioUrl);

            // Gửi IsPremium = true để Backend xuất định dạng WAV 16-bit PCM không nén
            const payload = {
                voiceOverBase64: voiceBase64,
                musics: effectiveSelectedMusics,
                musicPath: effectiveSelectedMusics[0]?.audioUrl || effectiveSelectedMusics[0]?.url,
                isPremium: true,
                musicVolume: typeof musicVolume === 'number' ? musicVolume : 0.25,
            };

            const res = await fetch(`${API_BASE}/api/audio/mix`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });

            if (!res.ok) {
                const errText = await res.text();
                throw new Error(errText || `Lỗi máy chủ (${res.status}) khi xuất bản WAV chất lượng cao.`);
            }

            const blob = await res.blob();

            const disposition = res.headers.get('content-disposition');
            let filename = `Farnese_Podcast_${Date.now()}_Premium.wav`;
            if (disposition && disposition.includes('filename=')) {
                const match = disposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
                if (match && match[1]) {
                    filename = match[1].replace(/['"]/g, '').trim();
                }
            }

            const downloadUrl = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = downloadUrl;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(downloadUrl);

            handleDownloadSuccess(`bản WAV Premium (${filename})`);
        } catch (err) {
            console.error('[handleDownloadPremiumWav error]', err);
            const msg = err instanceof Error ? err.message : 'Đã có lỗi khi xuất bản WAV chất lượng cao.';
            setMixError(msg);
        } finally {
            setIsGeneratingWav(false);
        }
    }

    /* ── Render Video MP4 (autoDownload = true: tải xuống, false: chỉ xem trước) ── */
    async function handleRenderVideo(autoDownload: boolean = true) {
        if (effectiveSelectedVideos.length === 0) return;
        if (effectiveSelectedMusics.length === 0 || !voiceAudioUrl) {
            setMixError(tMix('missingVoiceAndMusic'));
            return;
        }

        // Nếu người dùng chọn Tải xuống, kiểm tra hạn mức lượt tải
        if (autoDownload && !canDownload()) {
            setShowUpgradeModal(true);
            return;
        }

        setMixError(null);
        setIsRenderingVideo(true);

        try {
            let audioBase64: string | null = null;
            let voiceBase64: string | null = null;

            if (demoAudioUrl) {
                audioBase64 = await blobUrlToBase64(demoAudioUrl);
            }
            if (voiceAudioUrl) {
                voiceBase64 = await blobUrlToBase64(voiceAudioUrl);
            }

            const payload = {
                videoUrls: effectiveSelectedVideos.map((v) => v.url),
                audioBase64: audioBase64,
                voiceOverBase64: voiceBase64,
                musicPath: effectiveSelectedMusics[0]?.audioUrl || effectiveSelectedMusics[0]?.url,
                musicVolume: typeof musicVolume === 'number' ? musicVolume : 0.25,
                enableSubtitles: enableSubtitles,
            };

            const res = await fetch(`${API_BASE}/api/video/render-timeline`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => null);
                throw new Error(errData?.message || `Lỗi máy chủ (${res.status}) khi render video.`);
            }

            const blob = await res.blob();
            const disposition = res.headers.get('content-disposition');
            let filename = `Farnese_Podcast_${Date.now()}.mp4`;
            if (disposition && disposition.includes('filename=')) {
                const match = disposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
                if (match && match[1]) {
                    filename = match[1].replace(/['"]/g, '').trim();
                }
            }

            if (renderedVideoUrl) {
                URL.revokeObjectURL(renderedVideoUrl);
            }

            const downloadUrl = URL.createObjectURL(blob);
            setRenderedVideoUrl(downloadUrl);

            if (autoDownload) {
                const a = document.createElement('a');
                a.href = downloadUrl;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);

                handleDownloadSuccess(`Video MP4 (${filename})`);
            } else {
                setMixSuccess(tMix('videoReadySuccess'));
                setTimeout(() => setMixSuccess(null), 6000);
            }
        } catch (err) {
            console.error('[handleRenderVideo error]', err);
            const msg = err instanceof Error ? err.message : tMix('videoErrorGeneric');
            setMixError(msg);
        } finally {
            setIsRenderingVideo(false);
        }
    }

    /* ── Tải xuống Video MP4 đã render trước đó ───────────────── */
    function handleDownloadRenderedVideo() {
        if (!renderedVideoUrl) return;

        if (!canDownload()) {
            setShowUpgradeModal(true);
            return;
        }

        try {
            const a = document.createElement('a');
            a.href = renderedVideoUrl;
            a.download = `Farnese_Podcast_${Date.now()}.mp4`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);

            handleDownloadSuccess('Video MP4');
        } catch (err) {
            console.error('[handleDownloadRenderedVideo error]', err);
            setMixError('Đã có lỗi khi tải xuống Video.');
        }
    }

    // Tooltip nhắc nhở nếu chưa đủ điều kiện
    const missingReason = !hasVoice && !hasMusic
        ? tMix('missingVoiceAndMusic')
        : !hasVoice
            ? tMix('missingVoiceOnly')
            : !hasMusic
                ? tMix('missingMusicOnly')
                : '';

    return (
        <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-xl shadow-black/10 transition-all min-w-0">
            {/* Header — White-label hoàn toàn, hiển thị trạng thái lượt tải Freemium */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                    <div className="flex size-7 items-center justify-center rounded-lg bg-primary/20 text-primary">
                        <Disc3 className="size-4" />
                    </div>
                    <div>
                        <h3 className="text-sm font-semibold text-foreground">{tMix('combinePreviewTitle')}</h3>
                        <p className="text-[0.6875rem] text-muted-foreground">{tMix('combinePreviewSubtitle')}</p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    {isPremiumUser ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[0.625rem] font-medium text-emerald-400">
                            <Crown className="size-3" /> {tMix('premiumUnlimited')}
                        </span>
                    ) : (
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[0.625rem] font-medium transition ${
                            downloadCount >= MAX_FREE_DOWNLOADS
                                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                : 'border-primary/30 bg-primary/10 text-primary'
                        }`}>
                            <Download className="size-3" />
                            <span>{tMix('downloadsCount', { current: downloadCount, max: MAX_FREE_DOWNLOADS })}</span>
                        </span>
                    )}
                </div>
            </div>

            {/* Checklist tài nguyên */}
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-border/50 bg-background/50 p-3 text-xs">
                <span className="text-[0.6875rem] font-mono uppercase tracking-wider text-muted-foreground mr-1">{tMix('resourcesLabel')}</span>

                {/* Badge 1: Giọng đọc */}
                <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition ${hasVoice ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-muted text-muted-foreground'
                    }`}>
                    {hasVoice ? <Check className="size-3" /> : <Mic2 className="size-3" />}
                    <span>{hasVoice ? tMix('voiceReady') : tMix('voiceNotReady')}</span>
                </span>

                {/* Badge 2: Nhạc nền */}
                <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition ${hasMusic ? 'bg-primary/10 text-primary border border-primary/20' : 'bg-muted text-muted-foreground'
                    }`}>
                    {hasMusic ? <Check className="size-3" /> : <Music2 className="size-3" />}
                    <span>
                        {hasMusic ? (
                            effectiveSelectedMusics.length === 1
                                ? tMix('musicReadySingle', {
                                    name: effectiveSelectedMusics[0].title || effectiveSelectedMusics[0].name,
                                    percent: Math.round((musicVolume ?? 0.25) * 100)
                                })
                                : tMix('musicReadyMulti', {
                                    count: effectiveSelectedMusics.length,
                                    percent: Math.round((musicVolume ?? 0.25) * 100)
                                })
                        ) : tMix('musicNotSelected')}
                    </span>
                </span>
            </div>

            {/* Danh sách các bài nhạc nền Multi-track đã chọn */}
            {hasMusic && effectiveSelectedMusics.length > 1 && (
                <div className="mb-4 flex flex-wrap items-center gap-1.5 rounded-xl border border-border/50 bg-background/40 p-2.5 text-[0.6875rem]">
                    <span className="font-mono text-[0.625rem] uppercase text-muted-foreground mr-1">{tMix('playbackOrder')}</span>
                    {effectiveSelectedMusics.map((m, idx) => (
                        <span
                            key={m.id}
                            className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-[0.625rem] font-medium text-foreground"
                        >
                            <span className="font-bold text-primary">#{idx + 1}</span>
                            <span className="truncate max-w-36">{m.title || m.name}</span>
                            <span className="font-mono text-[0.5625rem] text-muted-foreground">
                                ({m.startTime ?? idx * 30}s - {m.endTime ?? (idx + 1) * 30}s)
                            </span>
                        </span>
                    ))}
                </div>
            )}

            {/* Thông báo lỗi nếu có */}
            {mixError && (
                <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive animate-in fade-in duration-200">
                    <div className="flex items-center gap-2 min-w-0">
                        <AlertCircle className="size-4 shrink-0" />
                        <span className="truncate">{mixError}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setMixError(null)}
                        className="p-1 hover:text-white"
                        title={tMix('closePlayer')}
                    >
                        <X className="size-3.5" />
                    </button>
                </div>
            )}

            {/* Thông báo thành công nếu có */}
            {mixSuccess && (
                <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-400 animate-in fade-in duration-200">
                    <div className="flex items-center gap-2 min-w-0">
                        <Check className="size-4 shrink-0" />
                        <span className="truncate">{mixSuccess}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setMixSuccess(null)}
                        className="p-1 hover:text-white"
                        title={tMix('closePlayer')}
                    >
                        <X className="size-3.5" />
                    </button>
                </div>
            )}

            {/* Nút phụ: Trộn & Nghe thử Demo (MP3) - Miễn phí không giới hạn */}
            <div className="space-y-3">
                <button
                    type="button"
                    onClick={handleMixDemo}
                    disabled={!isReadyToMix || isMixing || isGeneratingWav}
                    title={missingReason || tMix('mixDemoBtn')}
                    className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-medium transition-all duration-200 ${
                        isMixing
                            ? 'border border-border/80 bg-secondary/50 text-muted-foreground cursor-wait'
                            : isReadyToMix
                                ? 'border border-border/80 bg-secondary/60 hover:bg-secondary text-foreground hover:border-primary/40 shadow-xs active:scale-[0.99]'
                                : 'border border-border/60 bg-muted/30 text-muted-foreground cursor-not-allowed opacity-50'
                    }`}
                >
                    {isMixing ? (
                        <>
                            <Loader2 className="size-3.5 animate-spin text-accent" />
                            <span>{tMix('processingAudio')}</span>
                        </>
                    ) : (
                        <>
                            <Disc3 className={`size-3.5 ${isReadyToMix ? 'animate-spin text-accent' : ''}`} style={{ animationDuration: '4s' }} />
                            <span>{demoAudioUrl ? tMix('remixDemoBtn') : tMix('mixDemoBtn')}</span>
                        </>
                    )}
                </button>

                {/* Nhắc nhở nếu chưa đủ tài nguyên */}
                {!isReadyToMix && missingReason && (
                    <div className="flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground px-1">
                        <HelpCircle className="size-3.5 text-accent/80 shrink-0" />
                        <span>{missingReason}</span>
                    </div>
                )}
            </div>

            {/* Trình phát nghe thử Preview (Miễn phí) & Nút tải xuống */}
            {demoAudioUrl && (
                <div className="mt-5 rounded-xl border border-primary/40 bg-gradient-to-br from-primary/10 via-card to-secondary/30 p-4 shadow-lg animate-in fade-in slide-in-from-top-2 duration-300">
                    <div className="mb-3 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <span className="flex size-2 rounded-full bg-emerald-400 animate-pulse" />
                            <span className="text-xs font-semibold text-foreground">
                                {tMix('previewPlayerTitle')}
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                if (demoAudioUrl) URL.revokeObjectURL(demoAudioUrl);
                                setDemoAudioUrl(null);
                            }}
                            className="text-[0.6875rem] text-muted-foreground hover:text-foreground transition underline underline-offset-2"
                            title={tMix('closePlayer')}
                        >
                            {tMix('closePlayer')}
                        </button>
                    </div>

                    {/* Trình phát HTML5 - Nghe thử thoải mái không bị giới hạn */}
                    <div className="mb-4 rounded-lg border border-border/60 bg-background/90 p-2">
                        <audio
                            controls
                            controlsList="nodownload"
                            src={demoAudioUrl}
                            className="h-9 w-full accent-primary"
                        >
                            Trình duyệt của bạn không hỗ trợ phát âm thanh trực tiếp.
                        </audio>
                    </div>

                    {/* Tùy chọn Tải xuống file MP3 Demo hoặc WAV Premium */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        {/* Nút tải MP3 Demo (Tính 1 lượt tải) */}
                        <button
                            type="button"
                            onClick={handleDownloadDemoMp3}
                            className="flex items-center justify-center gap-2 rounded-xl border border-border/80 bg-card hover:bg-card/80 px-4 py-2.5 text-xs font-semibold text-foreground transition hover:border-primary/40 active:scale-98 whitespace-nowrap min-w-0"
                            title={tMix('downloadDemoMp3')}
                        >
                            <Download className="size-3.5 text-primary shrink-0" />
                            <span className="truncate">{tMix('downloadDemoMp3')}</span>
                        </button>

                        {/* Nút tải WAV Premium (Tính 1 lượt tải hoặc tài khoản Premium) */}
                        <button
                            type="button"
                            onClick={handlePremiumButtonClick}
                            disabled={isGeneratingWav}
                            className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-primary to-accent px-4 py-2.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(245,158,11,0.25)] transition hover:brightness-110 active:scale-98 disabled:opacity-60 whitespace-nowrap min-w-0"
                            title={tMix('downloadPremiumWav')}
                        >
                            {isGeneratingWav ? (
                                <>
                                    <Loader2 className="size-3.5 animate-spin text-white" />
                                    <span>{tMix('exportingWav')}</span>
                                </>
                            ) : (
                                <>
                                    <Crown className="size-3.5 text-amber-200" />
                                    <span>{tMix('downloadPremiumWav')}</span>
                                </>
                            )}
                        </button>
                    </div>

                    <p className="mt-2 text-center text-[0.625rem] text-muted-foreground">
                        {tMix('freeUnlimitedHint')}
                    </p>
                </div>
            )}

            {/* Khu vực Ghép Video Podcast MP4 nếu đã chọn Video */}
            {effectiveSelectedVideos.length > 0 && isReadyToMix && (
                <div
                    id="wizard-video"
                    className={`mt-4 rounded-xl border p-4 shadow-lg transition-all duration-500 ${
                        highlightVideoSection
                            ? 'border-sky-400 ring-2 ring-sky-400/80 shadow-[0_0_35px_rgba(56,189,248,0.4)]'
                            : 'border-sky-500/30'
                    } bg-gradient-to-br from-sky-500/10 via-card to-background`}
                >
                    <div className="mb-3 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Layers className="size-4 text-sky-400" />
                            <span className="text-xs font-semibold text-foreground">
                                {effectiveSelectedVideos.length > 1
                                    ? tMix('multiClipTitle')
                                    : tMix('singleVideoTitle')}
                            </span>
                        </div>
                        <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[0.625rem] font-semibold text-sky-300 border border-sky-500/30">
                            {effectiveSelectedVideos.length > 1
                                ? `${effectiveSelectedVideos.length} clips · ${totalTimelineDuration}s`
                                : `${effectiveSelectedVideos[0].width}x${effectiveSelectedVideos[0].height}`}
                        </span>
                    </div>

                    {effectiveSelectedVideos.length > 1 ? (
                        <div className="mb-3">
                            <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-thin">
                                {effectiveSelectedVideos.map((clip, idx) => (
                                    <div
                                        key={`${clip.id}_${idx}`}
                                        className="relative shrink-0 w-24 rounded-lg overflow-hidden border border-sky-500/30 bg-black/50 shadow-xs"
                                    >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                            src={clip.thumbnail}
                                            alt=""
                                            className="w-full aspect-video object-cover"
                                        />
                                        <span className="absolute top-1 left-1 rounded bg-sky-500 text-white font-bold text-[0.5rem] px-1 shadow-xs">
                                            #{idx + 1}
                                        </span>
                                        <span className="absolute bottom-1 right-1 rounded bg-black/75 text-white/90 font-mono text-[0.5rem] px-1">
                                            {clip.duration}s
                                        </span>
                                    </div>
                                ))}
                            </div>
                            <p className="text-[0.625rem] text-muted-foreground">
                                {tMix('multiClipDesc', { count: effectiveSelectedVideos.length })}
                            </p>
                        </div>
                    ) : (
                        <div className="flex items-center gap-3 mb-3 text-xs text-muted-foreground bg-black/30 p-2.5 rounded-lg border border-border/50">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={effectiveSelectedVideos[0].thumbnail} alt="" className="size-10 rounded object-cover shrink-0" />
                            <div className="min-w-0 flex-1">
                                <p className="text-[0.6875rem] font-medium text-foreground truncate">
                                    Video #{effectiveSelectedVideos[0].id} · {effectiveSelectedVideos[0].duration}s
                                </p>
                                <p className="text-[0.625rem] text-muted-foreground">
                                    {tMix('singleVideoDesc')}
                                </p>
                            </div>
                        </div>
                    )}

                    {/* Trình phát Video Xem trước (Miễn phí) */}
                    {renderedVideoUrl && (
                        <div className="mb-3 overflow-hidden rounded-lg border border-sky-500/40 bg-black">
                            <video controls controlsList="nodownload" src={renderedVideoUrl} className="w-full aspect-video" />
                            <div className="p-2.5 bg-background/80 border-t border-border/50 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[0.6875rem] text-muted-foreground">
                                    {tMix('previewVideoBadge')}
                                </span>
                                <button
                                    type="button"
                                    onClick={handleDownloadRenderedVideo}
                                    className="flex items-center gap-1.5 rounded-lg bg-sky-500 hover:bg-sky-600 text-white px-3 py-1.5 text-xs font-semibold shadow-xs transition active:scale-98 whitespace-nowrap shrink-0"
                                >
                                    <Download className="size-3.5" />
                                    <span>{tMix('downloadVideoMp4')}</span>
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Tùy chọn Phụ đề tự động */}
                    <div className="mb-3.5 flex items-center justify-between rounded-xl border border-sky-500/20 bg-background/60 p-2.5 backdrop-blur-xs">
                        <div className="flex items-center gap-2.5">
                            <div className={`flex size-7 items-center justify-center rounded-lg transition-colors ${enableSubtitles ? 'bg-primary text-primary-foreground shadow-[0_0_8px_var(--glow)]' : 'bg-muted/40 text-muted-foreground'
                                }`}>
                                <Captions className="size-4" />
                            </div>
                            <div>
                                <label htmlFor="toggle-subtitles" className="text-xs font-medium text-foreground cursor-pointer select-none">
                                    {tMix('autoSubtitles')}
                                </label>
                            </div>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer">
                            <input
                                id="toggle-subtitles"
                                type="checkbox"
                                checked={enableSubtitles}
                                onChange={(e) => setEnableSubtitles(e.target.checked)}
                                className="sr-only peer"
                            />
                            <div className="w-8 h-4.5 bg-muted peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[0.125rem] after:left-[0.125rem] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-primary"></div>
                        </label>
                    </div>

                    {/* Nhóm nút Xuất Video & Xem trước Video */}
                    <div className="space-y-2">
                        {/* Nút CTA chính: Ghép Video & Xuất Podcast (Tải xuống MP4) */}
                        <button
                            type="button"
                            onClick={() => handleRenderVideo(true)}
                            disabled={isRenderingVideo || isMixing}
                            className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-sky-500 via-indigo-600 to-purple-600 px-5 py-3.5 sm:py-4 text-sm font-bold text-white shadow-[0_0_28px_rgba(56,189,248,0.35)] transition-all duration-200 hover:shadow-[0_0_36px_rgba(99,102,241,0.45)] hover:brightness-110 hover:-translate-y-0.5 active:scale-[0.99] disabled:opacity-50 disabled:hover:translate-y-0 disabled:shadow-none"
                        >
                            {isRenderingVideo ? (
                                <>
                                    <Loader2 className="size-5 animate-spin text-white" />
                                    <span>{tMix('renderingVideoWait')}</span>
                                </>
                            ) : (
                                <>
                                    <Film className="size-5 shrink-0" />
                                    <span>
                                        {effectiveSelectedVideos.length > 1
                                            ? tMix('renderVideoClipsBtn', { count: effectiveSelectedVideos.length })
                                            : tMix('renderVideoBtn')}
                                    </span>
                                </>
                            )}
                        </button>

                        {/* Nút phụ: Xem trước Video (Miễn phí 100% không giới hạn) */}
                        <button
                            type="button"
                            onClick={() => handleRenderVideo(false)}
                            disabled={isRenderingVideo || isMixing}
                            className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 px-4 py-2.5 text-xs font-semibold text-sky-300 transition active:scale-98 disabled:opacity-50"
                        >
                            <Eye className="size-3.5" />
                            <span>{tMix('previewVideoOnlyBtn')}</span>
                        </button>
                    </div>
                </div>
            )}

            {/* Modal yêu cầu nâng cấp gói Premium khi đạt giới hạn 2 lần tải */}
            {(showUpgradeModal || showAuthModal) && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="relative w-full max-w-md rounded-3xl border border-amber-500/40 bg-card p-6 shadow-2xl shadow-amber-500/15 animate-in zoom-in-95 duration-200">
                        {/* Nút đóng modal */}
                        <button
                            type="button"
                            onClick={() => {
                                setShowUpgradeModal(false);
                                setShowAuthModal(false);
                            }}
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
                                <h3 className="text-base font-bold text-foreground">
                                    {downloadCount >= MAX_FREE_DOWNLOADS
                                        ? tMix('upgradeModalTitleLimit', { current: downloadCount, max: MAX_FREE_DOWNLOADS })
                                        : tMix('upgradeModalTitle')}
                                </h3>
                                <p className="text-xs text-muted-foreground">{tMix('upgradeModalSubtitle')}</p>
                            </div>
                        </div>

                        {/* Quyền lợi thành viên */}
                        <div className="mb-6 space-y-2.5 rounded-2xl border border-border/60 bg-background/60 p-4 text-xs">
                            <div className="flex items-start gap-2.5">
                                <Sparkles className="size-4 text-amber-400 shrink-0 mt-0.5" />
                                <span className="text-foreground/90 font-medium">{tMix('upgradeBenefit1')}</span>
                            </div>
                            <div className="flex items-start gap-2.5">
                                <ShieldCheck className="size-4 text-amber-400 shrink-0 mt-0.5" />
                                <span className="text-foreground/90">{tMix('upgradeBenefit2')}</span>
                            </div>
                            <div className="flex items-start gap-2.5">
                                <Film className="size-4 text-amber-400 shrink-0 mt-0.5" />
                                <span className="text-foreground/90">{tMix('upgradeBenefit3')}</span>
                            </div>
                            <div className="pt-2 border-t border-border/40 text-[0.6875rem] text-emerald-400 flex items-center gap-1.5">
                                <Check className="size-3.5 shrink-0" />
                                <span>{tMix('upgradeFreeForever')}</span>
                            </div>
                        </div>

                        {/* Actions */}
                        <div className="space-y-2.5">
                            <button
                                type="button"
                                onClick={handleQuickUpgrade}
                                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-primary to-accent px-5 py-3 text-sm font-semibold text-white shadow-[0_0_20px_rgba(245,158,11,0.25)] transition hover:brightness-110 hover:-translate-y-0.5 active:scale-98"
                            >
                                <Crown className="size-4 text-amber-100" />
                                <span>{tMix('upgradeBtnNow')}</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setShowUpgradeModal(false);
                                    setShowAuthModal(false);
                                }}
                                className="w-full rounded-xl py-2.5 text-xs text-muted-foreground hover:text-foreground transition text-center"
                            >
                                {tMix('upgradeBtnLater')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
