'use client';

import { usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { usePlayer } from './PlayerContext';
import PlayerBar from './PlayerBar';

export function ConditionalPlayerBar() {
    const pathname = usePathname() || '';
    const { isAuthenticated } = useAuth();
    const { currentTrack } = usePlayer();

    // Loại bỏ tiền tố locale (vd: /vi/login -> /login, /en/generator/radio -> /generator/radio)
    const normalizedPath = pathname.replace(/^\/[a-zA-Z]{2}(?=\/|$)/, '') || '/';

    // Các trang bị ẩn PlayerBar
    const hiddenRoutes = ['/login', '/register', '/admin', '/terms', '/privacy'];
    const isHiddenRoute = hiddenRoutes.some(route => 
        normalizedPath === route || normalizedPath.startsWith(`${route}/`)
    );

    // Các trang Studio / Creator liên quan
    const isStudioRoute = 
        normalizedPath.startsWith('/generator') || 
        normalizedPath.startsWith('/library');

    // Điều kiện hiển thị:
    // 1. Nếu có audio đang phát/được nạp và KHÔNG nằm trong trang cấm (/login, /register, /admin) -> Cho phép phát
    // 2. HOẶC user đã đăng nhập VÀ đang ở trang Studio (/generator, /library)
    if (isHiddenRoute) {
        return null;
    }

    const shouldShow = (isAuthenticated && isStudioRoute) || (currentTrack !== null);

    if (!shouldShow) {
        return null;
    }

    return <PlayerBar />;
}

