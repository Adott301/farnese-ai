'use client';

import { useState, useEffect, useRef } from 'react';

interface VoiceOption {
    voiceId: string;
    name: string;
    isPremium: boolean;
}

const API_BASE = 'http://127.0.0.1:5167/api/Voice';

export function useVoiceOver() {
    const [voices,          setVoices]          = useState<VoiceOption[]>([]);
    const [selectedVoiceId, setSelectedVoiceId] = useState('');
    const [audioUrl,        setAudioUrl]        = useState<string | null>(null);
    const [duration,        setDuration]        = useState<string | null>(null);
    const [durationSeconds, setDurationSeconds] = useState<number | null>(null);
    const [isSynthesizing,  setIsSynthesizing]  = useState(false);
    const [error,           setError]           = useState<string | null>(null);

    // Giữ ref tới audioUrl hiện tại để revoke đúng URL cũ trong cleanup
    const audioUrlRef = useRef<string | null>(null);

    /* ── Mục 3 (M4): Fetch voices với AbortController ──────────────
       Cleanup abort() khi component unmount để tránh setState
       trên unmounted component                                      */
    useEffect(() => {
        const controller = new AbortController();

        fetch(`${API_BASE}/voices`, { signal: controller.signal })
            .then((res) => res.json())
            .then((data: VoiceOption[]) => {
                setVoices(data);
                if (data.length > 0) setSelectedVoiceId(data[0].voiceId);
            })
            .catch((err) => {
                // AbortError là do cleanup — không cần set state
                if (err instanceof Error && err.name === 'AbortError') return;
                // Không throw, chỉ im lặng nếu backend chưa bật
                setVoices([]);
            });

        return () => controller.abort();
    }, []);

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
    async function generateVoiceOver(text: string) {
        if (!text.trim() || !selectedVoiceId) return;

        setIsSynthesizing(true);
        setAudioUrl(null);   // cleanup useEffect trên sẽ revoke URL cũ tự động
        setDuration(null);
        setDurationSeconds(null);
        setError(null);

        try {
            const res = await fetch(`${API_BASE}/synthesize`, {
                method:  'POST',
                headers: { 'Content-Type': 'application/json' },
                body:    JSON.stringify({ text, voiceId: selectedVoiceId }),
            });

            if (!res.ok) {
                const errText = await res.text();
                throw new Error(errText || `Lỗi từ server: ${res.status}`);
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
        } catch (err) {
            const message =
                err instanceof Error
                    ? err.message
                    : 'Không thể tạo giọng đọc. Vui lòng thử lại sau.';
            setError(message);
        } finally {
            setIsSynthesizing(false);
        }
    }

    return {
        voices,
        selectedVoiceId,
        setSelectedVoiceId,
        audioUrl,
        duration,
        durationSeconds,
        isSynthesizing,
        error,
        generateVoiceOver,
    };
}