'use client';

import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { saveRecentProject } from './useRecentProjects';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';

export const generatorOptions = {
    mood:     ['Dreamy', 'Energetic', 'Melancholic', 'Hopeful', 'Mysterious'],
    length:   ['Short', 'Medium', 'Long'],
    style:    ['Indie Pop', 'R&B Soul', 'Acoustic Folk', 'Synthwave', 'Alt Rock'],
    language: [
        'Vietnamese',
        'English',
        'Chinese',
        'Japanese',
        'Korean',
        'French',
        'German',
        'Spanish',
        'Portuguese',
        'Russian',
    ],
} as const;

export type GeneratorOptionKey = keyof typeof generatorOptions;

export const API_URL = 'http://127.0.0.1:5167/api/VibeScript/generate';

interface UseGeneratorMessages {
    thinkingMessage:  string;
    emptyLyricsAlert: string;
    apiError:         string;
}

/* ── Core fetch helper (reusable cho multi-variant) ─── */
export async function fetchGeneratedScript(
    payload: {
        songLyrics:     string;
        mood:           string;
        length:         string;
        style:          string;
        outputLanguage: string;
    },
    token?: string | null
): Promise<string> {
    const response = await fetch(API_URL, {
        method:  'POST',
        headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body:    JSON.stringify(payload),
    });
    if (handleUnauthorized401(response.status)) {
        throw new Error('Phiên đăng nhập đã hết hạn.');
    }
    if (!response.ok) {
        let errorMessage = `Lỗi từ server: ${response.status}`;
        try {
            const errorData = await response.json();
            if (errorData?.message) errorMessage = errorData.message;
        } catch {
            // Response không phải JSON — dùng text fallback
            const bodyText = await response.text().catch(() => '');
            if (bodyText) errorMessage = bodyText;
        }
        throw new Error(errorMessage);
    }
    const data = await response.json();
    return data.script as string;
}

export function useGenerator(messages: UseGeneratorMessages) {
    const { data: session } = useSession();
    const [lyrics,     setLyrics]     = useState('');
    const [mood,       setMood]       = useState('Dreamy');
    const [length,     setLength]     = useState('Medium');
    const [style,      setStyle]      = useState('Indie Pop');
    const [outputLang, setOutputLang] = useState('Vietnamese');

    const [result,    setResult]    = useState('');
    const [error,     setError]     = useState<string | null>(null);
    const [copied,    setCopied]    = useState(false);
    const [isLoading, setIsLoading] = useState(false);

    function getFieldValue(key: GeneratorOptionKey) {
        return { mood, length, style, language: outputLang }[key];
    }

    function updateField(key: GeneratorOptionKey, value: string) {
        const setters: Record<GeneratorOptionKey, (v: string) => void> = {
            mood:     setMood,
            length:   setLength,
            style:    setStyle,
            language: setOutputLang,
        };
        setters[key](value);
    }

    function handleApplyPreset() {
        setMood('Melancholic');
        setLength('Long');
        setStyle('R&B Soul');
        setOutputLang('Vietnamese');
    }

    /* ── Build payload from current state ──────────── */
    function buildPayload(overrideLyrics?: string) {
        return {
            songLyrics:     overrideLyrics ?? lyrics,
            mood, length, style,
            outputLanguage: outputLang,
        };
    }

    async function handleGenerate(event: React.FormEvent) {
        event.preventDefault();
        if (!lyrics.trim()) { alert(messages.emptyLyricsAlert); return; }

        setIsLoading(true);
        setError(null);
        try {
            const script = await fetchGeneratedScript(buildPayload(), session?.accessToken);
            setResult(script);
            await saveRecentProject('lyric', script, undefined, session?.accessToken, session?.user?.id);
        } catch (err) {
            setError(err instanceof Error ? err.message : messages.apiError);
            console.error('[useGenerator]', err);
        } finally {
            setIsLoading(false);
        }
    }

    /* ── Rewrite a selected section ────────────────── */
    async function handleRewrite(selectedText: string, tone: string): Promise<string> {
        // Tạo lyrics giả từ đoạn đang chọn + yêu cầu rewrite
        const rewritePayload = {
            ...buildPayload(),
            songLyrics: `[REWRITE REQUEST - Tone: ${tone}]\n${selectedText}`,
            length:     'Short',
        };
        return fetchGeneratedScript(rewritePayload, session?.accessToken);
    }

    async function handleCopy() {
        if (!result) return;
        await navigator.clipboard.writeText(result);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
    }

    return {
        lyrics, setLyrics,
        getFieldValue, updateField,
        result, setResult,
        error,
        copied,
        isLoading,
        handleApplyPreset,
        handleGenerate,
        handleRewrite,
        handleCopy,
        buildPayload,
        mood, length, style, outputLang,
    };
}