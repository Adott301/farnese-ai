'use client';

import { useState, useEffect } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import Image from 'next/image';
import { WandSparkles, Menu, X, Home, PenLine, Radio, Library, LogIn, LogOut, User as UserIcon, ShieldCheck, ArrowLeft } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { getNextOnboardingRoute } from '@/lib/onboardingRedirect';
import { ThemeToggle } from './ThemeToggle';
import AppSidebar from './AppSidebar';
import { PlayerProvider } from './PlayerContext';

export default function AppShell({ children }: { children: React.ReactNode }) {
    const { user, isAuthenticated, logout } = useAuth();
    const [mobileOpen, setMobileOpen] = useState(false);
    const [sidebarExpanded, setSidebarExpanded] = useState(false);
    const intlLocale = useLocale();
    const tSidebar = useTranslations('Sidebar');
    const params   = useParams();
    const pathname = usePathname();

    const pathLocale = pathname?.split('/').filter(Boolean)[0];
    const supportedLocales = ['vi', 'en', 'zh', 'ja', 'ko', 'fr', 'de', 'es', 'pt', 'ru'];
    const locale = intlLocale
        || (typeof params?.locale === 'string' && supportedLocales.includes(params.locale) ? params.locale : '')
        || (pathLocale && supportedLocales.includes(pathLocale) ? pathLocale : '')
        || 'vi';

    const mobileNavItems = [
        { href: '/',                label: tSidebar('home'),    icon: Home     },
        { href: '/generator/radio', label: tSidebar('create'),  icon: Radio    },
        { href: '/library',         label: tSidebar('library'), icon: Library  },
        ...(isAuthenticated ? [{ href: '/profile', label: tSidebar('profile'), icon: UserIcon }] : []),
    ];

    const router = useRouter();

    useEffect(() => {
        const handleToggleDrawer = () => setMobileOpen((prev) => !prev);
        const handleSidebarExpand = (e: Event) => {
            const expanded = Boolean((e as CustomEvent<{ expanded?: boolean }>).detail?.expanded);
            setSidebarExpanded(expanded);
        };
        window.addEventListener('toggle-mobile-sidebar', handleToggleDrawer);
        window.addEventListener('farnese-sidebar-expand', handleSidebarExpand);
        return () => {
            window.removeEventListener('toggle-mobile-sidebar', handleToggleDrawer);
            window.removeEventListener('farnese-sidebar-expand', handleSidebarExpand);
        };
    }, []);

    // Kiểm tra trang Auth / Clean pages (Login, Register, Terms, Privacy, Onboarding, Landing Page)
    const normalizedPath = pathname?.replace(/^\/(\[[^\]]+\]|[a-zA-Z]{2})(?=\/|$)/, '') || '/';
    const isLandingPage =
        !pathname ||
        pathname === '/' ||
        pathname === `/${locale}` ||
        pathname === `/${locale}/` ||
        pathname === '/[locale]' ||
        pathname === '/[locale]/' ||
        normalizedPath === '/' ||
        normalizedPath === '' ||
        normalizedPath === '/[locale]';
    const isCleanPage = ['/login', '/register', '/terms', '/privacy', '/onboarding'].some(route =>
        normalizedPath === route || normalizedPath.startsWith(`${route}/`) ||
        pathname?.endsWith(route) || pathname?.includes(`${route}/`)
    );
    const isAuthOrLegal = ['/login', '/register', '/terms', '/privacy'].some(route =>
        normalizedPath === route ||
        normalizedPath.startsWith(`${route}/`) ||
        pathname?.endsWith(route) ||
        pathname?.includes(`${route}/`)
    );

    // Quản lý chuyển hướng Onboarding tổng thể:
    useEffect(() => {
        // ── KHÔNG chuyển hướng khi người dùng đang ở Landing Page (/) HOẶC trang Login / Register / Legal ──
        if (isLandingPage || isAuthOrLegal) {
            return;
        }

        if (isAuthenticated && user) {
            const isOnboardingDone = Boolean(
                user.onboardingCompleted ?? (user as Record<string, unknown>).OnboardingCompleted
            );

            // 1. Nếu người dùng ĐÃ hoàn tất Onboarding:
            // Đảm bảo không bao giờ bị đưa vào các bước Onboarding nữa (trừ success)
            // Khi vào Studio (/generator/radio, /library...) thì được vào thẳng
            if (isOnboardingDone) {
                if (normalizedPath.startsWith('/onboarding') && normalizedPath !== '/onboarding/success') {
                    router.push(`/${locale}/generator/radio`);
                }
                return;
            }

            // 2. Nếu người dùng CHƯA hoàn tất Onboarding:
            // Chỉ bắt buộc redirect khi người dùng đang truy cập các trang Studio (/generator, /library, /admin) hoặc đang ở bước onboarding không đúng
            const isStudioPage = ['/generator', '/library', '/admin'].some(route =>
                normalizedPath === route || normalizedPath.startsWith(`${route}/`)
            );

            if (isStudioPage || (normalizedPath.startsWith('/onboarding') && normalizedPath !== '/onboarding/success')) {
                const targetOnboardingRoute = getNextOnboardingRoute(user, locale);
                const currentFullPath = `/${locale}${normalizedPath}`;

                // Tránh redirect lặp nếu đã ở đúng trang đích hoặc đang xem màn hình success
                if (normalizedPath !== '/onboarding/success' && currentFullPath !== targetOnboardingRoute) {
                    router.push(targetOnboardingRoute);
                }
            }
        }
    }, [isAuthenticated, user, normalizedPath, isLandingPage, isAuthOrLegal, locale, router]);

    const isAdminPage =
        normalizedPath === '/admin' ||
        normalizedPath.startsWith('/admin/') ||
        pathname?.endsWith('/admin');

    const mobileDrawer = mobileOpen ? (
        <div className="lg:hidden fixed inset-0 z-50 flex">
            {/* Backdrop */}
            <div
                className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
                onClick={() => setMobileOpen(false)}
            />
            {/* Drawer panel sliding from left */}
            <nav className="relative z-10 w-64 h-full bg-card border-r border-border flex flex-col p-4 gap-1 shadow-2xl animate-in slide-in-from-left duration-200">
                <div className="flex items-center justify-between px-2 pb-3 mb-1 border-b border-border/60">
                    <Link href={`/${locale}`} onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5">
                        <Image
                            src="/logo.jpg"
                            alt="FARNESE.AI Logo"
                            width={28}
                            height={28}
                            className="size-7 rounded-lg object-cover ring-1 ring-border/50"
                        />
                        <span className="font-extrabold text-sm tracking-tight text-foreground">
                            FARNESE.AI
                        </span>
                    </Link>
                    <button
                        type="button"
                        onClick={() => setMobileOpen(false)}
                        className="rounded-lg p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition"
                        aria-label="Close navigation drawer"
                    >
                        <X className="size-4" />
                    </button>
                </div>

                {mobileNavItems.map(({ href, label, icon: Icon }) => {
                    const full   = `/${locale}${href === '/' ? '' : href}`;
                    const active = href === '/'
                        ? pathname === full || pathname === `/${locale}`
                        : pathname === full || pathname.startsWith(`${full}/`);
                    return (
                        <Link
                            key={href}
                            href={full}
                            onClick={() => setMobileOpen(false)}
                            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                                active
                                    ? 'bg-primary/12 text-foreground font-semibold'
                                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                            }`}
                        >
                            <Icon className={`size-4 ${active ? 'text-primary' : ''}`} />
                            <span>{label}</span>
                        </Link>
                    );
                })}

                {/* Mobile Admin Link */}
                {user?.role === 'Admin' && (
                    <Link
                        href={`/${locale}/admin`}
                        onClick={() => setMobileOpen(false)}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                            pathname.includes('/admin')
                                ? 'bg-purple-500/20 text-purple-600 dark:text-purple-300 font-semibold'
                                : 'text-purple-600 dark:text-purple-400 hover:bg-muted'
                        }`}
                    >
                        <ShieldCheck className="size-4 text-purple-500" />
                        <span>Admin</span>
                    </Link>
                )}

                {/* Mobile Auth Button */}
                <div className="mt-auto pt-4 border-t border-border">
                    {isAuthenticated && user ? (
                        <div className="flex items-center justify-between rounded-xl bg-muted p-2.5">
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-medium text-foreground">
                                    {user.name || user.email?.split('@')[0]}
                                </p>
                                <p className="truncate text-[0.625rem] text-muted-foreground">
                                    {user.email}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    setMobileOpen(false);
                                    logout();
                                }}
                                className="rounded-lg p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition"
                                aria-label={tSidebar('logout')}
                            >
                                <LogOut className="size-4" />
                            </button>
                        </div>
                    ) : (
                        <Link
                            href={`/${locale}/login`}
                            onClick={() => setMobileOpen(false)}
                            className="flex items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground shadow-[0_0_12px_var(--glow)] transition"
                        >
                            <LogIn className="size-3.5" />
                            <span>{tSidebar('login')}</span>
                        </Link>
                    )}
                </div>
            </nav>
        </div>
    ) : null;

    // 1. Giao diện Admin có Sidebar riêng biệt
    if (isAdminPage) {
        return (
            <PlayerProvider>
                <div className="min-h-screen w-full bg-background text-foreground">
                    {children}
                </div>
            </PlayerProvider>
        );
    }

    // 1b. Landing Page: giữ nguyên Navbar bên trên + gắn Global Collapsible Sidebar cố định bên trái (lg:pl-16) + Mobile Drawer
    if (isLandingPage) {
        return (
            <PlayerProvider>
                {mobileDrawer}
                <AppSidebar />
                <div className="min-h-screen w-full bg-background text-foreground lg:pl-16 transition-[padding] duration-200">
                    {children}
                </div>
            </PlayerProvider>
        );
    }

    // 2. Giao diện sạch hoàn toàn cho các trang Đăng nhập / Đăng ký / Điều khoản / Onboarding
    if (isCleanPage) {
        const isLoginPage = normalizedPath === '/login' || pathname?.endsWith('/login');

        return (
            <PlayerProvider>
                <div className="relative flex min-h-[100dvh] w-full flex-col bg-background text-foreground overflow-x-hidden">
                    {/* Top utility bar: Quay lại trang chủ, ThemeToggle & Nút Đăng xuất / Đăng nhập */}
                    <div className="absolute top-4 inset-x-4 flex items-center justify-between pointer-events-none z-30">
                        <Link
                            href={`/${locale}`}
                            className="pointer-events-auto flex items-center gap-2 rounded-xl border border-border/60 bg-card/70 backdrop-blur-md px-3.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition shadow-xs"
                        >
                            <ArrowLeft className="size-3.5" />
                            <span>{tSidebar('home')}</span>
                        </Link>
                        <div className="pointer-events-auto flex items-center gap-2">
                            {/* Nếu đã đăng nhập (đặc biệt là trong luồng Onboarding): Cung cấp nút Đăng xuất */}
                            {isAuthenticated && user ? (
                                <button
                                    type="button"
                                    onClick={() => logout(`/${locale}/login`)}
                                    className="flex items-center gap-1.5 rounded-xl border border-border/60 bg-card/70 backdrop-blur-md px-3.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-destructive hover:border-destructive/40 hover:bg-destructive/10 transition shadow-xs cursor-pointer"
                                    title={`${tSidebar('logout')} (${user.email || ''})`}
                                >
                                    <LogOut className="size-3.5" />
                                    <span>{tSidebar('logout')}</span>
                                </button>
                            ) : (
                                /* Nếu chưa đăng nhập và không phải đang ở trang login: Hiển thị nút Đăng nhập */
                                !isLoginPage && (
                                    <Link
                                        href={`/${locale}/login`}
                                        className="flex items-center gap-1.5 rounded-xl border border-border/60 bg-card/70 backdrop-blur-md px-3.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition shadow-xs"
                                    >
                                        <LogIn className="size-3.5" />
                                        <span>{tSidebar('login')}</span>
                                    </Link>
                                )
                            )}
                            <ThemeToggle />
                        </div>
                    </div>

                    <main className="flex-1 flex flex-col justify-center min-w-0" id="main-content">
                        {children}
                    </main>
                </div>
            </PlayerProvider>
        );
    }

    return (
        <PlayerProvider>
        <div
            className={`relative min-h-screen w-full max-w-[100vw] overflow-x-hidden bg-background text-foreground transition-[padding] duration-200 ease-out ${
                sidebarExpanded ? 'lg:pl-60' : 'lg:pl-16'
            }`}
        >
            {mobileDrawer}

            {/* ── Fixed Collapsible Desktop Sidebar ───── */}
            <AppSidebar />

            {/* ── Main Content Area ─── */}
            <div className="min-w-0 w-full flex flex-col min-h-screen overflow-y-auto overflow-x-hidden">
                {/* Mobile top bar (hidden on lg+) */}
                <header className="flex lg:hidden items-center justify-between px-4 py-3 border-b border-border bg-card/60 backdrop-blur-xl shrink-0 z-30 min-w-0 sticky top-0">
                    <Link href={`/${locale}`} className="flex items-center gap-2.5 group">
                        <Image
                            src="/logo.jpg"
                            alt="FARNESE.AI Logo"
                            width={28}
                            height={28}
                            className="size-7 rounded-lg object-cover ring-1 ring-border/50 group-hover:scale-105 transition-transform"
                            priority
                        />
                        <span className="font-extrabold text-sm tracking-tight text-foreground">
                            FARNESE.AI
                        </span>
                    </Link>
                    <div className="flex items-center gap-2">
                        <ThemeToggle />
                        <button
                            onClick={() => setMobileOpen(o => !o)}
                            className="rounded-lg p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition"
                            aria-label="Toggle menu"
                        >
                            {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
                        </button>
                    </div>
                </header>

                {/* Desktop top header bar with ThemeToggle */}
                <header className="hidden lg:flex items-center justify-end px-8 py-3.5 border-b border-border/40 bg-background/60 backdrop-blur-md shrink-0 gap-3 z-20 sticky top-0">
                    <ThemeToggle />
                    {isAuthenticated && user && (
                        <div className="flex items-center gap-2 text-xs text-muted-foreground border-l border-border pl-3">
                            <span className="font-medium text-foreground">{user.name || user.email?.split('@')[0]}</span>
                            <span className="rounded-full bg-accent/15 px-1.5 py-0.5 text-[0.5625rem] font-semibold text-accent border border-accent/25">
                                {user.role || 'Free'}
                            </span>
                        </div>
                    )}
                </header>

                {/* Main scrollable body (Leonardo.ai style: min-w-0, overflow-y-auto) */}
                <main className="flex-1 min-w-0 flex flex-col scroll-smooth overflow-y-auto" id="main-content">
                    {children}
                </main>
            </div>
        </div>
        </PlayerProvider>
    );
}
