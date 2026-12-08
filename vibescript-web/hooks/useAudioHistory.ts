'use client';

import { useState, useEffect, useCallback } from 'react';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';
import { useSession } from 'next-auth/react';

export interface AudioHistoryItem {
    id: string;
    fileName: string;
    duration: string;
    audioUrl: string;
    createdAt: string;
}

const STORAGE_KEY = 'vibescript_recent_audio';
const BACKEND_URL = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';

export function formatRelativeTime(dateString: string, locale: string = 'vi'): string {
    try {
        const date = new Date(dateString);
        if (isNaN(date.getTime())) return '';

        const now = new Date();
        const diffSeconds = Math.round((date.getTime() - now.getTime()) / 1000);
        const absSec = Math.abs(diffSeconds);

        const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
        if (absSec < 60) return rtf.format(diffSeconds, 'second');
        const diffMinutes = Math.round(diffSeconds / 60);
        if (Math.abs(diffMinutes) < 60) return rtf.format(diffMinutes, 'minute');
        const diffHours = Math.round(diffMinutes / 60);
        if (Math.abs(diffHours) < 24) return rtf.format(diffHours, 'hour');
        const diffDays = Math.round(diffHours / 24);
        if (Math.abs(diffDays) < 30) return rtf.format(diffDays, 'day');
        const diffMonths = Math.round(diffDays / 30);
        if (Math.abs(diffMonths) < 12) return rtf.format(diffMonths, 'month');
        return rtf.format(Math.round(diffDays / 365), 'year');
    } catch {
        return dateString;
    }
}

/**
 * Đọc danh sách lịch sử lưu trong localStorage
 */
export function getLocalAudioHistory(): AudioHistoryItem[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

/**
 * Lưu 1 file audio mới vào lịch sử (cả Backend và LocalStorage)
 */
export async function saveAudioRecord(
    record: { fileName: string; duration: string; audioUrl: string },
    token?: string
): Promise<AudioHistoryItem> {
    const newItem: AudioHistoryItem = {
        id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `audio-${Date.now()}`,
        fileName: record.fileName || 'Bản ghi âm mới',
        duration: record.duration || '',
        audioUrl: record.audioUrl,
        createdAt: new Date().toISOString(),
    };

    // 1. Lưu vào localStorage
    try {
        const local = getLocalAudioHistory();
        const filtered = local.filter(item => item.audioUrl !== record.audioUrl);
        const updated = [newItem, ...filtered].slice(0, 10);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
        console.warn('Lỗi ghi localStorage:', e);
    }

    // 2. Nếu có token, đồng bộ lên Backend API
    if (token) {
        try {
            const res = await fetch(`${BACKEND_URL}/api/audio/history`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    fileName: newItem.fileName,
                    duration: newItem.duration,
                    audioUrl: newItem.audioUrl,
                }),
            });

            if (res.ok) {
                const data = await res.json();
                newItem.id = data.id || newItem.id;
            }
        } catch (err) {
            console.warn('Lỗi đồng bộ AudioHistory lên Backend:', err);
        }
    }

    // Bắn event để các component lắng nghe tự cập nhật UI
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('vibescript:audio-history-updated'));
    }

    return newItem;
}

export function useAudioHistory() {
    const { data: session } = useSession();
    const token = session?.accessToken;

    const [history, setHistory] = useState<AudioHistoryItem[]>([]);
    const [isLoading, setIsLoading] = useState<boolean>(true);

    const fetchHistory = useCallback(async () => {
        setIsLoading(true);
        try {
            // Lấy từ LocalStorage trước để render ngay lập tức
            const localItems = getLocalAudioHistory();

            if (token) {
                const res = await fetch(`${BACKEND_URL}/api/audio/recent`, {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                });
                if (handleUnauthorized401(res.status)) return;

                if (res.ok) {
                    const data: AudioHistoryItem[] = await res.json();
                    if (Array.isArray(data) && data.length > 0) {
                        setHistory(data.slice(0, 3));
                        setIsLoading(false);
                        return;
                    }
                }
            }

            // Fallback sang localStorage nếu Backend rỗng hoặc chưa đăng nhập
            setHistory(localItems.slice(0, 3));
        } catch (error) {
            console.warn('Lỗi tải lịch sử audio:', error);
            setHistory(getLocalAudioHistory().slice(0, 3));
        } finally {
            setIsLoading(false);
        }
    }, [token]);

    useEffect(() => {
        fetchHistory();

        const handleUpdate = () => {
            fetchHistory();
        };

        window.addEventListener('vibescript:audio-history-updated', handleUpdate);
        return () => {
            window.removeEventListener('vibescript:audio-history-updated', handleUpdate);
        };
    }, [fetchHistory]);

    return {
        history,
        isLoading,
        refresh: fetchHistory,
    };
}

