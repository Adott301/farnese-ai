'use client';

import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import Image from 'next/image';
import {
    WandSparkles, Radio, Home, Clock,
    FileText, ChevronRight, Library,
    LogIn, LogOut, User as UserIcon, ShieldCheck,
    X, Sparkles, Zap, ArrowRight, Play,
    Globe, Check, Menu, PanelLeftClose,
    Plus, Trash2, MessageSquare,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useCredits } from './CreditContext';
import {
    useRecentProjects,
    groupByTime,
    formatRelativeTime,
    type RecentProject,
} from '@/hooks/useRecentProjects';
import {
    type ChatSession,
    CHAT_PREFS_STORAGE_KEY,
    CHAT_SESSIONS_EVENT,
    CHAT_SESSIONS_STORAGE_KEY,
    CURRENT_SESSION_ID_KEY,
    DEFAULT_SESSION_TITLE,
    createNewChatSession,
    loadChatState,
    saveChatState,
    setCurrentChatSessionId as persistCurrentChatSessionId,
} from '@/lib/chatSessions';

const LANGUAGES = [
    { code: 'vi', label: 'Tiếng Việt', native: 'Tiếng Việt', flag: '🇻🇳' },
    { code: 'en', label: 'English', native: 'English', flag: '🇺🇸' },
    { code: 'zh', label: 'Chinese', native: '中文', flag: '🇨🇳' },
    { code: 'ja', label: 'Japanese', native: '日本語', flag: '🇯🇵' },
    { code: 'ko', label: 'Korean', native: '한국어', flag: '🇰🇷' },
    { code: 'fr', label: 'Français', native: 'Français', flag: '🇫🇷' },
    { code: 'de', label: 'Deutsch', native: 'Deutsch', flag: '🇩🇪' },
    { code: 'es', label: 'Español', native: 'Español', flag: '🇪🇸' },
    { code: 'pt', label: 'Português', native: 'Português', flag: '🇵🇹' },
    { code: 'ru', label: 'Русский', native: 'Русский', flag: '🇷🇺' },
];

