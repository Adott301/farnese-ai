"use client";

import { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Radio, FileText, Sparkles, Share2, Check, Copy, AlertCircle, Mic2, Music2, Film, ArrowRight, X } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { RadioScriptForm } from '@/components/radio/RadioScriptForm';
import { RadioScriptOutput } from '@/components/radio/RadioScriptOutput';
import { VoiceOverPanel } from '@/components/voice/VoiceOverPanel';
import { RecentAudioHistory } from '@/components/voice/RecentAudioHistory';
import { MixAudioPanel } from '@/components/radio/MixAudioPanel';
import { ScriptEditor, type ScriptEditorHandle } from '@/components/editor/ScriptEditor';
import { RegenerateBubbleMenu } from '@/components/editor/RegenerateBubbleMenu';
import { VariantTabs } from '@/components/editor/VariantTabs';

import { decodeScriptFromParam, encodeScriptToParam, buildShareUrl } from '@/lib/shareScript';
import { saveRecentProject, getLocalRecentProjects } from '@/hooks/useRecentProjects';
import { fetchGeneratedScript } from '@/hooks/useGenerator';
import { radioScriptOptions, type RadioScriptOptionKey, type ExtractedLyricsMeta, type RadioWarningItem, type FlaggedLyricsLine } from '@/hooks/useRadioScript';
import { useCredits } from '@/ui/CreditContext';
import { readApiErrorWithCreditCheck } from '@/lib/creditErrors';
import type { MusicTrackDto } from '@/components/shared/MusicLibraryPicker';
import type { VideoItemDto } from '@/components/shared/VideoSelector';

const localeToLanguageMap: Record<string, string> = {
    vi: 'Vietnamese',
    en: 'English',
    zh: 'Chinese',
    ja: 'Japanese',
    ko: 'Korean',
    fr: 'French',
    de: 'German',
    es: 'Spanish',
    pt: 'Portuguese',
    ru: 'Russian',
};

