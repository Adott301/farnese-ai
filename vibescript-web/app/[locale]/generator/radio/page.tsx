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
import type { RadioScriptOptionKey } from '@/hooks/useRadioScript';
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
    const [radioLoading, setRadioLoading] = useState(false);
    const [radioError, setRadioError] = useState<string | null>(null);
    const [radioCopied, setRadioCopied] = useState(false);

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

    // ── Tab Switch Handler ──
    const handleTabChange = (tab: 'text' | 'radio') => {
        setActiveTab(tab);
    };

    // ── Option accessors ──
    const getFieldValue = (key: RadioScriptOptionKey) => {
        return { mood, length, style, language }[key];
    };

    const updateField = (key: RadioScriptOptionKey, val: string) => {
        if (key === 'mood') setMood(val);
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

    // ── Generate: Tab 2 (Tạo Podcast hoàn chỉnh) ──
    const handleGenerateRadio = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!lyrics.trim()) {
            alert(tRadio('emptyLyricsAlert'));
            return;
        }

        setRadioLoading(true);
        setRadioError(null);
        try {
            const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
            const response = await fetch(`${backendUrl}/api/RadioScript/generate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    songLyrics: lyrics,
                    mood,
                    length,
                    duration: length,
                    style,
                    language,
                    outputLanguage: language,
                }),
            });

            if (!response.ok) {
                const bodyText = await response.text().catch(() => '');
                throw new Error(bodyText || tRadio('apiError'));
            }

            const data = await response.json();
            setRadioResult(data.script);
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

    // ── Copy: Tab 2 ──
    const handleCopyRadio = async () => {
        if (!radioResult) return;
        await navigator.clipboard.writeText(radioResult);
        setRadioCopied(true);
        setTimeout(() => setRadioCopied(false), 2000);
    };

    return (
        <div className="min-h-full px-4 sm:px-8 py-6 sm:py-10 min-w-0">

            {/* ── Page header ─────────────────────────── */}
            <header className="mb-6 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-[0_0_20px_var(--glow)]">
                        {activeTab === 'text' ? (
                            <FileText className="size-4" aria-hidden />
                        ) : (
                            <Radio className="size-4" aria-hidden />
                        )}
                    </div>
                    <div>
                        <h1 className="text-[clamp(1rem,1.2vw+0.6rem,1.5rem)] font-semibold leading-tight">{tStudio('title')}</h1>
                        <p className="mt-1 text-xs text-muted-foreground">
                            {activeTab === 'text'
                                ? tStudio('textOnlySubtitle')
                                : tStudio('radioSubtitle')}
                        </p>
                    </div>
                </div>
                <span className="hidden rounded-full border border-border bg-card px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground sm:block">
                    {tRadio('liveBadge')}
                </span>
            </header>

            {/* ── Mode Selection Tabs ───────────────────── */}
            <div className="mb-8 flex items-center justify-start">
                <div className="inline-flex p-1.5 rounded-2xl bg-card border border-border backdrop-blur-sm shadow-sm gap-1.5">
                    <button
                        type="button"
                        onClick={() => handleTabChange('text')}
                        className={`flex items-center gap-2.5 px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-all duration-200 ${activeTab === 'text'
                                ? 'bg-primary text-primary-foreground shadow-[0_0_20px_var(--glow)] font-semibold'
                                : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                            }`}
                    >
                        <FileText className="size-4 shrink-0" />
                        <span>{tStudio('textTab')}</span>
                        <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full ${activeTab === 'text' ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground'
                            }`}>
                            {tStudio('textOnlyBadge')}
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => handleTabChange('radio')}
                        className={`flex items-center gap-2.5 px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-all duration-200 ${activeTab === 'radio'
                                ? 'bg-primary text-primary-foreground shadow-[0_0_20px_var(--glow)] font-semibold'
                                : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                            }`}
                    >
                        <Radio className="size-4 shrink-0" />
                        <span>{tStudio('radioTab')}</span>
                        <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full ${activeTab === 'radio' ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground'
                            }`}>
                            {tStudio('radioBadge')}
                        </span>
                    </button>
                </div>
            </div>

            {/* ── Shared script banner ─────────────────── */}
            {sharedTitle && (
                <div className="mb-6 flex items-center gap-3 rounded-2xl border border-accent/30 bg-accent/8 px-4 py-3">
                    <Share2 className="size-4 text-accent shrink-0" />
                    <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground">{tStudio('sharedScript')}</p>
                        <p className="text-[11px] text-muted-foreground truncate">{sharedTitle}</p>
                    </div>
                </div>
            )}

            {/* ── Main 3-Column Studio Grid (Vivibe Style) ──────────────────────────── */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

                {/* ── CỘT GIỮA (EDITOR - chiếm 2 cột lg:col-span-2): Form nhập Lyrics, Dropdowns, Nút Generate & Preview ── */}
                <div className="lg:col-span-2 flex flex-col gap-6 min-w-0">
                    {/* 1. Form nhập Lyrics & Dropdowns cấu hình & Nút Generate */}
                    <RadioScriptForm
                        mode={activeTab}
                        lyrics={lyrics}
                        onLyricsChange={setLyrics}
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
                            <section aria-labelledby="text-output-title" className="flex flex-col rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-sm">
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
                            copied={radioCopied}
                            isLoading={radioLoading}
                            onCopy={handleCopyRadio}
                            onChange={(edited) => {
                                setRadioResult(edited);
                            }}
                        />
                    )}
                </div>

                {/* ── CỘT PHẢI (CONFIGURATION & HISTORY - chiếm 1 cột lg:col-span-1): VoiceOverPanel & RecentAudioHistory xếp chồng ── */}
                <div className="lg:col-span-1 flex flex-col gap-6 min-w-0">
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
    );
}
