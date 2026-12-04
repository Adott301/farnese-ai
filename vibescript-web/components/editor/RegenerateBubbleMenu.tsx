'use client';

import { useState } from 'react';
import { type Editor } from '@tiptap/react';
import React from 'react';
import { RefreshCw, Loader2, AlertCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';

// BubbleMenu React component is in the /menus subpath in @tiptap/react v3
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { BubbleMenu } = require('@tiptap/react/menus') as {
    BubbleMenu: React.ComponentType<{
        editor: Editor;
        tippyOptions?: Record<string, unknown>;
        shouldShow?: (props: { editor: Editor }) => boolean;
        children: React.ReactNode;
    }>;
};

const REGENERATE_URL = 'http://127.0.0.1:5167/api/VibeScript/regenerate-section';

interface RegenerateBubbleMenuProps {
    editor: Editor | null;
    mood:   string;
}

export function RegenerateBubbleMenu({ editor, mood }: RegenerateBubbleMenuProps) {
    const tEditor = useTranslations('Editor');
    const [loading, setLoading] = useState(false);
    const [errMsg,  setErrMsg]  = useState<string | null>(null);

    // Narrow once — nested functions can safely reference `e` without null checks
    if (!editor) return null;
    const e = editor; // non-null alias for use inside closures

    /** Extract plain text from Tiptap JSON, preserving \n between paragraphs */
    function getPlainText(): string {
        const json = e.getJSON();
        return (json.content ?? [])
            .map(node => {
                if (node.type !== 'paragraph' || !node.content) return '';
                return (node.content as Array<{ type: string; text?: string }>)
                    .filter(c => c.type === 'text')
                    .map(c => c.text ?? '')
                    .join('');
            })
            .join('\n');
    }

    async function handleRegenerate() {
        const { from, to } = e.state.selection;
        if (from === to) return;

        const selectedText = e.state.doc.textBetween(from, to, '\n');
        if (!selectedText.trim()) return;

        const fullScript = getPlainText();

        setLoading(true);
        setErrMsg(null);

        try {
            const res = await fetch(REGENERATE_URL, {
                method:  'POST',
                headers: { 'Content-Type': 'application/json' },
                body:    JSON.stringify({
                    fullScript,
                    selectedText,
                    mood,
                    instruction: tEditor('rewriteInstruction'),
                }),
            });

            if (!res.ok) {
                const body = await res.text().catch(() => '');
                throw new Error(body || tEditor('serverError', { status: res.status }));
            }

            const data = await res.json() as { replacementText: string };
            if (!data.replacementText?.trim()) throw new Error(tEditor('emptyResultError'));

            // Replace only the selected range — surrounding text preserved
            e.chain()
                .focus()
                .deleteRange({ from, to })
                .insertContentAt(from, data.replacementText)
                .run();

        } catch (err) {
            const msg = err instanceof Error ? err.message : tEditor('cannotRegenerateError');
            setErrMsg(msg);
            setTimeout(() => setErrMsg(null), 4000);
        } finally {
            setLoading(false);
        }
    }

    return (
        <>
            <BubbleMenu
                editor={e}
                tippyOptions={{ duration: 100, placement: 'top-start' }}
                shouldShow={({ editor: se }: { editor: Editor }) => {
                    const { from, to } = se.state.selection;
                    return from !== to && !loading;
                }}
            >
                <div className="flex items-center gap-1.5 rounded-full border border-primary/40
                    bg-card/95 px-3 py-1.5 shadow-lg backdrop-blur-md">
                    <button
                        onClick={handleRegenerate}
                        disabled={loading}
                        className="flex items-center gap-1.5 text-[11px] font-semibold text-primary
                            hover:text-primary/80 disabled:opacity-50 disabled:cursor-wait transition"
                        title={tEditor('rewriteTooltip')}
                    >
                        {loading
                            ? <Loader2  className="size-3.5 animate-spin" />
                            : <RefreshCw className="size-3.5" />
                        }
                        {loading ? tEditor('rewritingBtn') : tEditor('regenerateBtn')}
                    </button>
                </div>
            </BubbleMenu>

            {/* Inline error — matches AlertCircle pattern used across project */}
            {errMsg && (
                <div className="mt-2 flex items-start gap-2 rounded-xl border border-destructive/30
                    bg-destructive/10 px-3 py-2">
                    <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                    <p className="text-[11px] leading-5 text-destructive">{errMsg}</p>
                </div>
            )}
        </>
    );
}
