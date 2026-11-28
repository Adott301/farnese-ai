"use client";

import { useEffect, useRef, useState, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { useParams, useSearchParams } from 'next/navigation';
import {
    Sparkles, WandSparkles, Copy, Check,
    ChevronDown, Loader2, Share2, AlertCircle,
} from 'lucide-react';
import { LyricsSourceTabs }       from '@/components/shared/LyricsSourceTabs';
import { VoiceOverPanel }          from '@/components/voice/VoiceOverPanel';
import { ScriptEditor, type ScriptEditorHandle } from '@/components/editor/ScriptEditor';
import { RegenerateBubbleMenu }    from '@/components/editor/RegenerateBubbleMenu';
import { VariantTabs }             from '@/components/editor/VariantTabs';
import {
    useGenerator,
    generatorOptions,
    type GeneratorOptionKey,
} from '@/hooks/useGenerator';
import { decodeScriptFromParam, encodeScriptToParam, buildShareUrl } from '@/lib/shareScript';

const optionLabels: Record<GeneratorOptionKey, string> = {
    mood: 'Mood', length: 'Length', style: 'Style', language: 'Language',
};

export default function GeneratorPage() {
    const t            = useTranslations('Generator');
    const params       = useParams();
    const searchParams = useSearchParams();
    const locale       = (params?.locale as string) || 'vi';

    const {
        lyrics, setLyrics,
        getFieldValue, updateField,
        result, setResult,
        error, isLoading,
        handleApplyPreset, handleGenerate,
        mood, length, style, outputLang,
    } = useGenerator({
        thinkingMessage:  t('thinkingMessage'),
        emptyLyricsAlert: t('emptyLyricsAlert'),
        apiError:         t('apiError'),
    });

    // ── Ref to Tiptap editor — source of truth for Copy/Share/Export ──
    const editorRef = useRef<ScriptEditorHandle>(null);

    // ── Shared script from URL ─────────────────────────────────────────
    const [sharedTitle, setSharedTitle] = useState<string | null>(null);
    useEffect(() => {
        const encoded = searchParams?.get('script');
        if (!encoded) return;
        const shared = decodeScriptFromParam(encoded);
        if (shared && shared.type === 'lyric') {
            setResult(shared.content);
            setSharedTitle(shared.title);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ── Helper: get current text from editor (may be user-edited) ──────
    const getLiveText = useCallback(() => {
        return editorRef.current?.getText() || result;
    }, [result]);

    // ── Copy ──────────────────────────────────────────────────────────
    const [copied, setCopied] = useState(false);
    async function handleCopy() {
        const text = getLiveText();
        if (!text) return;
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
    }

    // ── Share ─────────────────────────────────────────────────────────
    const [shared, setShared] = useState(false);
    async function handleShare() {
        const text = getLiveText();
        if (!text) return;
        const encoded = encodeScriptToParam({
            type: 'lyric',
            title: sharedTitle ?? 'Lyric Script · FARNESE.AI',
            content: text,
        });
        await navigator.clipboard.writeText(buildShareUrl(locale, 'generator', encoded));
        setShared(true);
        setTimeout(() => setShared(false), 2000);
    }

    // ── Variant pick → push into result (ScriptEditor will sync via prop) ─
    function handleVariantPick(content: string) {
        setResult(content);
    }

    const hasResult = Boolean(result);

    return (
        <div className="min-h-full px-6 py-8 sm:px-8 sm:py-10">

            {/* ── Page header ──────────────────────────────────────── */}
            <header className="mb-8 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="flex size-9 items-center justify-center rounded-xl bg-primary
                        text-primary-foreground shadow-[0_0_20px_var(--glow)]">
                        <WandSparkles className="size-4" aria-hidden />
                    </div>
                    <div>
                        <h1 className="text-base font-semibold leading-none">Lyric Generator</h1>
                        <p className="mt-1 text-xs text-muted-foreground">Tản văn & podcast từ lời bài hát</p>
                    </div>
                </div>
                <span className="hidden rounded-full border border-border bg-card px-3 py-1.5
                    font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground sm:block">
                    {t('liveBadge')}
                </span>
            </header>

            {/* ── Shared script banner ──────────────────────────────── */}
            {sharedTitle && (
                <div className="mb-6 flex items-center gap-3 rounded-2xl border border-accent/30 bg-accent/8 px-4 py-3">
                    <Share2 className="size-4 text-accent shrink-0" />
                    <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground">Script được chia sẻ</p>
                        <p className="text-[11px] text-muted-foreground truncate">{sharedTitle}</p>
                    </div>
                </div>
            )}

            {/* ── Quick preset ──────────────────────────────────────── */}
            <button
                type="button"
                onClick={handleApplyPreset}
                className="mb-6 w-full flex items-center gap-3 rounded-2xl border border-border
                    bg-gradient-to-r from-primary/8 to-secondary-container/5 px-4 py-3
                    text-left transition hover:border-accent/30 hover:shadow-[0_0_16px_var(--glow)]"
            >
                <Sparkles className="size-4 text-accent shrink-0" />
                <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">Series Độc Quyền — Quick Preset</p>
                    <p className="text-[11px] text-muted-foreground truncate">Mood: Melancholic · R&B Soul · Long</p>
                </div>
                <span className="ml-auto shrink-0 text-[10px] font-mono text-accent border border-accent/30 rounded-full px-2 py-0.5">Apply →</span>
            </button>

            {/* ── Main grid ────────────────────────────────────────── */}
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">

                {/* ── LEFT: Input form ──────────────────────────────── */}
                <form onSubmit={handleGenerate}
                    className="rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-xl shadow-black/10">

                    <div className="mb-4">
                        <label className="text-sm font-medium">{t('lyricsLabel')}</label>
                    </div>

                    <LyricsSourceTabs lyrics={lyrics} onLyricsChange={setLyrics} />

                    <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                        {(Object.entries(generatorOptions) as [GeneratorOptionKey, readonly string[]][]).map(
                            ([key, values]) => (
                                <div key={key} className="relative">
                                    <label htmlFor={`opt-${key}`}
                                        className="mb-1.5 block font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                                        {optionLabels[key]}
                                    </label>
                                    <select
                                        id={`opt-${key}`}
                                        value={getFieldValue(key)}
                                        onChange={e => updateField(key, e.target.value)}
                                        className="w-full appearance-none rounded-xl border border-input bg-background
                                            px-3 py-2.5 pr-8 text-sm outline-none
                                            focus:border-accent focus:ring-2 focus:ring-accent/20"
                                    >
                                        {values.map(v => <option key={v}>{v}</option>)}
                                    </select>
                                    <ChevronDown className="pointer-events-none absolute right-3 bottom-3 size-4 text-muted-foreground" />
                                </div>
                            )
                        )}
                    </div>

                    <button
                        type="submit"
                        disabled={isLoading}
                        className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-primary
                            px-5 py-3.5 text-sm font-semibold text-primary-foreground
                            shadow-[0_0_28px_var(--glow)] transition hover:-translate-y-0.5
                            hover:shadow-[0_0_38px_var(--glow)] disabled:opacity-70 disabled:hover:translate-y-0"
                    >
                        {isLoading
                            ? <Loader2 className="size-4 animate-spin text-accent" />
                            : <Sparkles className="size-4 text-accent" aria-hidden />
                        }
                        {isLoading ? t('generatingButton') : t('generateButton')}
                    </button>
                </form>

                {/* ── RIGHT: Output + Variants + VoiceOver ──────────── */}
                <div className="flex flex-col gap-4">
                    <section aria-labelledby="output-title"
                        className="flex flex-col rounded-3xl border border-border bg-card p-5 sm:p-6">

                        {/* Section header */}
                        <div className="mb-4 flex items-center justify-between">
                            <div>
                                <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.16em] text-accent">
                                    {t('outputEyebrow')}
                                </p>
                                <h2 id="output-title" className="text-base font-semibold">{t('outputTitle')}</h2>
                            </div>

                            {/* Action buttons — always read from editor */}
                            <div className="flex items-center gap-1">
                                <button onClick={handleShare}
                                    disabled={!hasResult || isLoading}
                                    title={shared ? 'Đã copy link!' : 'Chia sẻ script'}
                                    className="rounded-lg p-2 text-muted-foreground transition
                                        hover:bg-card hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed">
                                    {shared ? <Check className="size-4 text-accent" /> : <Share2 className="size-4" />}
                                </button>
                                <button onClick={handleCopy}
                                    disabled={!hasResult || isLoading}
                                    aria-label="Copy script"
                                    className="rounded-lg p-2 text-muted-foreground transition
                                        hover:bg-card hover:text-foreground disabled:opacity-30 disabled:cursor-not-allowed">
                                    {copied ? <Check className="size-4 text-accent" /> : <Copy className="size-4" />}
                                </button>
                            </div>
                        </div>

                        {/* Share toast */}
                        {shared && (
                            <div className="mb-4 flex items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 px-3 py-2">
                                <Share2 className="size-3.5 shrink-0 text-accent" />
                                <p className="text-xs text-accent font-medium">Đã copy link chia sẻ! ✨</p>
                            </div>
                        )}

                        {/* Error banner */}
                        {error && !isLoading && (
                            <div className="mb-4 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2.5">
                                <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                                <p className="text-xs leading-5 text-destructive">{error}</p>
                            </div>
                        )}

                        {/* Editor area */}
                        <div className="flex-1 rounded-2xl border border-border bg-secondary/50 p-4 min-h-[320px]">
                            {isLoading && !result ? (
                                /* Skeleton loading */
                                <div className="space-y-3 pt-1" aria-hidden>
                                    {['w-full','w-[88%]','w-[74%]','w-full','w-[92%]','w-[65%]','w-[96%]','w-[80%]'].map((w, i) => (
                                        <div key={i} className={`h-3 rounded-full bg-muted animate-pulse ${w}`}
                                            style={{ animationDelay: `${i * 60}ms` }} />
                                    ))}
                                </div>
                            ) : (
                                <>
                                    {/* BubbleMenu sits outside ScriptEditor but receives its editor instance */}
                                    <RegenerateBubbleMenu
                                        editor={editorRef.current?.editor ?? null}
                                        mood={mood}
                                    />
                                    <ScriptEditor
                                        ref={editorRef}
                                        content={result}
                                        placeholder={t('outputPlaceholder')}
                                        editable={!isLoading}
                                    />
                                </>
                            )}
                        </div>

                        <p className="mt-3 text-center text-xs text-muted-foreground">
                            {t('outputFooter')}
                        </p>
                    </section>

                    {/* ── Variant Tabs — only when we have lyrics + result ── */}
                    {hasResult && !isLoading && (
                        <VariantTabs
                            songLyrics={lyrics}
                            mood={mood}
                            length={length}
                            style={style}
                            outputLanguage={outputLang}
                            onSelectVariant={handleVariantPick}
                        />
                    )}

                    {/* ── Voice-Over ────────────────────────────────── */}
                    {hasResult && !isLoading && (
                        <VoiceOverPanel
                            scriptText={getLiveText()}
                            scriptTitle={sharedTitle ?? 'Lyric Generator · Voice-Over'}
                        />
                    )}
                </div>
            </div>
        </div>
    );
}