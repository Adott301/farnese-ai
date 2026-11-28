'use client';

import { useSession, signOut } from 'next-auth/react';
import { useRouter, useParams } from 'next/navigation';

export function useAuth() {
    const { data: session, status } = useSession();
    const router = useRouter();
    const params = useParams();
    const locale = (params?.locale as string) || 'vi';

    const isAuthenticated = status === 'authenticated';
    const isLoading = status === 'loading';
    const user = session?.user;
    const token = session?.accessToken;

    const logout = async (targetPath?: string) => {
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('farnese:page-transition-start'));
        }
        await signOut({ redirect: false });
        router.push(targetPath || `/${locale}/login`);
        router.refresh();
    };

    return {
        session,
        user,
        token,
        isAuthenticated,
        isLoading,
        logout,
    };
}
