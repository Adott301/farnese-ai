'use client';

import { useState } from 'react';
import { Layers, Loader2, RefreshCw, Check, ChevronRight, X } from 'lucide-react';
import { useTranslations } from 'next-intl';

const VARIANTS_URL = 'http://127.0.0.1:5167/api/VibeScript/generate-variants';

interface VariantTabsProps {
    songLyrics:     string;
    mood:           string;
    length:         string;
    style:          string;
    outputLanguage: string;
    /** Called when user confirms picking a variant */
    onSelectVariant: (content: string) => void;
}

export function VariantTabs({
    songLyrics, mood, length, style, outputLanguage, onSelectVariant,
}: VariantTabsProps) {
    const tEditor = useTranslations('Editor');
    const [open,      setOpen]      = useState(false);
    const [loading,   setLoading]   = useState(false);
    const [variants,  setVariants]  = useState<string[]>([]);
    const [activeTab, setActiveTab] = useState(0);
    const [error,     setError]     = useState<string | null>(null);
    const [progress,  setProgress]  = useState(0);

    async function handleGenerate() {
        if (!songLyrics.trim()) return;
        setLoading(true);
        setVariants([]);
        setError(null);
        setProgress(0);
        setOpen(true);

        // Fake incremental progress while waiting (backend runs 3 tasks in parallel)
        const fakeProgress = setInterval(() => {
            setProgress(p => Math.min(p + 1, 2));
        }, 1500);

        try {
            const res = await fetch(VARIANTS_URL, {
                method:  'POST',
                headers: { 'Content-Type': 'application/json' },
                body:    JSON.stringify({
                    songLyrics, mood, length, style,
                    outputLanguage,
                    variantCount: 3,
                }),
            });

            if (!res.ok) {
                const body = await res.text().catch(() => '');
                throw new Error(body || tEditor('serverError', { status: res.status }));
            }

            const data = await res.json() as { variants: string[] };
            if (!data.variants?.length) throw new Error(tEditor('noVariantsError'));

            setVariants(data.variants);
            setProgress(3);
            setActiveTab(0);
        } catch (err) {
            setError(err instanceof Error ? err.message : tEditor('createVariantsError'));
            setOpen(false);
        } finally {
            clearInterval(fakeProgress);
            setLoading(false);
        }
    }

    function handlePick() {
        const picked = variants[activeTab];
        if (!picked) return;
        onSelectVariant(picked);
        // Close panel after picking
        setOpen(false);
        setVariants([]);
    }

    // ── Preview: first 2 lines of a variant ──────────────────────
    function preview(text: string): string {
        const lines = text.split('\n').filter(l => l.trim()).slice(0, 2);
        return lines.join(' ').slice(0, 140) + (lines.join(' ').length > 140 ? '…' : '');
    }

    return (
        <div className="mt-2">
            {/* ── Trigger button ───────────────────────────── */}
            {!open && (
                <button
                    onClick={handleGenerate}
                    disabled={loading || !songLyrics.trim()}
                    className="flex items-center gap-2 rounded-xl border border-border bg-card
                        px-4 py-2.5 text-xs font-medium text-muted-foreground
                        hover:border-primary/30 hover:text-primary hover:bg-primary/5
                        disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                    {loading
                        ? <Loader2 className="size-3.5 animate-spin text-primary" />
                        : <Layers   className="size-3.5" />
                    }
                    {tEditor('moreVariantsBtn')}
                </button>
            )}

            {/* ── Loading state ─────────────────────────────── */}
            {open && loading && (
                <div className="rounded-2xl border border-border bg-card p-5">
                    <div className="flex items-center justify-between mb-4">
                        <p className="text-xs font-medium text-foreground/70 flex items-center gap-2">
                            <Loader2 className="size-3.5 animate-spin text-primary" />
                            {tEditor('generatingVariants')}
                        </p>
                        <p className="font-mono text-[10px] text-primary">{progress}/3</p>
                    </div>
                    <div className="flex gap-2">
                        {[0, 1, 2].map(i => (
                            <div key={i} className="flex-1">
                                <div className={`h-1 rounded-full transition-all duration-700 ${
                                    progress > i ? 'bg-primary' : 'bg-muted animate-pulse'
                                }`} />
                                <p className="font-mono text-[9px] text-center text-muted-foreground/40 mt-1">
                                    {tEditor('variantLabel', { index: i + 1 })}
                                </p>
                            </div>
                        ))}
                    </div>
                    {/* ── Skeleton rows ── */}
                    <div className="mt-4 space-y-2">
                        {['w-full', 'w-[85%]', 'w-[70%]'].map((w, i) => (
                            <div key={i} className={`h-2.5 rounded-full bg-muted animate-pulse ${w}`}
                                style={{ animationDelay: `${i * 120}ms` }} />
                        ))}
                    </div>
                </div>
            )}

            {/* ── Error ─────────────────────────────────────── */}
            {error && (
                <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    {error}
                </div>
            )}

            {/* ── Variants panel ────────────────────────────── */}
            {open && !loading && variants.length > 0 && (
                <div className="rounded-2xl border border-border bg-card overflow-hidden">

                    {/* Header */}
                    <div className="flex items-center justify-between px-5 py-3 border-b border-border">
                        <div className="flex items-center gap-2">
                            <Layers className="size-3.5 text-primary" />
                            <p className="text-xs font-semibold text-foreground/80">{tEditor('variantsHeader')}</p>
                            <span className="font-mono text-[10px] text-muted-foreground/50">
                                {tEditor('variantsTempHint')}
                            </span>
                        </div>
                        <button
                            onClick={() => { setOpen(false); setVariants([]); }}
                            className="rounded-lg p-1 text-muted-foreground/40 hover:text-foreground hover:bg-muted transition"
                            title={tEditor('closeBtn')}
                        >
                            <X className="size-4" />
                        </button>
                    </div>

                    {/* Tab bar */}
                    <div className="flex border-b border-border">
                        {variants.map((_, idx) => (
                            <button
                                key={idx}
                                onClick={() => setActiveTab(idx)}
                                className={`flex-1 px-3 py-2.5 text-xs font-medium transition ${
                                    activeTab === idx
                                        ? 'text-primary border-b-2 border-primary bg-primary/5'
                                        : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                                }`}
                            >
                                {tEditor('variantLabel', { index: idx + 1 })}
                                {/* Preview text in inactive tabs */}
                                {activeTab !== idx && (
                                    <p className="text-[10px] text-muted-foreground/40 font-normal truncate mt-0.5 max-w-[120px] mx-auto">
                                        {preview(variants[idx])}
                                    </p>
                                )}
                            </button>
                        ))}
                    </div>

                    {/* Active variant content */}
                    <div className="p-5">
                        <div className="rounded-xl border border-border bg-secondary/50 p-4 max-h-[320px] overflow-y-auto">
                            <pre className="whitespace-pre-wrap font-mono text-xs leading-7 text-foreground/80">
                                {variants[activeTab]}
                            </pre>
                        </div>

                        {/* Pick action */}
                        <div className="flex items-center justify-between mt-4">
                            <p className="text-[11px] text-muted-foreground/50">
                                {tEditor('pickVariantHint')}
                            </p>
                            <button
                                onClick={handlePick}
                                className="flex items-center gap-1.5 rounded-xl bg-primary/15 border border-primary/30
                                    px-4 py-2 text-xs font-semibold text-primary
                                    hover:bg-primary/25 hover:border-primary/50 transition"
                            >
                                <Check className="size-3.5" />
                                {tEditor('useThisVariantBtn')}
                                <ChevronRight className="size-3.5" />
                            </button>
                        </div>

                        {/* Re-generate */}
                        <button
                            onClick={handleGenerate}
                            className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground/50
                                hover:text-muted-foreground transition"
                        >
                            <RefreshCw className="size-3" /> {tEditor('regenerateVariantsBtn')}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
