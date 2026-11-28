'use client';

import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { saveRecentProject } from './useRecentProjects';

export const radioScriptOptions = {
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

export type RadioScriptOptionKey = keyof typeof radioScriptOptions;

const API_URL = 'http://127.0.0.1:5167/api/RadioScript/generate';

interface UseRadioScriptMessages {
    thinkingMessage:  string;
    emptyLyricsAlert: string;
    apiError:         string;
}

export function useRadioScript(messages: UseRadioScriptMessages) {
    const { data: session } = useSession();
    const [lyrics,    setLyrics]    = useState('');
    const [mood,      setMood]      = useState('Dreamy');
    const [length,    setLength]    = useState('Medium');
    const [style,     setStyle]     = useState('Indie Pop');
    const [language,  setLanguage]  = useState('Vietnamese');

    const [result,    setResult]    = useState('');
    const [error,     setError]     = useState<string | null>(null); // ← tách riêng
    const [copied,    setCopied]    = useState(false);
    const [isLoading, setIsLoading] = useState(false);

    function getFieldValue(key: RadioScriptOptionKey) {
        return { mood, length, style, language }[key];
    }

    function updateField(key: RadioScriptOptionKey, value: string) {
        const setters: Record<RadioScriptOptionKey, (v: string) => void> = {
            mood:     setMood,
            length:   setLength,
            style:    setStyle,
            language: setLanguage,
        };
        setters[key]?.(value);
    }

    async function handleGenerate(event: React.FormEvent) {
        event.preventDefault();

        if (!lyrics.trim()) {
            alert(messages.emptyLyricsAlert);
            return;
        }

        setIsLoading(true);
        setError(null); // xóa lỗi cũ khi bắt đầu generate lại

        try {
            const response = await fetch(API_URL, {
                method:  'POST',
                headers: { 'Content-Type': 'application/json' },
                body:    JSON.stringify({
                    songLyrics:     lyrics,
                    mood,
                    length,
                    duration:       length, // backwards compatibility
                    style,
                    language,
                    outputLanguage: language, // backwards compatibility
                }),
            });

            if (!response.ok) {
                const bodyText = await response.text().catch(() => '');
                throw new Error(bodyText || `Lỗi từ server: ${response.status}`);
            }

            const data = await response.json();
            setResult(data.script);
            // Lưu vào Recent Projects ngay sau khi generate thành công
            await saveRecentProject('radio', data.script, undefined, session?.accessToken, session?.user?.id);
        } catch (err) {
            // Không ghi đè result — giữ kết quả cũ để người dùng không mất dữ liệu
            const msg =
                err instanceof Error
                    ? err.message
                    : messages.apiError;
            setError(msg);
            console.error('[useRadioScript] fetch error:', err);
        } finally {
            setIsLoading(false);
        }
    }

    async function handleCopy() {
        if (!result) return;
        await navigator.clipboard.writeText(result);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
    }

    return {
        lyrics,
        setLyrics,
        mood,
        length,
        style,
        language,
        getFieldValue,
        updateField,
        result,
        setResult,
        error,      // ← export để component hiển thị banner lỗi riêng
        copied,
        isLoading,
        handleGenerate,
        handleCopy,
    };
}