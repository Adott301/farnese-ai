'use client';

import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { saveRecentProject } from './useRecentProjects';
import { useCredits } from '@/ui/CreditContext';
import { readApiErrorWithCreditCheck } from '@/lib/creditErrors';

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

export interface RadioWarningItem {
    code: string;
    params?: Record<string, string>;
    message?: string;
}

export interface FlaggedLyricsLine {
    lineNo: number;
    text: string;
    status: string;
}

export interface ExtractedLyricsMeta {
    lyricsRaw?: string;
    sourceType?: string;
    confidence?: string;
    requiresUserReview?: boolean;
    videoTitle?: string;
    platform?: string;
}

const API_URL = 'http://127.0.0.1:5167/api/RadioScript/generate';

interface UseRadioScriptMessages {
    thinkingMessage:  string;
    emptyLyricsAlert: string;
    apiError:         string;
    unreliableLyricsFallback?: string;
    noCreditDeductedNotice?: string;
    missingThemeAlert?: string;
}

export function useRadioScript(messages: UseRadioScriptMessages) {
    const { data: session } = useSession();
    const { refreshCredits, notifyInsufficientCredits } = useCredits();
    const token = session?.accessToken || (session as unknown as { token?: string })?.token;
    const [lyrics,    setLyrics]    = useState('');
    const [lyricsRaw, setLyricsRaw] = useState('');
    const [sourceType, setSourceType] = useState('manual_input');
    const [confidence, setConfidence] = useState('high');
    const [requiresUserReview, setRequiresUserReview] = useState(false);
    const [videoTitle, setVideoTitle] = useState('');
    const [platform, setPlatform] = useState('');

    const [mood,      setMood]      = useState('Dreamy');
    const [length,    setLength]    = useState('Medium');
    const [style,     setStyle]     = useState('Indie Pop');
    const [language,  setLanguage]  = useState('Vietnamese');

    const [result,    setResult]    = useState('');
    const [warnings,  setWarnings]  = useState<string[]>([]);
    const [warningCodes, setWarningCodes] = useState<RadioWarningItem[]>([]);
    const [error,     setError]     = useState<string | null>(null); // ← tách riêng
    const [isUnreliableError, setIsUnreliableError] = useState(false);
    const [showThemeFallback, setShowThemeFallback] = useState(false);
    const [userTheme, setUserTheme] = useState('');
    const [copied,    setCopied]    = useState(false);
    const [isLoading, setIsLoading] = useState(false);

    function applyExtractionMeta(meta: ExtractedLyricsMeta) {
        setLyricsRaw(meta.lyricsRaw ?? '');
        setSourceType(meta.sourceType || 'manual_input');
        setConfidence(meta.confidence || 'high');
        setRequiresUserReview(Boolean(meta.requiresUserReview));
        setVideoTitle(meta.videoTitle ?? '');
        setPlatform(meta.platform ?? '');
        setIsUnreliableError(false);
    }

    function markManualEdit() {
        setSourceType('manual_input');
        setConfidence('high');
        setRequiresUserReview(false);
        setLyricsRaw('');
        setIsUnreliableError(false);
    }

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

    async function submitGenerate(override?: { forceThemeOnly?: boolean; userTheme?: string }) {
        const forceTheme = Boolean(override?.forceThemeOnly);
        const resolvedTheme = (override?.userTheme ?? userTheme).trim();

        if (!lyrics.trim() && !(forceTheme && resolvedTheme)) {
            alert(messages.emptyLyricsAlert);
            return;
        }

        if (forceTheme && !resolvedTheme && !videoTitle.trim()) {
            setError(messages.missingThemeAlert || 'Please enter a general theme before generating.');
            return;
        }

        setIsLoading(true);
        setError(null); // xóa lỗi cũ khi bắt đầu generate lại
        setIsUnreliableError(false);

        try {
            const payloadLyrics = sourceType !== 'manual_input' && lyricsRaw
                ? lyricsRaw
                : lyrics;

            const response = await fetch(API_URL, {
                method:  'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body:    JSON.stringify({
                    songLyrics:     payloadLyrics,
                    video_title:    videoTitle || undefined,
                    platform:       platform || undefined,
                    source_type:    sourceType,
                    confidence,
                    forceThemeOnly: forceTheme,
                    userTheme:      forceTheme ? resolvedTheme : undefined,
                    mood,
                    length,
                    duration:       length, // backwards compatibility
                    style,
                    language,
                    outputLanguage: language, // backwards compatibility
                }),
            });

            if (!response.ok) {
                if (response.status === 401 && typeof window !== 'undefined') {
                    const seg = window.location.pathname.split('/')[1] || 'vi';
                    window.location.href = `/${seg}/login?reason=session_expired`;
                    return;
                }
                const errJson = await response.clone().json().catch(() => null);
                if (response.status === 422 && errJson?.code === 'LYRICS_UNRELIABLE') {
                    const baseMsg = errJson.message || messages.unreliableLyricsFallback || 'The extracted lyrics are not reliable enough yet.';
                    const noDeductMsg = messages.noCreditDeductedNotice || 'No credits were deducted.';
                    setIsUnreliableError(true);
                    setError(`${baseMsg} ${noDeductMsg}`);
                    refreshCredits();
                    return;
                }

                if (response.status === 422 || response.status === 400) {
                    refreshCredits();
                }

                const errMsg = await readApiErrorWithCreditCheck(
                    response,
                    messages.apiError,
                    notifyInsufficientCredits
                );
                throw new Error(errMsg);
            }

            const data = await response.json();
            setResult(data.script);
            setWarnings(Array.isArray(data.warnings) ? data.warnings : []);
            setWarningCodes(Array.isArray(data.warningCodes) ? data.warningCodes : []);
            setShowThemeFallback(false);
            setIsUnreliableError(false);
            refreshCredits();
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

    async function handleGenerate(event: React.FormEvent) {
        event.preventDefault();
        await submitGenerate();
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
        lyricsRaw,
        sourceType,
        confidence,
        requiresUserReview,
        videoTitle,
        applyExtractionMeta,
        markManualEdit,
        mood,
        length,
        style,
        language,
        getFieldValue,
        updateField,
        result,
        setResult,
        warnings,
        warningCodes,
        error,      // ← export để component hiển thị banner lỗi riêng
        isUnreliableError,
        showThemeFallback,
        setShowThemeFallback,
        userTheme,
        setUserTheme,
        submitGenerate,
        copied,
        isLoading,
        handleGenerate,
        handleCopy,
    };
}