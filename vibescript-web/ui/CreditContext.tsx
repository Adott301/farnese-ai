'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';
import { AlertTriangle, Crown, X } from 'lucide-react';

interface CreditToastState {
    message: string;
}

interface CreditContextValue {
    credits: number | null;
    isLoadingCredits: boolean;
    refreshCredits: () => Promise<number | null>;
    deductLocalCredits: (amount: number) => void;
    notifyInsufficientCredits: (message?: string) => void;
}

const CreditContext = createContext<CreditContextValue>({
    credits: null,
    isLoadingCredits: false,
    refreshCredits: async () => null,
    deductLocalCredits: () => {},
    notifyInsufficientCredits: () => {},
});

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';

export function CreditProvider({ children }: { children: React.ReactNode }) {
    const { data: session, status } = useSession();
    const params = useParams();
    const locale = (params?.locale as string) || 'vi';
    const isVi = locale === 'vi';

    const [credits, setCredits] = useState<number | null>(null);
    const [isLoadingCredits, setIsLoadingCredits] = useState(false);
    const [toast, setToast] = useState<CreditToastState | null>(null);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const token = session?.accessToken || (session as unknown as { token?: string })?.token;

    const refreshCredits = useCallback(async (): Promise<number | null> => {
        if (!token) return null;
        setIsLoadingCredits(true);
        try {
            const res = await fetch(`${API_BASE}/api/auth/me`, {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            });
            if (handleUnauthorized401(res.status)) return null;
            if (!res.ok) return null;
            const data = await res.json();
            const val = data.credits ?? data.Credits;
            if (typeof val === 'number') {
                setCredits(val);
                return val;
            }
            return null;
        } catch {
            return null;
        } finally {
            setIsLoadingCredits(false);
        }
    }, [token]);

    useEffect(() => {
        if (status === 'unauthenticated') {
            setCredits(null);
            return;
        }
        if (status === 'authenticated' && session?.user) {
            if (typeof session.user.credits === 'number') {
                setCredits((prev) => (prev === null ? session.user.credits! : prev));
            }
            if (token) {
                refreshCredits();
            }
        }
    }, [status, session?.user?.id, session?.user?.credits, token, refreshCredits]);

    const deductLocalCredits = useCallback((amount: number) => {
        setCredits((prev) => (prev !== null ? Math.max(0, prev - amount) : prev));
    }, []);

    const notifyInsufficientCredits = useCallback(
        (customMsg?: string) => {
            const defaultMsg = isVi
                ? 'Bạn đã hết lượt. Hãy nâng cấp Premium để tiếp tục sử dụng.'
                : 'You are out of credits. Please upgrade to Premium.';
            setToast({ message: customMsg || defaultMsg });
            refreshCredits();
            if (timerRef.current) clearTimeout(timerRef.current);
            timerRef.current = setTimeout(() => setToast(null), 6500);
        },
        [isVi, refreshCredits]
    );

    return (
        <CreditContext.Provider
            value={{
                credits,
                isLoadingCredits,
                refreshCredits,
                deductLocalCredits,
                notifyInsufficientCredits,
            }}
        >
            {children}

            {toast && (
                <div className="fixed top-6 right-6 z-[9997] max-w-sm w-[calc(100%-3rem)] animate-in fade-in slide-in-from-top-3 duration-200">
                    <div className="rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-white dark:bg-zinc-900 p-4 shadow-2xl">
                        <div className="flex items-start gap-3">
                            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                                <AlertTriangle className="size-5" />
                            </div>
                            <div className="flex-1 min-w-0 space-y-2.5">
                                <div className="flex items-start justify-between gap-2">
                                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 leading-relaxed">
                                        {toast.message}
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => setToast(null)}
                                        className="rounded-lg p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition cursor-pointer shrink-0"
                                        aria-label="Close"
                                    >
                                        <X className="size-3.5" />
                                    </button>
                                </div>
                                <Link
                                    href={`/${locale}/#pricing`}
                                    onClick={() => setToast(null)}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-pink-500 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:brightness-110 transition"
                                >
                                    <Crown className="size-3.5" />
                                    <span>{isVi ? 'Nâng cấp Premium' : 'Upgrade to Premium'}</span>
                                </Link>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </CreditContext.Provider>
    );
}

export function useCredits() {
    return useContext(CreditContext);
}
