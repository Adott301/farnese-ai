'use client';

import {
    useEditor,
    EditorContent,
    type Editor,
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import { useEffect, useImperativeHandle, forwardRef } from 'react';

// ── Public ref handle ─────────────────────────────────────
export interface ScriptEditorHandle {
    /** Live Tiptap editor instance — use to mount BubbleMenu, call getText(), etc. */
    editor: Editor | null;
    /** Current plain-text content with proper newlines */
    getText: () => string;
}

interface ScriptEditorProps {
    /** Plain-text content (newlines as \n). Updated from outside when AI generates. */
    content:     string;
    placeholder?: string;
    /** Called on every keystroke with the current plain text */
    onChange?:   (text: string) => void;
    editable?:   boolean;
}

/**
 * Tiptap-based rich text editor for script output.
 * Exposes a ref (ScriptEditorHandle) so parents can:
 *   - access the live Editor instance for BubbleMenu
 *   - call getText() to get user-edited content for Copy/Share/Export
 */
export const ScriptEditor = forwardRef<ScriptEditorHandle, ScriptEditorProps>(
    function ScriptEditor(
        { content, placeholder = 'Script sẽ xuất hiện tại đây…', onChange, editable = true },
        ref,
    ) {
        const editor = useEditor({
            extensions: [
                StarterKit.configure({ heading: false, codeBlock: false }),
                Placeholder.configure({ placeholder }),
            ],
            // Disable SSR immediate rendering to avoid hydration mismatch
            immediatelyRender: false,
            // Convert plain text → paragraphs on mount
            content: contentToHtml(content),
            editable,
            editorProps: {
                attributes: {
                    // Match exactly the old <pre> styling
                    class: 'outline-none font-mono text-xs leading-7 text-foreground/80 whitespace-pre-wrap min-h-[240px]',
                },
            },
            onUpdate({ editor: e }) {
                onChange?.(plainText(e));
            },
        });

        // ── Expose handle via ref ────────────────────────────
        useImperativeHandle(ref, () => ({
            editor: editor ?? null,
            getText: () => (editor ? plainText(editor) : ''),
        }), [editor]);

        // ── Sync external content changes (AI generate / variant pick) ──
        useEffect(() => {
            if (!editor) return;
            const current = plainText(editor);
            if (current === content) return;
            // Preserve cursor only when user hasn't changed content
            editor.commands.setContent(contentToHtml(content));
        // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [content]);

        // ── Sync editable flag ───────────────────────────────
        useEffect(() => {
            if (!editor) return;
            editor.setEditable(editable);
        }, [editor, editable]);

        if (!editor) return null;

        return <EditorContent editor={editor} />;
    },
);

// ── Helpers ───────────────────────────────────────────────

/** Convert plain text (with \n line breaks) to Tiptap paragraph HTML */
function contentToHtml(text: string): string {
    if (!text.trim()) return '<p></p>';
    return text
        .split('\n')
        .map(line => `<p>${escapeHtml(line) || '<br/>'}</p>`)
        .join('');
}

/** Extract plain text from editor, preserving paragraph breaks as \n */
function plainText(editor: Editor): string {
    const json = editor.getJSON();
    if (!json.content) return '';
    return json.content
        .map((node) => {
            if (node.type === 'paragraph') {
                if (!node.content) return '';
                return (node.content as Array<{ type: string; text?: string }>)
                    .filter(c => c.type === 'text')
                    .map(c => c.text ?? '')
                    .join('');
            }
            return '';
        })
        .join('\n')
        .replace(/\n+$/, '');
}

function escapeHtml(s: string): string {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}
