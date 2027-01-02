'use client';

import { useState, useEffect, useRef } from 'react';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';
import { useSession } from 'next-auth/react';
import { useCredits } from '@/ui/CreditContext';
import { readApiErrorWithCreditCheck } from '@/lib/creditErrors';

interface VoiceOption {
    voiceId: string;
    name: string;
    isPremium: boolean;
    description?: string;
    gender?: string;
    previewUrl?: string;
}

const API_BASE = `${(process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167').replace(/\/$/, '')}/api/Voice`;

interface UseVoiceOverMessages {
    formatServerError?: (status: number) => string;
    synthesizeError?: string;
}

export function useVoiceOver(defaultVoiceId?: string | null, messages?: UseVoiceOverMessages) {
    const { data: session } = useSession();
    const { refreshCredits, notifyInsufficientCredits } = useCredits();
    const token = session?.accessToken || (session as unknown as { token?: string })?.token;

    const [voices,          setVoices]          = useState<VoiceOption[]>([]);
    const [isLoadingVoices, setIsLoadingVoices] = useState(false);
    const [selectedVoiceId, setSelectedVoiceId] = useState('');
    const [audioUrl,        setAudioUrl]        = useState<string | null>(null);
    const [duration,        setDuration]        = useState<string | null>(null);
    const [durationSeconds, setDurationSeconds] = useState<number | null>(null);
    const [isSynthesizing,  setIsSynthesizing]  = useState(false);
    const [error,           setError]           = useState<string | null>(null);

    // Giữ ref tới audioUrl hiện tại để revoke đúng URL cũ trong cleanup
    const audioUrlRef = useRef<string | null>(null);
    const hasManualSelectionRef = useRef(false);

    const handleSelectVoiceId = (voiceId: string) => {
        hasManualSelectionRef.current = true;
        setSelectedVoiceId(voiceId);
    };

    /* ── Mục 3 (M4): Fetch voices với AbortController ──────────────
       Cleanup abort() khi component unmount để tránh setState
       trên unmounted component                                      */
    useEffect(() => {
        if (!token) {
            setIsLoadingVoices(false);
            return;
        }
        const controller = new AbortController();
        setIsLoadingVoices(true);

        fetch(`${API_BASE}/voices`, {
            signal: controller.signal,
            headers: { Authorization: `Bearer ${token}` },
        })
            .then((res) => {
                if (handleUnauthorized401(res.status)) return [];
                return res.ok ? res.json() : [];
            })
            .then((data: VoiceOption[]) => {
                if (!Array.isArray(data)) return;
                setVoices(data);
                if (data.length > 0) {
                    const matched = defaultVoiceId
                        ? data.find((v) => v.voiceId === defaultVoiceId)
                        : undefined;
                    setSelectedVoiceId(matched ? matched.voiceId : data[0].voiceId);
                }
            })
            .catch((err) => {
                if (err instanceof Error && err.name === 'AbortError') return;
                setVoices([]);
            })
            .finally(() => {
                if (!controller.signal.aborted) setIsLoadingVoices(false);
            });

        return () => controller.abort();
    }, [token]);

    // Đồng bộ DefaultVoiceId khi profile/session tải xong sau danh sách giọng
    useEffect(() => {
        if (!defaultVoiceId || hasManualSelectionRef.current || voices.length === 0) return;
        const matched = voices.find((v) => v.voiceId === defaultVoiceId);
        if (matched) {
            setSelectedVoiceId(matched.voiceId);
        }
    }, [defaultVoiceId, voices]);

    /* ── Mục 2 (M1): Revoke blob URL khi audioUrl đổi hoặc unmount ─
       Chỉ revoke blob: URLs (không revoke URL thông thường nếu sau
       này source thay đổi), tránh memory leak tích lũy              */
    useEffect(() => {
        audioUrlRef.current = audioUrl;

        return () => {
            const url = audioUrlRef.current;
            if (url?.startsWith('blob:')) {
                URL.revokeObjectURL(url);
            }
        };
    }, [audioUrl]);

    /* ── Generate voice-over ─────────────────────────────────────── */
    async function generateVoiceOver(text: string): Promise<{ blob: Blob; durationSeconds: number | null } | null> {
        if (!text.trim() || !selectedVoiceId) return null;

        setIsSynthesizing(true);
        setAudioUrl(null);   // cleanup useEffect trên sẽ revoke URL cũ tự động
        setDuration(null);
        setDurationSeconds(null);
        setError(null);

        try {
            const res = await fetch(`${API_BASE}/synthesize`, {
                method:  'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body:    JSON.stringify({ text, voiceId: selectedVoiceId }),
            });

            if (!res.ok) {
                if (handleUnauthorized401(res.status)) return null;
                const errMsg = await readApiErrorWithCreditCheck(
                    res,
                    messages?.formatServerError ? messages.formatServerError(res.status) : `Server error: ${res.status}`,
                    notifyInsufficientCredits
                );
                throw new Error(errMsg);
            }

            const durationHeader = res.headers.get('X-Audio-Duration');
            const durationSecHeader = res.headers.get('X-Audio-Duration-Seconds');

            let dur = durationHeader;
            let durSec = durationSecHeader ? parseFloat(durationSecHeader) : null;

            const blob = await res.blob();
            const objUrl = URL.createObjectURL(blob);

            // Dự phòng đo thời lượng qua Audio object nếu header chưa có
            if (!dur) {
                try {
                    const tempAudio = new Audio(objUrl);
                    await new Promise<void>((resolve) => {
                        tempAudio.onloadedmetadata = () => {
                            if (Number.isFinite(tempAudio.duration)) {
                                durSec = tempAudio.duration;
                                const mins = Math.floor(tempAudio.duration / 60);
                                const secs = Math.floor(tempAudio.duration % 60);
                                dur = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
                            }
                            resolve();
                        };
                        tempAudio.onerror = () => resolve();
                        setTimeout(resolve, 800);
                    });
                } catch {
                    // ignore
                }
            }

            setDuration(dur);
            setDurationSeconds(durSec);
            setAudioUrl(objUrl);
            refreshCredits();
            return { blob, durationSeconds: durSec };
        } catch (err) {
            const message =
                err instanceof Error
                    ? err.message
                    : (messages?.synthesizeError || 'Unable to generate voice-over. Please try again later.');
            setError(message);
            return null;
        } finally {
            setIsSynthesizing(false);
        }
    }

    return {
        voices,
        isLoadingVoices,
        selectedVoiceId,
        setSelectedVoiceId: handleSelectVoiceId,
        audioUrl,
        duration,
        durationSeconds,
        isSynthesizing,
        error,
        generateVoiceOver,
    };
}