export default function AppSidebar() {
    const { user, isAuthenticated, isLoading: isAuthLoading, logout } = useAuth();
    const { credits, isLoadingCredits } = useCredits();
    const t = useTranslations('Sidebar');
    const intlLocale = useLocale();
    const params   = useParams();
    const pathname = usePathname();
    const router   = useRouter();

    const [historyOpen, setHistoryOpen] = useState(false);
    const [profileOpen, setProfileOpen] = useState(false);
    const [langOpen, setLangOpen]       = useState(false);
    const [isHovered, setIsHovered]     = useState(false);
    const [isPinned, setIsPinned]       = useState(false);
    const [chatSessions, setChatSessions] = useState<ChatSession[]>([]);
    const [currentChatId, setCurrentChatId] = useState<string>('');
    const historyRef = useRef<HTMLDivElement>(null);
    const profileRef = useRef<HTMLDivElement>(null);
    const langRef    = useRef<HTMLDivElement>(null);

    const isExpanded = isHovered || isPinned;
    const isChatRoute = Boolean(pathname?.includes('/chat'));

    useEffect(() => {
        if (typeof window !== 'undefined') {
            window.dispatchEvent(
                new CustomEvent('farnese-sidebar-expand', { detail: { expanded: isExpanded } })
            );
        }
    }, [isExpanded]);

    const syncChatSessions = useCallback(() => {
        if (!isChatRoute) return;
        const state = loadChatState();
        setChatSessions(state.sessions);
        setCurrentChatId(state.currentSessionId);
    }, [isChatRoute]);

    useEffect(() => {
        if (!isChatRoute) return;
        const timer = setTimeout(syncChatSessions, 0);
        const onUpdate = () => syncChatSessions();
        const onStorage = (e: StorageEvent) => {
            if (e.key === CHAT_SESSIONS_STORAGE_KEY || e.key === CURRENT_SESSION_ID_KEY) {
                syncChatSessions();
            }
        };
        window.addEventListener(CHAT_SESSIONS_EVENT, onUpdate);
        window.addEventListener('storage', onStorage);
        return () => {
            clearTimeout(timer);
            window.removeEventListener(CHAT_SESSIONS_EVENT, onUpdate);
            window.removeEventListener('storage', onStorage);
        };
    }, [isChatRoute, syncChatSessions]);

    function handleNewChatSession() {
        let hasPrefs = false;
        try {
            hasPrefs = Boolean(localStorage.getItem(CHAT_PREFS_STORAGE_KEY));
        } catch {
            hasPrefs = false;
        }
        const nextSession = createNewChatSession(!hasPrefs);
        const nextSessions = [nextSession, ...chatSessions];
        setChatSessions(nextSessions);
        setCurrentChatId(nextSession.id);
        saveChatState(nextSessions, nextSession.id, true);
    }

    function handleSelectChatSession(sessionId: string) {
        setCurrentChatId(sessionId);
        persistCurrentChatSessionId(sessionId, true);
    }

    function handleDeleteChatSession(e: React.MouseEvent, sessionId: string) {
        e.stopPropagation();
        const remaining = chatSessions.filter((s) => s.id !== sessionId);
        if (remaining.length === 0) {
            let hasPrefs = false;
            try {
                hasPrefs = Boolean(localStorage.getItem(CHAT_PREFS_STORAGE_KEY));
            } catch {
                hasPrefs = false;
            }
            const fresh = createNewChatSession(!hasPrefs);
            setChatSessions([fresh]);
            setCurrentChatId(fresh.id);
            saveChatState([fresh], fresh.id, true);
            return;
        }
        const nextCurrentId =
            currentChatId === sessionId ? remaining[0].id : currentChatId;
        setChatSessions(remaining);
        setCurrentChatId(nextCurrentId);
        saveChatState(remaining, nextCurrentId, true);
    }

    const pathLocale = pathname?.split('/').filter(Boolean)[0];
    const supportedLocales = ['vi', 'en', 'zh', 'ja', 'ko', 'fr', 'de', 'es', 'pt', 'ru'];
    const locale = intlLocale
        || (typeof params?.locale === 'string' && supportedLocales.includes(params.locale) ? params.locale : '')
        || (pathLocale && supportedLocales.includes(pathLocale) ? pathLocale : '')
        || 'vi';

    /* ── Recent projects ────────────────────────────── */
    const { projects: recents, isLoading: isRecentsLoading } = useRecentProjects();
    const timeGroups = useMemo(() => groupByTime(recents), [recents]);

    /* ── Close popovers on click outside ────────────── */
    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (historyRef.current && !historyRef.current.contains(e.target as Node)) {
                setHistoryOpen(false);
            }
            if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
                setProfileOpen(false);
            }
            if (langRef.current && !langRef.current.contains(e.target as Node)) {
                setLangOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    /* ── Switch Language handler (next-intl compatible) ── */
    function handleSelectLanguage(targetLocale: string) {
        setLangOpen(false);
        if (targetLocale === locale) return;

        const segments = (pathname || '/').split('/').filter(Boolean);
        if (segments.length > 0 && supportedLocales.includes(segments[0])) {
            segments[0] = targetLocale;
        } else {
            segments.unshift(targetLocale);
        }
        const newPath = `/${segments.join('/')}`;
        const search = typeof window !== 'undefined' ? window.location.search : '';
        router.replace(`${newPath}${search}`);
    }

    /* ── Active check ────────────────────────────────── */
    const isActive = (href: string, exact: boolean) => {
        const full = `/${locale}${href === '/' ? '' : href}`;
        if (href === '/') {
            return pathname === full || pathname === `/${locale}`;
        }
        return exact
            ? pathname === full
            : pathname === full || pathname?.startsWith(`${full}/`) || pathname?.startsWith(`${full}?`);
    };

    function handleRecentClick(project: RecentProject) {
        setHistoryOpen(false);
        const tab = project.type === 'radio' ? 'radio' : 'text';
        const route = `/${locale}/generator/radio?tab=${tab}&projectId=${encodeURIComponent(project.id)}`;
        router.push(route);
    }

    const navItems = [
        {
            href: '/',
            label: t('home'),
            subLabel: 'Home',
            icon: Home,
            exact: true,
            badge: null,
        },
        {
            href: '/generator/radio',
            label: t('create'),
            subLabel: 'Create',
            icon: WandSparkles,
            exact: false,
            badge: null,
        },
        {
            href: '/library',
            label: t('library'),
            subLabel: 'Library',
            icon: Library,
            exact: false,
            badge: null,
        },
        ...(isAuthenticated
            ? [
                  {
                      href: '/profile',
                      label: t('profile'),
                      subLabel: 'Profile',
                      icon: UserIcon,
                      exact: false,
                      badge: null,
                  },
              ]
            : []),
    ];

    const userInitial = (user?.name || user?.email || 'U').charAt(0).toUpperCase();

    return (
        <>
            {/* ── Fixed Collapsible Studio Sidebar (w-16 collapsed -> w-60 hover/pin) ─────── */}
            <aside
                onMouseEnter={() => setIsHovered(true)}
                onMouseLeave={() => setIsHovered(false)}
                className={`fixed top-0 left-0 z-40 h-screen hidden lg:flex flex-col border-r border-border/60 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-2xl select-none py-3 px-2.5 justify-between transition-[width,box-shadow] duration-200 ease-out ${
                    isExpanded ? 'w-60 shadow-2xl' : 'w-16'
                }`}
            >
                {/* ── TOP SECTION: LOGO, HAMBURGER PIN, NAV & CHAT HISTORY ── */}
                <div className="flex flex-col w-full gap-3 flex-1 min-h-0">
                    {/* Brand Row & Hamburger Toggle */}
                    <div className={`flex items-center w-full ${isExpanded ? 'justify-between px-1.5' : 'flex-col gap-2'}`}>
                        <Link
                            href={`/${locale}`}
                            aria-label="FARNESE.AI"
                            className="group flex items-center gap-2.5 rounded-xl p-1 hover:bg-muted/70 transition-all duration-200 min-w-0"
                        >
                            <div className="relative size-9 shrink-0 rounded-xl overflow-hidden ring-1 ring-border/60 shadow-xs group-hover:scale-105 group-hover:ring-primary/40 transition-all">
                                <Image
                                    src="/logo.jpg"
                                    alt="Farnese"
                                    fill
                                    sizes="36px"
                                    priority
                                    className="object-cover"
                                />
                            </div>
                            <span
                                className={`font-extrabold text-sm tracking-tight text-foreground whitespace-nowrap transition-all duration-200 ${
                                    isExpanded ? 'opacity-100 max-w-[130px]' : 'opacity-0 max-w-0 overflow-hidden'
                                }`}
                            >
                                FARNESE.AI
                            </span>
                        </Link>

                        <button
                            type="button"
                            onClick={() => setIsPinned((prev) => !prev)}
                            aria-label={isPinned ? 'Thu gọn Sidebar' : 'Mở rộng Sidebar'}
                            className={`flex size-8 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted/80 hover:text-foreground transition cursor-pointer ${
                                isPinned ? 'bg-primary/10 text-primary' : ''
                            }`}
                        >
                            {isPinned ? <PanelLeftClose className="size-4" /> : <Menu className="size-4" />}
                        </button>
                    </div>

                    <div className="w-full h-px bg-border/50" />

                    {/* Navigation Items */}
                    <nav className="flex flex-col w-full gap-1.5">
                        {navItems.map(({ href, label, icon: Icon, exact, badge }) => {
                            const active   = isActive(href, exact);
                            const fullHref = `/${locale}${href === '/' ? '' : href}`;
                            return (
                                <div key={href} className="group relative flex items-center w-full">
                                    <Link
                                        href={fullHref}
                                        aria-label={label}
                                        className={`relative flex h-11 w-full items-center rounded-xl transition-all duration-150 ${
                                            isExpanded ? 'px-3 gap-3 justify-start' : 'justify-center'
                                        } ${
                                            active
                                                ? 'bg-primary/15 text-primary font-semibold shadow-xs ring-1 ring-primary/30'
                                                : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground'
                                        }`}
                                    >
                                        <Icon className={`size-5 shrink-0 transition-transform duration-200 group-hover:scale-110 ${active ? 'text-primary' : ''}`} />
                                        <span
                                            className={`text-xs font-medium whitespace-nowrap truncate transition-all duration-200 ${
                                                isExpanded ? 'opacity-100 max-w-[160px]' : 'opacity-0 max-w-0 overflow-hidden'
                                            }`}
                                        >
                                            {label}
                                        </span>

                                        {/* Active indicator bar on left edge */}
                                        {active && (
                                            <span className="absolute -left-2.5 top-1/2 -translate-y-1/2 w-1 h-6 rounded-r-full bg-primary shadow-[0_0_8px_var(--glow)]" />
                                        )}
                                        {badge && (
                                            <span className="absolute top-1 right-1 text-[8px] font-extrabold px-1 rounded-full bg-primary text-primary-foreground">
                                                {badge}
                                            </span>
                                        )}
                                    </Link>

                                    {/* Floating Tooltip (chỉ hiện khi Sidebar đang thu gọn) */}
                                    {!isExpanded && (
                                        <div className="pointer-events-none absolute left-[calc(100%+12px)] z-50 hidden group-hover:flex items-center px-3 py-1.5 rounded-xl bg-popover/95 text-popover-foreground text-xs font-semibold shadow-xl border border-border/80 whitespace-nowrap animate-in fade-in slide-in-from-left-2 duration-150">
                                            {label}
                                        </div>
                                    )}
                                </div>
                            );
                        })}

                        {/* History / Recents Button */}
                        <div className="group relative flex items-center w-full">
                            <button
                                type="button"
                                onClick={() => {
                                    setHistoryOpen(prev => !prev);
                                    setProfileOpen(false);
                                    setLangOpen(false);
                                }}
                                aria-label={t('recentProjects')}
                                className={`relative flex h-11 w-full items-center rounded-xl transition-all duration-150 cursor-pointer ${
                                    isExpanded ? 'px-3 gap-3 justify-start' : 'justify-center'
                                } ${
                                    historyOpen
                                        ? 'bg-primary/15 text-primary ring-1 ring-primary/25 font-semibold'
                                        : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground'
                                }`}
                            >
                                <Clock className="size-5 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                                <span
                                    className={`text-xs font-medium whitespace-nowrap truncate transition-all duration-200 ${
                                        isExpanded ? 'opacity-100 max-w-[160px]' : 'opacity-0 max-w-0 overflow-hidden'
                                    }`}
                                >
                                    {t('recentProjects')}
                                </span>
                                {recents.length > 0 && (
                                    <span className="absolute top-2 right-2 size-2 rounded-full bg-primary shadow-[0_0_6px_var(--glow)]" />
                                )}
                            </button>

                            {!isExpanded && (
                                <div className="pointer-events-none absolute left-[calc(100%+12px)] z-50 hidden group-hover:flex items-center px-3 py-1.5 rounded-xl bg-popover/95 text-popover-foreground text-xs font-semibold shadow-xl border border-border/80 whitespace-nowrap animate-in fade-in slide-in-from-left-2 duration-150">
                                    {t('recentProjects')}
                                </div>
                            )}
                        </div>

                        {/* Language Switcher Button */}
                        <div className="group relative flex items-center w-full" ref={langRef}>
                            <button
                                type="button"
                                onClick={() => {
                                    setLangOpen(prev => !prev);
                                    setProfileOpen(false);
                                    setHistoryOpen(false);
                                }}
                                aria-label={t('language')}
                                className={`relative flex h-11 w-full items-center rounded-xl transition-all duration-150 cursor-pointer ${
                                    isExpanded ? 'px-3 gap-3 justify-start' : 'justify-center'
                                } ${
                                    langOpen
                                        ? 'bg-primary/15 text-primary ring-1 ring-primary/25 font-semibold'
                                        : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground'
                                }`}
                            >
                                <Globe className="size-5 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                                <span
                                    className={`text-xs font-medium whitespace-nowrap truncate transition-all duration-200 ${
                                        isExpanded ? 'opacity-100 max-w-[140px]' : 'opacity-0 max-w-0 overflow-hidden'
                                    }`}
                                >
                                    {t('language')} ({locale.toUpperCase()})
                                </span>
                                {!isExpanded && (
                                    <span className="absolute bottom-1 right-1 text-[8px] font-mono font-bold uppercase px-1 py-0.2 rounded-md bg-muted border border-border/60 text-muted-foreground leading-none">
                                        {locale.slice(0, 2)}
                                    </span>
                                )}
                            </button>

                            {!langOpen && !isExpanded && (
                                <div className="pointer-events-none absolute left-[calc(100%+12px)] z-50 hidden group-hover:flex items-center px-3 py-1.5 rounded-xl bg-popover/95 text-popover-foreground text-xs font-semibold shadow-xl border border-border/80 whitespace-nowrap animate-in fade-in slide-in-from-left-2 duration-150">
                                    {t('language')} ({t.has(`languages.${locale}`) ? t(`languages.${locale}`) : locale.toUpperCase()})
                                </div>
                            )}

                            {/* Language Switcher Dropdown Flyout */}
                            {langOpen && (
                                <div className="absolute left-[calc(100%+14px)] top-0 w-64 max-h-[75vh] overflow-y-auto rounded-2xl border border-border/80 bg-card/95 backdrop-blur-2xl p-2.5 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-150">
                                    <div className="flex items-center gap-2 px-2.5 py-2 border-b border-border/60 mb-1">
                                        <Globe className="size-4 text-primary" />
                                        <span className="text-xs font-bold text-foreground tracking-tight">{t('language')}</span>
                                    </div>
                                    <div className="space-y-0.5">
                                        {LANGUAGES.map((item) => {
                                            const isSelected = item.code === locale;
                                            const localizedName = t.has(`languages.${item.code}`) ? t(`languages.${item.code}`) : item.label;
                                            return (
                                                <button
                                                    key={item.code}
                                                    type="button"
                                                    onClick={() => handleSelectLanguage(item.code)}
                                                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium transition ${
                                                        isSelected
                                                            ? 'bg-primary/15 text-primary font-bold'
                                                            : 'text-foreground/80 hover:bg-muted hover:text-foreground'
                                                    }`}
                                                >
                                                    <span className="flex items-center gap-2 min-w-0">
                                                        <span className="text-base leading-none shrink-0">{item.flag}</span>
                                                        <span className="truncate">{item.native}</span>
                                                        {localizedName !== item.native && (
                                                            <span className="text-[10px] text-muted-foreground truncate">
                                                                ({localizedName})
                                                            </span>
                                                        )}
                                                    </span>
                                                    {isSelected && <Check className="size-3.5 text-primary stroke-[3] shrink-0" />}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Admin Link (Only for Admin users) */}
                        {user?.role === 'Admin' && (
                            <div className="group relative flex items-center w-full">
                                <Link
                                    href={`/${locale}/admin`}
                                    aria-label="Admin Portal"
                                    className={`relative flex h-11 w-full items-center rounded-xl transition-all duration-150 ${
                                        isExpanded ? 'px-3 gap-3 justify-start' : 'justify-center'
                                    } ${
                                        isActive('/admin', false)
                                            ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300 font-semibold ring-1 ring-purple-500/30'
                                            : 'text-purple-600/80 dark:text-purple-400/80 hover:bg-purple-500/10 hover:text-purple-600 dark:hover:text-purple-300'
                                    }`}
                                >
                                    <ShieldCheck className="size-5 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                                    <span
                                        className={`text-xs font-semibold whitespace-nowrap truncate transition-all duration-200 ${
                                            isExpanded ? 'opacity-100 max-w-[140px]' : 'opacity-0 max-w-0 overflow-hidden'
                                        }`}
                                    >
                                        Admin Portal
                                    </span>
                                </Link>

                                {!isExpanded && (
                                    <div className="pointer-events-none absolute left-[calc(100%+12px)] z-50 hidden group-hover:flex items-center px-3 py-1.5 rounded-xl bg-popover/95 text-popover-foreground text-xs font-semibold shadow-xl border border-border/80 whitespace-nowrap animate-in fade-in slide-in-from-left-2 duration-150">
                                        Admin Portal
                                    </div>
                                )}
                            </div>
                        )}
                    </nav>

                    {/* ── Multi-thread Chat History (visible only on /chat) ── */}
                    {isChatRoute && (
                        <>
                            <div className="w-full h-px bg-border/50 shrink-0" />
                            <div className="flex flex-col flex-1 min-h-0 gap-2">
                                {isExpanded ? (
                                    <>
                                        <div className="flex items-center justify-between px-2 shrink-0">
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground truncate">
                                                {t('chatHistory')}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={handleNewChatSession}
                                                aria-label={t('newChat')}
                                                title={t('newChat')}
                                                className="flex size-6 items-center justify-center rounded-lg bg-primary/15 text-primary hover:bg-primary/25 transition cursor-pointer shrink-0"
                                            >
                                                <Plus className="size-3.5" />
                                            </button>
                                        </div>
                                        <div className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-0.5">
                                            {chatSessions.map((item) => {
                                                const active = item.id === currentChatId;
                                                return (
                                                    <div
                                                        key={item.id}
                                                        role="button"
                                                        tabIndex={0}
                                                        onClick={() => handleSelectChatSession(item.id)}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter' || e.key === ' ') {
                                                                e.preventDefault();
                                                                handleSelectChatSession(item.id);
                                                            }
                                                        }}
                                                        className={`group flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs transition cursor-pointer ${
                                                            active
                                                                ? 'bg-primary/15 text-primary font-semibold ring-1 ring-primary/25'
                                                                : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground'
                                                        }`}
                                                    >
                                                        <MessageSquare className="size-3.5 shrink-0" />
                                                        <span className="flex-1 min-w-0 truncate text-left">
                                                            {item.title || DEFAULT_SESSION_TITLE}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => handleDeleteChatSession(e, item.id)}
                                                            aria-label={t('deleteChat')}
                                                            title={t('deleteChat')}
                                                            className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition shrink-0 cursor-pointer"
                                                        >
                                                            <Trash2 className="size-3" />
                                                        </button>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </>
                                ) : (
                                    <div className="group relative flex items-center justify-center w-full">
                                        <button
                                            type="button"
                                            onClick={handleNewChatSession}
                                            aria-label={t('newChat')}
                                            className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary hover:bg-primary/25 transition cursor-pointer"
                                        >
                                            <Plus className="size-4" />
                                        </button>
                                        <div className="pointer-events-none absolute left-[calc(100%+12px)] z-50 hidden group-hover:flex items-center px-3 py-1.5 rounded-xl bg-popover/95 text-popover-foreground text-xs font-semibold shadow-xl border border-border/80 whitespace-nowrap animate-in fade-in slide-in-from-left-2 duration-150">
                                            {t('newChat')}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>

                {/* ── BOTTOM SECTION: TOKENS, UPGRADE & PROFILE ─ */}
                <div className="flex flex-col items-center w-full gap-2 mt-auto pt-2 border-t border-border/50">
                    {/* Credit Token Pill (Realtime DB Credits) */}
                    {isAuthenticated && (
                        <div
                            aria-label={t('creditsAvailable')}
                            className={`flex items-center justify-center gap-1.5 w-full py-1.5 px-2 rounded-xl bg-muted/60 border border-border/60 text-[11px] font-mono font-bold text-foreground/90 shadow-2xs hover:bg-muted transition cursor-default ${
                                isExpanded ? '' : 'max-w-[2.75rem]'
                            }`}
                        >
                            <Zap className="size-3.5 text-amber-500 shrink-0 fill-amber-500/30" />
                            <span>{credits !== null ? credits : (isLoadingCredits ? '...' : (user?.credits ?? 0))}</span>
                            {isExpanded && <span className="font-sans font-medium text-muted-foreground ml-0.5">Credits</span>}
                        </div>
                    )}

                    {/* Upgrade Pill Button */}
                    <Link
                        href={`/${locale}/#pricing`}
                        aria-label={t('upgrade')}
                        className="w-full py-1.5 px-2 rounded-xl text-center text-[10.5px] font-bold tracking-tight bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-black shadow-xs transition hover:scale-[1.02] active:scale-[0.98] truncate"
                    >
                        {isExpanded ? t('upgrade') : 'PRO'}
                    </Link>

                    {/* User Avatar / Profile Menu */}
                    {isAuthLoading ? (
                        <div className="h-10 w-full rounded-xl bg-muted/60 animate-pulse" />
                    ) : isAuthenticated && user ? (
                        <div className="relative w-full flex justify-center" ref={profileRef}>
                            <button
                                type="button"
                                onClick={() => {
                                    setProfileOpen(prev => !prev);
                                    setHistoryOpen(false);
                                    setLangOpen(false);
                                }}
                                aria-label={user.name || user.email || t('profile')}
                                className={`group relative flex h-10 w-full items-center rounded-xl bg-primary/10 text-primary transition-all cursor-pointer ${
                                    (user.role || 'Free').toLowerCase() === 'free'
                                        ? ''
                                        : 'border border-amber-400/70 dark:border-amber-400/60 ring-2 ring-pink-500/30 hover:ring-pink-500/50'
                                } ${
                                    isExpanded ? 'px-2.5 gap-2.5 justify-start' : 'w-10 justify-center'
                                }`}
                            >
                                <span className="text-xs font-bold font-mono shrink-0">{userInitial}</span>
                                {isExpanded && (
                                    <span className="text-xs font-semibold text-foreground truncate">
                                        {user.name || user.email?.split('@')[0]}
                                    </span>
                                )}
                                <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-emerald-500 ring-2 ring-card" />
                            </button>

                            {/* Profile Popover */}
                            {profileOpen && (
                                <div className="absolute left-[calc(100%+12px)] bottom-0 w-64 rounded-2xl border border-border/80 bg-card/95 backdrop-blur-2xl p-4 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-150">
                                    <div className="flex items-center gap-3 pb-3 border-b border-border/60">
                                        <div className="flex size-10 items-center justify-center rounded-xl bg-primary/15 text-primary border border-primary/20 text-sm font-bold">
                                            {userInitial}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="text-xs font-semibold text-foreground truncate">
                                                {user.name || user.email?.split('@')[0]}
                                            </p>
                                            <p className="text-[11px] text-muted-foreground truncate">
                                                {user.email}
                                            </p>
                                            <span className="inline-block mt-1 text-[9px] font-semibold px-1.5 py-0.2 rounded-full bg-accent/15 text-accent border border-accent/25">
                                                {user.role || 'Free'}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="py-2 space-y-1">
                                        <Link
                                            href={`/${locale}/profile`}
                                            onClick={() => setProfileOpen(false)}
                                            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-foreground/80 hover:bg-muted hover:text-foreground transition"
                                        >
                                            <UserIcon className="size-4 text-muted-foreground" />
                                            <span>{t('profile')}</span>
                                        </Link>
                                        <Link
                                            href={`/${locale}/library`}
                                            onClick={() => setProfileOpen(false)}
                                            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-foreground/80 hover:bg-muted hover:text-foreground transition"
                                        >
                                            <Library className="size-4 text-muted-foreground" />
                                            <span>{t('myLibrary')}</span>
                                        </Link>
                                    </div>

                                    <div className="pt-2 border-t border-border/60">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setProfileOpen(false);
                                                logout();
                                            }}
                                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-destructive hover:bg-destructive/10 transition cursor-pointer"
                                        >
                                            <LogOut className="size-4" />
                                            <span>{t('logout')}</span>
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="group relative flex items-center w-full">
                            <Link
                                href={`/${locale}/login`}
                                aria-label={t('login')}
                                className={`flex h-11 w-full items-center rounded-xl text-muted-foreground hover:bg-muted/80 hover:text-foreground transition ${
                                    isExpanded ? 'px-3 gap-3 justify-start' : 'justify-center'
                                }`}
                            >
                                <LogIn className="size-5 shrink-0 transition-transform group-hover:scale-110" />
                                <span
                                    className={`text-xs font-medium whitespace-nowrap truncate transition-all duration-200 ${
                                        isExpanded ? 'opacity-100 max-w-[140px]' : 'opacity-0 max-w-0 overflow-hidden'
                                    }`}
                                >
                                    {t('login')}
                                </span>
                            </Link>

                            {!isExpanded && (
                                <div className="pointer-events-none absolute left-[calc(100%+12px)] z-50 hidden group-hover:flex items-center px-3 py-1.5 rounded-xl bg-popover/95 text-popover-foreground text-xs font-semibold shadow-xl border border-border/80 whitespace-nowrap animate-in fade-in slide-in-from-left-2 duration-150">
                                    {t('login')}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </aside>

            {/* ── Recent Projects Flyout Panel ──────────────── */}
            {historyOpen && (
                <div
                    ref={historyRef}
                    className={`hidden lg:flex fixed top-16 w-84 max-h-[78vh] flex-col rounded-3xl border border-border/80 bg-card/95 backdrop-blur-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-left-4 duration-200 ${
                        isExpanded ? 'left-[15.5rem]' : 'left-[4.5rem]'
                    }`}
                >
                    {/* Header */}
                    <div className="flex items-center justify-between px-5 py-3.5 border-b border-border/60 shrink-0">
                        <div className="flex items-center gap-2">
                            <Clock className="size-4 text-primary" />
                            <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                                {t('recentProjects')}
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setHistoryOpen(false)}
                            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition"
                        >
                            <X className="size-4" />
                        </button>
                    </div>

                    {/* Scrollable list */}
                    <div className="flex-1 overflow-y-auto p-3 space-y-3">
                        {isRecentsLoading && recents.length === 0 ? (
                            <div className="py-8 text-center text-xs text-muted-foreground">
                                Loading...
                            </div>
                        ) : recents.length === 0 ? (
                            <div className="py-8 text-center text-xs text-muted-foreground">
                                {t('noRecentProjects')}
                            </div>
                        ) : (
                            timeGroups.map(group => (
                                <div key={group.groupKey} className="space-y-1">
                                    <p className="px-2 font-mono text-[9px] uppercase tracking-wider text-muted-foreground/70 font-bold">
                                        {group.groupKey === 'today' ? t('today') : group.groupKey === 'yesterday' ? t('yesterday') : t('earlier')}
                                    </p>
                                    <div className="space-y-0.5">
                                        {group.projects.map(project => (
                                            <button
                                                key={project.id}
                                                type="button"
                                                onClick={() => handleRecentClick(project)}
                                                className="group w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-muted/80 transition-all"
                                            >
                                                <div className={`shrink-0 size-7 rounded-lg flex items-center justify-center transition-colors ${
                                                    project.type === 'radio'
                                                        ? 'bg-secondary-container/20 text-secondary-container'
                                                        : 'bg-primary/15 text-primary'
                                                }`}>
                                                    {project.type === 'radio' ? (
                                                        <Radio className="size-3.5" />
                                                    ) : (
                                                        <FileText className="size-3.5" />
                                                    )}
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-xs font-medium text-foreground truncate group-hover:text-primary transition-colors">
                                                        {project.title}
                                                    </p>
                                                    <p className="text-[10px] text-muted-foreground">
                                                        {formatRelativeTime(project.timestamp)}
                                                    </p>
                                                </div>
                                                <ChevronRight className="size-3.5 text-muted-foreground/40 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all shrink-0" />
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            ))
                        )}
                    </div>

                    {/* Footer */}
                    <div className="p-3 border-t border-border/60 shrink-0 bg-muted/30">
                        <Link
                            href={`/${locale}/library`}
                            onClick={() => setHistoryOpen(false)}
                            className="flex items-center justify-center gap-2 w-full py-2 rounded-xl text-xs font-semibold bg-secondary hover:bg-muted text-foreground transition"
                        >
                            <span>{t('viewAllLibrary')}</span>
                            <ArrowRight className="size-3.5" />
                        </Link>
                    </div>
                </div>
            )}
        </>
    );
}
