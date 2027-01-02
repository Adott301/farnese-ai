'use client';

import { signOut } from 'next-auth/react';

const SUPPORTED_LOCALES = ['vi', 'en', 'zh', 'ja', 'ko', 'fr', 'de', 'es', 'pt', 'ru'];
let isRedirecting401 = false;

export function handleUnauthorized401(status: number): boolean {
    if (status !== 401 || typeof window === 'undefined') {
        return false;
    }
    if (isRedirecting401) {
        return true;
    }
    isRedirecting401 = true;

    const seg = window.location.pathname.split('/')[1] || 'vi';
    const locale = SUPPORTED_LOCALES.includes(seg) ? seg : 'vi';
    void signOut({ callbackUrl: `/${locale}/login?reason=session_expired` });
    return true;
}
