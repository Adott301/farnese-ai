'use client';

import { useState, useRef, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { 
    Check, Copy, Share2, AlertCircle, Download, 
    FileText, X, Edit3, Sparkles 
} from 'lucide-react';
import { useParams } from 'next/navigation';
import { encodeScriptToParam, buildShareUrl } from '@/lib/shareScript';
import { ScriptEditor, type ScriptEditorHandle } from '@/components/editor/ScriptEditor';

export interface RadioScriptOutputProps {
    result:    string;
    error?:    string | null;
    copied:    boolean;
    isLoading: boolean;
    onCopy:    () => void;
    onChange?: (text: string) => void;
}

/**
 * Lọc bỏ toàn bộ các ký hiệu kỹ thuật như [PAUSE 2s], [MUSIC FADE IN], [BEAT DROP],
 * cùng các tiền tố nhãn vai trò như "HOST:" để tạo văn bản thuần túy cho người đọc.
 */
export function cleanScriptForExport(text: string): string {
    if (!text) return '';
    return text
        .replace(/\[[^\]]*\]/g, '')
        .replace(/^[ \t]*HOST\s*:\s*/gim, '')
        .replace(/\bHOST\s*:\s*/gi, '')
        .split('\n')
        .map(line => line.trim())
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

export function RadioScriptOutput({
    result,
    error,
    copied,
    isLoading,
    onCopy,
    onChange,
}: RadioScriptOutputProps) {
    const tOutput = useTranslations('RadioOutput');
    const [shared, setShared] = useState(false);
    const [exported, setExported] = useState(false);
    const editorRef = useRef<ScriptEditorHandle>(null);

    const params = useParams();
    const locale = (params?.locale as string) || 'vi';

    // Lấy nội dung trực tiếp từ editor nếu có, fallback về result
    const getCurrentText = () => {
        return editorRef.current?.getText() || result;
    };

    async function handleShare() {
        const text = getCurrentText();
        if (!text) return;
        const encoded = encodeScriptToParam({
            type:    'radio',
            title:   'Radio Script · FARNESE.AI',
            content: text,
        });
        const url = buildShareUrl(locale, 'generator/radio', encoded);
        await navigator.clipboard.writeText(url);
        setShared(true);
        setTimeout(() => setShared(false), 2000);
    }

    function handleExportText(format: 'txt' | 'md' = 'txt') {
        const text = getCurrentText();
        if (!text) return;
        const cleanedText = cleanScriptForExport(text);
        const mimeType = format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
        const blob = new Blob([cleanedText], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const timestamp = new Date().toISOString().slice(0, 10);
        a.download = `radio-script-${timestamp}.${format}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        setExported(true);
        setTimeout(() => setExported(false), 2500);
    }

    return (
        <section className="flex min-h-[30rem] flex-col rounded-3xl border border-border bg-card p-5 sm:p-7 shadow-sm">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <p className="font-mono text-[0.625rem] uppercase tracking-[0.16em] text-accent">
                            {tOutput('eyebrow')}
                        </p>
                        {result && !isLoading && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 border border-primary/20 px-2 py-0.5 text-[0.625rem] font-medium text-primary">
                                <Edit3 className="size-2.5" /> {tOutput('editableBadge')}
                            </span>
                        )}
                    </div>
                    <h2 className="text-lg font-medium">{tOutput('title')}</h2>
                </div>

                {/* Action buttons — Export Text, Share, Copy */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {/* Export (.txt) */}
                    <button
                        type="button"
                        onClick={() => handleExportText('txt')}
                        disabled={!result || isLoading}
                        title={exported ? tOutput('exported') : tOutput('exportTxt')}
                        className="flex items-center gap-1.5 rounded-xl border border-border/80 bg-secondary/60 px-3.5 py-1.5 text-xs font-medium text-foreground whitespace-nowrap transition hover:border-primary/50 hover:bg-primary/10 hover:text-primary disabled:cursor-not-allowed disabled:opacity-30"
                    >
                        {exported ? (
                            <>
                                <Check className="size-3.5 text-accent" />
                                <span className="hidden sm:inline text-accent">{tOutput('exported')}</span>
                            </>
                        ) : (
                            <>
                                <Download className="size-3.5" />
                                <span className="hidden sm:inline">{tOutput('export')}</span>
                            </>
                        )}
                    </button>

                    {/* Share */}
                    <button
                        type="button"
                        onClick={handleShare}
                        disabled={!result || isLoading}
                        title={shared ? tOutput('shared') : tOutput('share')}
                        className="rounded-xl border border-border/80 bg-secondary/60 p-2 text-muted-foreground whitespace-nowrap transition hover:border-border hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30"
                    >
                        {shared
                            ? <Check  className="size-4 text-accent" />
                            : <Share2 className="size-4" />
                        }
                    </button>

                    {/* Copy */}
                    <button
                        type="button"
                        onClick={onCopy}
                        disabled={!result || isLoading}
                        title={copied ? tOutput('copied') : tOutput('copy')}
                        className="rounded-xl border border-border/80 bg-secondary/60 p-2 text-muted-foreground whitespace-nowrap transition hover:border-border hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30"
                    >
                        {copied ? <Check className="size-4 text-accent" /> : <Copy className="size-4" />}
                    </button>
                </div>
            </div>

            {/* Error Banner */}
            {error && (
                <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-destructive/40 bg-destructive/10 p-3.5 text-xs leading-5 text-destructive animate-in fade-in duration-200">
                    <AlertCircle className="size-4 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                        <strong className="font-semibold block mb-0.5">{tOutput('errorTitle')}</strong>
                        <span>{error}</span>
                    </div>
                </div>
            )}

            {/* Export Text feedback toast */}
            {exported && (
                <div className="mb-4 flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 animate-in fade-in duration-200">
                    <FileText className="size-3.5 shrink-0 text-primary" />
                    <p className="text-xs text-primary font-medium">{tOutput('exportedToast')}</p>
                </div>
            )}

            {/* Share feedback toast */}
            {shared && (
                <div className="mb-4 flex items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 animate-in fade-in duration-200">
                    <Share2 className="size-3.5 shrink-0 text-accent" />
                    <p className="text-xs text-accent font-medium">{tOutput('sharedToast')}</p>
                </div>
            )}

            {/* Main Content Area (Tiptap Editable Container) */}
            <div className="group/editor relative flex-1 min-w-0 break-words rounded-2xl border border-border bg-background p-5 text-sm leading-7 text-foreground/90 overflow-y-auto min-h-[20rem] max-h-[32.5rem] transition-all hover:border-primary/40 focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/20">
                {isLoading ? (
                    <div className="flex h-48 flex-col items-center justify-center gap-3 text-muted-foreground">
                        <div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                        <p className="text-xs">{tOutput('generatingWait')}</p>
                    </div>
                ) : result ? (
                    <>
                        <ScriptEditor
                            ref={editorRef}
                            content={result}
                            placeholder={tOutput('placeholder')}
                            editable={!isLoading}
                            onChange={(text) => {
                                onChange?.(text);
                            }}
                        />
                    </>
                ) : (
                    <div className="flex h-48 flex-col items-center justify-center text-center text-xs text-muted-foreground">
                        <p>{tOutput('placeholder')}</p>
                        <p className="mt-1 text-[0.6875rem] opacity-70">{tOutput('placeholderSub')}</p>
                    </div>
                )}
            </div>
            
            {result && !isLoading && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[0.6875rem] text-muted-foreground px-1">
                    <span className="flex items-center gap-1 text-muted-foreground/80">
                        <Sparkles className="size-3 text-primary/70 shrink-0" />
                        <span>{tOutput('editableHint')}</span>
                    </span>
                    <span
                        className={`font-mono text-xs px-2.5 py-0.5 rounded-md border transition-colors shrink-0 ${
                            result.length >= 2800
                                ? 'border-destructive/40 bg-destructive/10 text-destructive font-semibold'
                                : result.length >= 2500
                                ? 'border-amber-500/40 bg-amber-500/10 text-amber-500 font-medium'
                                : 'border-border/60 bg-muted/30 text-muted-foreground'
                        }`}
                        title="Số ký tự kịch bản hiện tại"
                    >
                        {result.length}/3000
                    </span>
                </div>
            )}
        </section>
    );
}
