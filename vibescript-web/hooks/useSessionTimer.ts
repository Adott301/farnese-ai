'use client';

import { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter, useParams } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';

export function useSessionTimer() {
    const { data: session, status, update } = useSession();
    const { logout } = useAuth();
    const router = useRouter();
    const params = useParams();
    const locale = (params?.locale as string) || 'vi';

    const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
    const [isExtending, setIsExtending] = useState(false);

    // Tính toán thời gian hết hạn của phiên
    const getExpiresAt = useCallback(() => {
        if (!session) return null;
        if (session.expiresAt && typeof session.expiresAt === 'number') {
            return session.expiresAt;
        }
        if (session.expires) {
            return new Date(session.expires).getTime();
        }
        return null;
    }, [session]);

    useEffect(() => {
        if (status !== 'authenticated') {
            setRemainingSeconds(null);
            return;
        }

        const expiresAt = getExpiresAt();
        if (!expiresAt) return;

        const updateTimer = () => {
            const now = Date.now();
            const diffSeconds = Math.max(0, Math.floor((expiresAt - now) / 1000));
            setRemainingSeconds(diffSeconds);

            // Khi phiên hết hạn hoàn toàn
            if (diffSeconds <= 0) {
                logout(`/${locale}/login?expired=true`);
            }
        };

        updateTimer();
        const interval = setInterval(updateTimer, 1000);
        return () => clearInterval(interval);
    }, [status, getExpiresAt, logout, locale]);

    // Hàm gia hạn phiên (gọi NextAuth update để reset token 1 giờ)
    const extendSession = useCallback(async () => {
        try {
            setIsExtending(true);
            await update();
            // Cập nhật lại router để refresh các state nếu cần
            router.refresh();
        } catch (error) {
            console.error('Không thể gia hạn phiên:', error);
        } finally {
            setIsExtending(false);
        }
    }, [update, router]);

    // Định dạng hiển thị thời gian còn lại (giờ & phút khi dưới 24h)
    const formatTime = (totalSeconds: number | null) => {
        if (totalSeconds === null) return '--:--';
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;

        if (hours > 0) {
            return `${hours} giờ ${minutes > 0 ? `${minutes} phút` : ''}`.trim();
        }
        return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    };

    // Chỉ hiển thị cảnh báo khi phiên còn lại dưới 24 giờ (86,400 giây)
    const isExpiringSoon = remainingSeconds !== null && remainingSeconds > 0 && remainingSeconds <= 86400; // <= 24 giờ
    const isExpired = remainingSeconds !== null && remainingSeconds <= 0;

    return {
        remainingSeconds,
        formattedTime: formatTime(remainingSeconds),
        isExpiringSoon,
        isExpired,
        isExtending,
        extendSession,
    };
}