export default function RadioScriptPage() {
    const { data: session } = useSession();
    const { refreshCredits, notifyInsufficientCredits } = useCredits();
    const params = useParams();
    const searchParams = useSearchParams();
    const router = useRouter();
    const locale = (params?.locale as string) || 'vi';
    const tRadio = useTranslations('Radio');
    const tGen = useTranslations('Generator');
    const tStudio = useTranslations('Studio');

    // ── Active Tab mode: 'text' (Chỉ tạo văn bản) | 'radio' (Tạo Podcast hoàn chỉnh) ──
    const [activeTab, setActiveTab] = useState<'text' | 'radio'>('radio');

    // ── Shared inputs across both tabs (KHÔNG bị xóa khi chuyển tab) ──
    const [lyrics, setLyrics] = useState('');
    const [mood, setMood] = useState('Dreamy');
    const [length, setLength] = useState('Medium');
    const [style, setStyle] = useState('Indie Pop');
    const [language, setLanguage] = useState(localeToLanguageMap[locale] || 'Vietnamese');
    const [defaultVoiceId, setDefaultVoiceId] = useState<string | null>(null);
    const hasManualMoodRef = useRef(false);

    // ── Radio (Podcast hoàn chỉnh) specific inputs ──
    const [selectedMusics, setSelectedMusics] = useState<MusicTrackDto[]>([]);
    const [selectedVideos, setSelectedVideos] = useState<VideoItemDto[]>([]);
    const [musicVolume, setMusicVolume] = useState<number>(0.25);
    const [voiceAudioUrl, setVoiceAudioUrl] = useState<string | null>(null);
    const [voiceDuration, setVoiceDuration] = useState<string | null>(null);

    // ── Shared script banner from URL ──
    const [sharedTitle, setSharedTitle] = useState<string | null>(null);

    // ── Tab 1: Text Only Results & State ──
    const [textResult, setTextResult] = useState('');
    const [textLoading, setTextLoading] = useState(false);
    const [textError, setTextError] = useState<string | null>(null);
    const [textCopied, setTextCopied] = useState(false);
    const [textShared, setTextShared] = useState(false);
    const editorRef = useRef<ScriptEditorHandle>(null);

    // ── Tab 2: Radio Results & State ──
    const [radioResult, setRadioResult] = useState('');
    const [radioWarnings, setRadioWarnings] = useState<string[]>([]);
    const [radioWarningCodes, setRadioWarningCodes] = useState<RadioWarningItem[]>([]);
    const [radioLoading, setRadioLoading] = useState(false);
    const [radioError, setRadioError] = useState<string | null>(null);
    const [radioUnreliableError, setRadioUnreliableError] = useState(false);
    const [radioReviewRequired, setRadioReviewRequired] = useState(false);
    const [radioFlaggedLines, setRadioFlaggedLines] = useState<FlaggedLyricsLine[]>([]);
    const [radioCreditWaived, setRadioCreditWaived] = useState(false);
    const [radioSupportNote, setRadioSupportNote] = useState<string | null>(null);
    const [themeModeEnabled, setThemeModeEnabled] = useState(
        process.env.NEXT_PUBLIC_THEME_MODE_ENABLED === 'true'
    );
    const [lastRadioRequestId, setLastRadioRequestId] = useState<string | null>(null);
    const [pendingClientAction, setPendingClientAction] = useState<string | null>(null);
    const [radioCopied, setRadioCopied] = useState(false);
    const [lyricsMeta, setLyricsMeta] = useState<ExtractedLyricsMeta>({
        sourceType: 'manual_input',
        confidence: 'high',
        requiresUserReview: false,
    });
    const [focusLyricsTrigger, setFocusLyricsTrigger] = useState(0);

    // ── Wizard Flow State (Hướng dẫn từng bước) ──
    const [wizardStep, setWizardStep] = useState<'voiceover' | 'media' | 'video' | null>(null);
    const [highlightedSection, setHighlightedSection] = useState<'voiceover' | 'media' | 'video' | null>(null);

    const handleGoToVoiceOver = () => {
        setWizardStep(null);
        setHighlightedSection('voiceover');
        setTimeout(() => {
            const el = document.getElementById('voiceover') || document.getElementById('wizard-voiceover');
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 60);
        setTimeout(() => setHighlightedSection(null), 3500);
    };

    const handleGoToMedia = () => {
        setWizardStep(null);
        setHighlightedSection('media');
        setTimeout(() => {
            const el = document.getElementById('media') || document.getElementById('wizard-media');
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 60);
        setTimeout(() => setHighlightedSection(null), 3500);
    };

    const handleGoToVideo = () => {
        setWizardStep(null);
        setHighlightedSection('video');
        setTimeout(() => {
            const el = document.getElementById('video') || document.getElementById('wizard-video') || document.getElementById('wizard-media');
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 60);
        setTimeout(() => setHighlightedSection(null), 3500);
    };

    const handleVoiceAudioReady = (url: string | null, duration?: string | null) => {
        setVoiceAudioUrl(url);
        if (duration) {
            setVoiceDuration(duration);
        }
        if (url) {
            // ── Kích hoạt Wizard Bước 2: Hỏi người dùng có muốn chọn nhạc/video nền không ──
            setWizardStep('media');
        }
    };

    // ── Initialize from searchParams on mount ──
    useEffect(() => {
        const tabParam = searchParams?.get('tab') || searchParams?.get('mode');
        if (tabParam === 'text') {
            setActiveTab('text');
        } else if (tabParam === 'radio') {
            setActiveTab('radio');
        }

        // Tự động chuyển tab và cuộn đến section tương ứng nếu có tham số section trên URL (?section=lyrics | voiceover | video)
        const sectionParam = searchParams?.get('section');
        if (sectionParam) {
            if (sectionParam === 'lyrics') {
                setActiveTab('radio');
                setTimeout(() => {
                    const el = document.getElementById('lyrics') || document.getElementById('lyrics-input-section');
                    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 350);
            } else if (sectionParam === 'voiceover') {
                setActiveTab('radio');
                setTimeout(() => {
                    handleGoToVoiceOver();
                }, 350);
            } else if (sectionParam === 'video') {
                setActiveTab('radio');
                setTimeout(() => {
                    handleGoToVideo();
                }, 350);
            } else {
                setTimeout(() => {
                    const el = document.getElementById(sectionParam);
                    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 350);
            }
        }

        // Tự động nạp prompt / lyrics từ HeroSearch (qua URL query hoặc sessionStorage)
        const promptParam = searchParams?.get('prompt') || searchParams?.get('lyrics');
        if (promptParam) {
            setLyrics(promptParam);
        } else if (typeof window !== 'undefined') {
            const savedPrompt = sessionStorage.getItem('farnese_pending_prompt');
            if (savedPrompt) {
                setLyrics(savedPrompt);
                sessionStorage.removeItem('farnese_pending_prompt');
            }
        }

        const encoded = searchParams?.get('script');
        if (encoded) {
            const shared = decodeScriptFromParam(encoded);
            if (shared) {
                if (shared.type === 'lyric') {
                    setTextResult(shared.content);
                    setSharedTitle(shared.title);
                    setActiveTab('text');
                } else if (shared.type === 'radio') {
                    setRadioResult(shared.content);
                    setSharedTitle(shared.title);
                    setActiveTab('radio');
                }
            }
        }

        // Tải nội dung project nếu có projectId trong URL
        const projectId = searchParams?.get('projectId');
        if (projectId) {
            const token = session?.accessToken;
            const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';

            const loadProject = async () => {
                let foundContent: string | null = null;
                let foundType: string = tabParam === 'text' ? 'lyric' : 'radio';
                let foundTitle: string | null = null;

                if (token) {
                    try {
                        const res = await fetch(`${backendUrl}/api/projects/${projectId}`, {
                            headers: { Authorization: `Bearer ${token}` }
                        });
                        if (res.ok) {
                            const data = await res.json();
                            foundContent = data.content;
                            foundType = data.type;
                            foundTitle = data.title;
                        }
                    } catch (e) {
                        console.error('Lỗi tải project từ backend:', e);
                    }
                }

                // Fallback nếu không có token hoặc fetch lỗi: tìm trong localStorage
                if (!foundContent) {
                    const localProjects = getLocalRecentProjects(session?.user?.id);
                    const matched = localProjects.find(p => p.id === projectId);
                    if (matched) {
                        foundContent = matched.scriptContent;
                        foundType = matched.type;
                        foundTitle = matched.title;
                    }
                }

                if (foundContent) {
                    if (foundType === 'radio') {
                        setRadioResult(foundContent);
                        setActiveTab('radio');
                    } else {
                        setTextResult(foundContent);
                        setActiveTab('text');
                    }
                    if (foundTitle) setSharedTitle(foundTitle);
                }
            };

            loadProject();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchParams, session]);

    useEffect(() => {
        let cancelled = false;
        const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
        fetch(`${backendUrl}/api/RadioScript/config`)
            .then((res) => (res.ok ? res.json() : null))
            .then((cfg) => {
                if (!cancelled && cfg && typeof cfg.themeModeEnabled === 'boolean') {
                    setThemeModeEnabled(cfg.themeModeEnabled);
                }
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, []);

    // ── Tự động áp dụng Cấu hình AI Mặc định từ Profile (DefaultVoiceId & DefaultMood) ──
    useEffect(() => {
        const sessionMood = session?.user?.defaultMood;
        const sessionVoiceId = session?.user?.defaultVoiceId;

        if (
            sessionMood &&
            !hasManualMoodRef.current &&
            (radioScriptOptions.mood as readonly string[]).includes(sessionMood)
        ) {
            setMood(sessionMood);
        }
        if (sessionVoiceId) {
            setDefaultVoiceId(sessionVoiceId);
        }

        const token = session?.accessToken || (session as unknown as { token?: string })?.token;
        if (!token) return;

        const controller = new AbortController();
        const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
        fetch(`${backendUrl}/api/users/profile`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
        })
            .then(async (res) => {
                if (!res.ok) return null;
                return res.json();
            })
            .then((data) => {
                if (!data) return;
                const prefMood = data.defaultMood ?? data.DefaultMood;
                const prefVoiceId = data.defaultVoiceId ?? data.DefaultVoiceId;

                if (
                    prefMood &&
                    !hasManualMoodRef.current &&
                    (radioScriptOptions.mood as readonly string[]).includes(prefMood)
                ) {
                    setMood(prefMood);
                }
                if (prefVoiceId) {
                    setDefaultVoiceId(prefVoiceId);
                }
            })
            .catch(() => {
                // ignore abort/network fallback
            });

        return () => controller.abort();
    }, [session?.accessToken, session?.user?.defaultMood, session?.user?.defaultVoiceId]);

    // ── Tab Switch Handler ──
    const handleTabChange = (tab: 'text' | 'radio') => {
        setActiveTab(tab);
    };

    // ── Option accessors ──
    const getFieldValue = (key: RadioScriptOptionKey) => {
        return { mood, length, style, language }[key];
    };

    const updateField = (key: RadioScriptOptionKey, val: string) => {
        if (key === 'mood') {
            hasManualMoodRef.current = true;
            setMood(val);
        }
        else if (key === 'length') setLength(val);
        else if (key === 'style') setStyle(val);
        else if (key === 'language') setLanguage(val);
    };

    const handleApplyPreset = () => {
        setMood('Melancholic');
        setLength('Long');
        setStyle('R&B Soul');
        setLanguage(localeToLanguageMap[locale] || 'Vietnamese');
    };

    // ── Helper: Live text from Tiptap editor ──
    const getLiveText = useCallback(() => {
        return editorRef.current?.getText() || textResult;
    }, [textResult]);

    // ── Generate: Tab 1 (Chỉ tạo văn bản) ──
    const handleGenerateText = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!lyrics.trim()) {
            alert(tGen('emptyLyricsAlert'));
            return;
        }

        setTextLoading(true);
        setTextError(null);
        try {
            const generated = await fetchGeneratedScript({
                songLyrics: lyrics,
                mood,
                length,
                style,
                outputLanguage: language,
            });
            setTextResult(generated);
            await saveRecentProject('lyric', generated, undefined, session?.accessToken, session?.user?.id);
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : tGen('apiError');
            setTextError(msg);
            console.error('[GenerateText] error:', err);
        } finally {
            setTextLoading(false);
        }
    };

    // ── Copy: Tab 1 ──
    const handleCopyText = async () => {
        const text = getLiveText();
        if (!text) return;
        await navigator.clipboard.writeText(text);
        setTextCopied(true);
        setTimeout(() => setTextCopied(false), 1800);
    };

    // ── Share: Tab 1 ──
    const handleShareText = async () => {
        const text = getLiveText();
        if (!text) return;
        const encoded = encodeScriptToParam({
            type: 'lyric',
            title: sharedTitle ?? tStudio('defaultLyricTitle'),
            content: text,
        });
        await navigator.clipboard.writeText(buildShareUrl(locale, 'generator/radio', `${encoded}&tab=text`));
        setTextShared(true);
        setTimeout(() => setTextShared(false), 2000);
    };

    const handleExtractionMeta = (meta: ExtractedLyricsMeta) => {
        setLyricsMeta(meta);
        setRadioUnreliableError(false);
        setRadioFlaggedLines([]);
        setRadioCreditWaived(false);
        setRadioError(null);
    };

    const handleManualLyricsEdit = () => {
        setLyricsMeta((prev) => ({
            ...prev,
            lyricsRaw: undefined,
            sourceType: 'manual_input',
            confidence: 'high',
            requiresUserReview: false,
        }));
        setRadioUnreliableError(false);
        if (lastRadioRequestId) {
            setPendingClientAction('edited_lyrics');
        }
    };

    const handleFocusLyricsEditor = () => {
        if (lastRadioRequestId) {
            setPendingClientAction('clicked_edit_lyrics');
        }
        setFocusLyricsTrigger((prev) => prev + 1);
    };

    // ── Generate: Tab 2 (Tạo Podcast hoàn chỉnh) ──
    const submitRadioGeneration = async (options?: { forceThemeOnly?: boolean; userTheme?: string; reviewAcknowledged?: boolean }) => {
        const forceThemeOnly = Boolean(options?.forceThemeOnly);
        const reviewAcknowledged = Boolean(options?.reviewAcknowledged);
        const userTheme = options?.userTheme?.trim();

        if (!lyrics.trim() && !(forceThemeOnly && userTheme)) {
            alert(tRadio('emptyLyricsAlert'));
            return;
        }

        if (forceThemeOnly && !userTheme && !lyricsMeta.videoTitle) {
            setRadioError(tRadio('missingThemeAlert'));
            return;
        }

        setRadioLoading(true);
        setRadioError(null);
        setRadioSupportNote(null);
        setRadioUnreliableError(false);
        setRadioReviewRequired(false);
        try {
            const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
            const token = session?.accessToken || (session as unknown as { token?: string })?.token;
            const effectiveLyrics =
                lyricsMeta.sourceType && lyricsMeta.sourceType !== 'manual_input' && lyricsMeta.lyricsRaw
                    ? lyricsMeta.lyricsRaw
                    : lyrics;

            const response = await fetch(`${backendUrl}/api/RadioScript/generate`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                    songLyrics: effectiveLyrics,
                    video_title: lyricsMeta.videoTitle || undefined,
                    platform: lyricsMeta.platform || undefined,
                    source_type: lyricsMeta.sourceType || 'manual_input',
                    confidence: lyricsMeta.confidence || 'high',
                    forceThemeOnly,
                    reviewAcknowledged,
                    userTheme: forceThemeOnly ? userTheme : undefined,
                    parentRequestId: lastRadioRequestId ?? undefined,
                    clientAction: forceThemeOnly ? 'clicked_theme_only' : (pendingClientAction ?? undefined),
                    mood,
                    length,
                    duration: length,
                    style,
                    language,
                    outputLanguage: language,
                }),
            });

            if (!response.ok) {
                const errJson = await response.clone().json().catch(() => null);
                if (response.status === 422 && (errJson?.code === 'LYRICS_UNRELIABLE' || errJson?.code === 'REVIEW_REQUIRED')) {
                    const baseMsg = errJson.message || tRadio('unreliableLyricsFallback');
                    setRadioUnreliableError(true);
                    setRadioReviewRequired(errJson?.code === 'REVIEW_REQUIRED');
                    setRadioFlaggedLines(Array.isArray(errJson.flaggedLines) ? errJson.flaggedLines : []);
                    if (typeof errJson.requestId === 'string') {
                        setLastRadioRequestId(errJson.requestId);
                    }
                    setRadioError(`${baseMsg} ${tRadio('noCreditDeductedNotice')}`);
                    refreshCredits();
                    return;
                }

                if (response.status === 422 && errJson?.code === 'SENSITIVE_CONTENT') {
                    const resources = Array.isArray(errJson?.supportResources)
                        ? errJson.supportResources.filter((r: unknown) => typeof r === 'string' && r.trim().length > 0)
                        : [];
                    const baseMsg = tRadio('sensitiveContentError');
                    setRadioError(resources.length > 0 ? `${baseMsg}\n${resources.join(' • ')}` : baseMsg);
                    refreshCredits();
                    return;
                }

                if (response.status === 422 && errJson?.code === 'SOURCE_NOT_AVAILABLE') {
                    setRadioError(tRadio('sourceNotAvailableError'));
                    refreshCredits();
                    return;
                }

                if (response.status === 400 && errJson?.code === 'THEME_MODE_DISABLED') {
                    setRadioError(tRadio('themeModeDisabledError'));
                    refreshCredits();
                    return;
                }

                if (errJson?.code === 'AI_TIMEOUT' || response.status === 504) {
                    setRadioError(tRadio('aiTimeoutError'));
                    refreshCredits();
                    return;
                }

                if (errJson?.code === 'AI_BUSY' || response.status === 503) {
                    setRadioError(tRadio('aiBusyError'));
                    refreshCredits();
                    return;
                }

                if (errJson?.code === 'INTERNAL_ERROR' || response.status === 500) {
                    setRadioError(tRadio('internalError'));
                    return;
                }

                if (response.status === 422 || response.status === 400) {
                    refreshCredits();
                }

                const errMsg = await readApiErrorWithCreditCheck(
                    response,
                    tRadio('apiError'),
                    notifyInsufficientCredits
                );
                throw new Error(errMsg);
            }

            const data = await response.json();
            setRadioResult(data.script);
            setRadioSupportNote(
                typeof data.supportNote === 'string' && data.supportNote.trim()
                    ? data.supportNote.trim()
                    : null
            );
            setRadioWarnings(Array.isArray(data.warnings) ? data.warnings : []);
            setRadioWarningCodes(Array.isArray(data.warningCodes) ? data.warningCodes : []);
            setRadioCreditWaived(Boolean(data.creditWaived));
            setRadioFlaggedLines([]);
            setPendingClientAction(null);
            if (typeof data.requestId === 'string' && data.requestId) {
                setLastRadioRequestId(data.requestId);
            }
            setRadioUnreliableError(false);
            refreshCredits();
            await saveRecentProject('radio', data.script, undefined, session?.accessToken, session?.user?.id);

            // ── Kích hoạt Wizard Bước 1: Hỏi người dùng có muốn tạo Voice-Over không ──
            setWizardStep('voiceover');
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : tRadio('apiError');
            setRadioError(msg);
            console.error('[GenerateRadio] error:', err);
        } finally {
            setRadioLoading(false);
        }
    };

    const handleGenerateRadio = async (event: React.FormEvent) => {
        event.preventDefault();
        await submitRadioGeneration();
    };

    // ── Copy: Tab 2 ──
    const handleCopyRadio = async () => {
        if (!radioResult) return;
        await navigator.clipboard.writeText(radioResult);
        setRadioCopied(true);
        setTimeout(() => setRadioCopied(false), 2000);
    };

    return (
        <div className="min-h-full bg-zinc-100 dark:bg-zinc-950 min-w-0">
            <div className="max-w-7xl mx-auto p-4 md:p-8 pb-12 md:pb-16 space-y-8">
                {/* ── Synchronized Studio Header & Toolbar ─────────────────────────── */}
                <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between border-b border-zinc-200/80 dark:border-zinc-800 pb-5">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
                        <div className="flex items-center gap-3">
                            <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                                {activeTab === 'text' ? (
                                    <FileText className="size-5" aria-hidden />
                                ) : (
                                    <Radio className="size-5" aria-hidden />
                                )}
                            </div>
                            <div>
                                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">{tStudio('title')}</h1>
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                    {activeTab === 'text'
                                        ? tStudio('textOnlySubtitle')
                                        : tStudio('radioSubtitle')}
                                </p>
                            </div>
                        </div>

                        {/* Segmented Toolbar Switch */}
                        <div className="inline-flex self-start p-1 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xs gap-1">
                            <button
                                type="button"
                                onClick={() => handleTabChange('text')}
                                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-all duration-200 ${activeTab === 'text'
                                        ? 'bg-primary text-primary-foreground shadow-xs font-semibold'
                                        : 'text-muted-foreground hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800'
                                    }`}
                            >
                                <FileText className="size-4 shrink-0" />
                                <span>{tStudio('textTab')}</span>
                                <span className={`hidden sm:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded-full ${activeTab === 'text' ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-zinc-100 dark:bg-zinc-800 text-muted-foreground'
                                    }`}>
                                    {tStudio('textOnlyBadge')}
                                </span>
                            </button>

                            <button
                                type="button"
                                onClick={() => handleTabChange('radio')}
                                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-all duration-200 ${activeTab === 'radio'
                                        ? 'bg-primary text-primary-foreground shadow-xs font-semibold'
                                        : 'text-muted-foreground hover:text-foreground hover:bg-zinc-100 dark:hover:bg-zinc-800'
                                    }`}
                            >
                                <Radio className="size-4 shrink-0" />
                                <span>{tStudio('radioTab')}</span>
                                <span className={`hidden sm:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded-full ${activeTab === 'radio' ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-zinc-100 dark:bg-zinc-800 text-muted-foreground'
                                    }`}>
                                    {tStudio('radioBadge')}
                                </span>
                            </button>
                        </div>
                    </div>

                    <span className="hidden rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground sm:inline-flex self-start lg:self-auto shadow-xs">
                        {tRadio('liveBadge')}
                    </span>
                </header>

                {/* ── Shared script banner ─────────────────── */}
                {sharedTitle && (
                    <div className="flex items-center gap-3 rounded-2xl border border-accent/30 bg-white dark:bg-zinc-900 px-4 py-3 shadow-xs">
                        <Share2 className="size-4 text-accent shrink-0" />
                        <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground">{tStudio('sharedScript')}</p>
                            <p className="text-[11px] text-muted-foreground truncate">{sharedTitle}</p>
                        </div>
                    </div>
                )}

                {/* ── Main 2-Column Card-based Workspace Grid (2/3 + 1/3) ──────────────────────────── */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">

                    {/* ── CỘT TRÁI (2/3 - lg:col-span-2): Card 1 (Lyrics + Dropdowns) -> Card 2/3 (Nhạc & Video) -> Script Preview ── */}
                    <div className="lg:col-span-2 flex flex-col gap-8 min-w-0">
                    {/* 1. Form nhập Lyrics & Dropdowns cấu hình & Nút Generate */}
                    <RadioScriptForm
                        mode={activeTab}
                        lyrics={lyrics}
                        onLyricsChange={setLyrics}
                        onExtractionMeta={handleExtractionMeta}
                        onManualEdit={handleManualLyricsEdit}
                        requiresUserReview={lyricsMeta.requiresUserReview}
                        focusLyricsTrigger={focusLyricsTrigger}
                        flaggedLines={radioFlaggedLines}
                        getFieldValue={getFieldValue}
                        updateField={updateField}
                        isLoading={activeTab === 'text' ? textLoading : radioLoading}
                        onSubmit={activeTab === 'text' ? handleGenerateText : handleGenerateRadio}
                        onApplyPreset={handleApplyPreset}
                        selectedMusic={selectedMusics[0] ?? null}
                        selectedMusics={selectedMusics}
                        onSelectedMusicsChange={setSelectedMusics}
                        musicVolume={musicVolume}
                        onMusicVolumeChange={setMusicVolume}
                        selectedVideos={selectedVideos}
                        onSelectVideos={setSelectedVideos}
                        selectedVideo={selectedVideos.length > 0 ? selectedVideos[0] : null}
                        highlightMediaSection={highlightedSection === 'media'}
                        voiceDuration={voiceDuration}
                    />

                    {/* 2. Khung Radio Script Preview (hoặc Text Output cho tab text) */}
                    {activeTab === 'text' ? (
                        /* ── TAB 1: Giao diện thuần văn bản ── */
                        <>
                            <section aria-labelledby="text-output-title" className="flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 shadow-md">
                                {/* Section header */}
                                <div className="mb-4 flex items-center justify-between">
                                    <div>
                                        <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-accent">
                                            {tGen('outputEyebrow')}
                                        </p>
                                        <h2 id="text-output-title" className="text-base font-semibold text-foreground">
                                            {tGen('outputTitle')}
                                        </h2>
                                    </div>

                                    {/* Action buttons */}
                                    <div className="flex items-center gap-1">
                                        <button
                                            onClick={handleShareText}
                                            disabled={!textResult || textLoading}
                                            title={textShared ? tStudio('linkCopied') : tStudio('shareScript')}
                                            className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed"
                                        >
                                            {textShared ? <Check className="size-4 text-accent" /> : <Share2 className="size-4" />}
                                        </button>
                                        <button
                                            onClick={handleCopyText}
                                            disabled={!textResult || textLoading}
                                            aria-label={tStudio('copyScript')}
                                            title={textCopied ? tStudio('scriptCopied') : tStudio('copyScript')}
                                            className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed"
                                        >
                                            {textCopied ? <Check className="size-4 text-accent" /> : <Copy className="size-4" />}
                                        </button>
                                    </div>
                                </div>

                                {/* Share toast */}
                                {textShared && (
                                    <div className="mb-4 flex items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 px-3 py-2">
                                        <Share2 className="size-3.5 shrink-0 text-accent" />
                                        <p className="text-xs text-accent font-medium">{tStudio('linkCopied')}</p>
                                    </div>
                                )}

                                {/* Error banner */}
                                {textError && !textLoading && (
                                    <div className="mb-4 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5">
                                        <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                                        <p className="text-xs leading-5 text-destructive">{textError}</p>
                                    </div>
                                )}

                                {/* Editor area */}
                                <div className="flex-1 min-w-0 break-words rounded-2xl border border-border bg-background p-4 min-h-[20rem]">
                                    {textLoading && !textResult ? (
                                        <div className="space-y-3 pt-1" aria-hidden>
                                            {['w-full', 'w-[88%]', 'w-[74%]', 'w-full', 'w-[92%]', 'w-[65%]', 'w-[96%]', 'w-[80%]'].map((w, i) => (
                                                <div
                                                    key={i}
                                                    className={`h-3 rounded-full bg-muted animate-pulse ${w}`}
                                                    style={{ animationDelay: `${i * 60}ms` }}
                                                />
                                            ))}
                                        </div>
                                    ) : (
                                        <>
                                            <RegenerateBubbleMenu
                                                editor={editorRef.current?.editor ?? null}
                                                mood={mood}
                                            />
                                            <ScriptEditor
                                                ref={editorRef}
                                                content={textResult}
                                                placeholder={tGen('outputPlaceholder')}
                                                editable={!textLoading}
                                                onChange={(text) => setTextResult(text)}
                                            />
                                        </>
                                    )}
                                </div>

                                <p className="mt-3 text-center text-xs text-muted-foreground">
                                    {tGen('outputFooter')}
                                </p>
                            </section>

                            {/* Variant Tabs — chỉ xuất hiện khi đã có textResult */}
                            {textResult && !textLoading && (
                                <VariantTabs
                                    songLyrics={lyrics}
                                    mood={mood}
                                    length={length}
                                    style={style}
                                    outputLanguage={language}
                                    onSelectVariant={(content) => setTextResult(content)}
                                />
                            )}
                        </>
                    ) : (
                        /* ── TAB 2: Khung Radio Script Preview ── */
                        <RadioScriptOutput
                            result={radioResult}
                            error={radioError}
                            warnings={radioWarnings}
                            warningCodes={radioWarningCodes}
                            isUnreliableError={radioUnreliableError}
                            isReviewRequired={radioReviewRequired}
                            onContinueReview={() => submitRadioGeneration({ reviewAcknowledged: true })}
                            defaultTheme={lyricsMeta.videoTitle}
                            onEditLyricsClick={handleFocusLyricsEditor}
                            onSubmitThemeOnly={
                                themeModeEnabled
                                    ? (theme) => submitRadioGeneration({ forceThemeOnly: true, userTheme: theme })
                                    : undefined
                            }
                            supportNote={radioSupportNote}
                            creditWaived={radioCreditWaived}
                            onRegenerateFree={() => submitRadioGeneration()}
                            copied={radioCopied}
                            isLoading={radioLoading}
                            onCopy={handleCopyRadio}
                            onChange={(edited) => {
                                setRadioResult(edited);
                            }}
                        />
                    )}
                </div>

                {/* ── CỘT PHẢI (1/3 - lg:col-span-1): VoiceOverPanel (cuộn dọc + CTA ghim đáy) & RecentAudioHistory ── */}
                <div className="lg:col-span-1 flex flex-col gap-8 min-w-0">
                    {/* VoiceOverPanel (Chọn giọng đọc AI) */}
                    <div id="voiceover" className="scroll-mt-24">
                        <div
                            id="wizard-voiceover"
                            className={`transition-all duration-500 rounded-2xl ${highlightedSection === 'voiceover'
                                    ? 'p-1.5 ring-2 ring-primary/80 shadow-[0_0_35px_rgba(var(--primary),0.35)]'
                                    : ''
                                }`}
                        >
                            <VoiceOverPanel
                                scriptText={activeTab === 'text' ? textResult : radioResult}
                                scriptTitle={sharedTitle ?? tStudio('defaultRadioTitle')}
                                defaultVoiceId={defaultVoiceId}
                                onAudioReady={handleVoiceAudioReady}
                                onDurationReady={setVoiceDuration}
                            />
                        </div>
                    </div>

                    {/* Khung nhỏ: Lịch sử tạo (Recent History) xếp chồng ngay dưới Voice-Over */}
                    <RecentAudioHistory />
                </div>

                {/* ── DƯỚI CÙNG: MixAudioPanel trải rộng toàn bộ chiều ngang (col-span-full) ── */}
                {activeTab === 'radio' && (
                    <div className="col-span-full min-w-0 mt-2">
                        <MixAudioPanel
                            selectedMusic={selectedMusics[0] ?? null}
                            selectedMusics={selectedMusics}
                            voiceAudioUrl={voiceAudioUrl}
                            musicVolume={musicVolume}
                            selectedVideos={selectedVideos}
                            selectedVideo={selectedVideos.length > 0 ? selectedVideos[0] : null}
                            onMixSuccess={() => setWizardStep('video')}
                            highlightVideoSection={highlightedSection === 'video'}
                        />
                    </div>
                )}
            </div>

            {/* ── Floating Banner: Hướng dẫn từng bước (Wizard Flow) ─────────── */}
            {wizardStep && (
                <div className="fixed bottom-5 right-5 z-50 max-w-sm sm:max-w-md w-[calc(100%-2.5rem)] sm:w-auto animate-in slide-in-from-bottom-5 fade-in duration-300">
                    <div className="relative rounded-2xl border border-primary/40 bg-card/95 p-4 sm:p-5 shadow-[0_12px_45px_rgba(0,0,0,0.55)] backdrop-blur-md">
                        {/* Nút đóng X */}
                        <button
                            type="button"
                            onClick={() => setWizardStep(null)}
                            className="absolute right-3.5 top-3.5 rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition"
                            title={tStudio('closeNotice')}
                        >
                            <X className="size-4" />
                        </button>

                        {/* Bước 1: Sau khi tạo kịch bản xong */}
                        {wizardStep === 'voiceover' && (
                            <div>
                                <div className="flex items-start gap-3 pr-7">
                                    <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/20 text-primary border border-primary/30">
                                        <Mic2 className="size-5" />
                                    </div>
                                    <div>
                                        <p className="font-mono text-[10px] uppercase tracking-wider text-accent font-semibold">
                                            {tStudio('wizardVoiceTitle')}
                                        </p>
                                        <h4 className="text-xs sm:text-sm font-semibold text-foreground mt-0.5 leading-snug">
                                            {tStudio('wizardVoiceDesc')}
                                        </h4>
                                    </div>
                                </div>
                                <div className="mt-3.5 flex items-center justify-end gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setWizardStep(null)}
                                        className="rounded-xl px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition"
                                    >
                                        {tStudio('wizardLater')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleGoToVoiceOver}
                                        className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-primary to-accent px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-[0_0_15px_var(--glow)] transition hover:brightness-110 active:scale-98"
                                    >
                                        <span>{tStudio('wizardVoiceBtn')}</span>
                                        <ArrowRight className="size-3.5" />
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Bước 2: Sau khi tạo Voice-Over xong */}
                        {wizardStep === 'media' && (
                            <div>
                                <div className="flex items-start gap-3 pr-7">
                                    <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary-container/20 text-secondary-container border border-secondary-container/30">
                                        <Music2 className="size-5" />
                                    </div>
                                    <div>
                                        <p className="font-mono text-[10px] uppercase tracking-wider text-secondary-container font-semibold">
                                            {tStudio('wizardMediaTitle')}
                                        </p>
                                        <h4 className="text-xs sm:text-sm font-semibold text-foreground mt-0.5 leading-snug">
                                            {tStudio('wizardMediaDesc')}
                                        </h4>
                                    </div>
                                </div>
                                <div className="mt-3.5 flex items-center justify-end gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setWizardStep(null)}
                                        className="rounded-xl px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition"
                                    >
                                        {tStudio('wizardLater')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleGoToMedia}
                                        className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-primary to-secondary-container px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-[0_0_15px_var(--glow)] transition hover:brightness-110 active:scale-98"
                                    >
                                        <span>{tStudio('wizardMediaBtn')}</span>
                                        <ArrowRight className="size-3.5" />
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Bước 3: Sau khi tạo bản nghe thử Mix Audio xong */}
                        {wizardStep === 'video' && (
                            <div>
                                <div className="flex items-start gap-3 pr-7">
                                    <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/30">
                                        <Film className="size-5" />
                                    </div>
                                    <div>
                                        <p className="font-mono text-[10px] uppercase tracking-wider text-sky-400 font-semibold">
                                            {tStudio('wizardVideoTitle')}
                                        </p>
                                        <h4 className="text-xs sm:text-sm font-semibold text-foreground mt-0.5 leading-snug">
                                            {tStudio('wizardVideoDesc')}
                                        </h4>
                                    </div>
                                </div>
                                <div className="mt-3.5 flex items-center justify-end gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setWizardStep(null)}
                                        className="rounded-xl px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition"
                                    >
                                        {tStudio('wizardLater')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleGoToVideo}
                                        className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 via-indigo-600 to-purple-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-[0_0_18px_rgba(56,189,248,0.35)] transition hover:brightness-110 active:scale-98"
                                    >
                                        <span>{tStudio('wizardVideoBtn')}</span>
                                        <ArrowRight className="size-3.5" />
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
            </div>
        </div>
    );
}
