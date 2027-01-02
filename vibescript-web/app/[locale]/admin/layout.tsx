import React from 'react';
import { getServerSession } from 'next-auth';
import Link from 'next/link';
import { ShieldAlert, Home, Radio } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { locales } from '@/i18n';

export default async function AdminLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale?: string }>;
}) {
    const resolvedParams = await params;
    const rawLocale = resolvedParams?.locale || 'vi';
    const locale = locales.includes(rawLocale) ? rawLocale : 'vi';

    const session = await getServerSession(authOptions);
    const isAdmin = String(session?.user?.role ?? '').toLowerCase() === 'admin';

    if (!session || !isAdmin) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-zinc-100 dark:bg-zinc-950 px-4">
                <div className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center shadow-lg">
                    <div className="mx-auto mb-5 flex size-16 items-center justify-center rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20">
                        <ShieldAlert className="size-8" />
                    </div>

                    <p className="font-mono text-xs font-semibold uppercase tracking-widest text-red-600 dark:text-red-400">
                        403 Forbidden
                    </p>
                    <h1 className="mt-2 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                        Từ chối truy cập
                    </h1>
                    <p className="mt-2.5 text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                        Bạn không có quyền truy cập vào khu vực quản trị hệ thống. Vui lòng quay về trang chủ hoặc đăng nhập bằng tài khoản Quản trị viên.
                    </p>

                    <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
                        <Link
                            href={`/${locale}`}
                            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-110"
                        >
                            <Home className="size-4" />
                            <span>Quay về trang chủ</span>
                        </Link>
                        {session && (
                            <Link
                                href={`/${locale}/generator/radio`}
                                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-5 py-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 transition hover:bg-zinc-100 dark:hover:bg-zinc-700"
                            >
                                <Radio className="size-4" />
                                <span>Vào Studio</span>
                            </Link>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    return <>{children}</>;
}
