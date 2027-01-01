'use client';

import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { AppLogo } from '@/components/ui/app-logo';
import {
    Radio, FileText, ChevronRight,
    X, ArrowRight, Globe,
    Plus, Trash2, MessageSquare, Copy, RotateCw,
    MoreHorizontal, Pencil, Pin,
    BookOpen, HelpCircle, MessageCircle,
    Cpu, Palette, Layers, DollarSign, Mail,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { de, enUS, fr, vi } from 'date-fns/locale';
import {
    House,
    Plus as PhPlus,
    Books,
    ChatCircle,
    ClockCounterClockwise,
    DotsThree,
    Gear,
    SignIn,
    SignOut,
    Leaf as PhLeaf,
    CaretDown,
    ShieldCheck as PhShieldCheck,
} from '@phosphor-icons/react';
import { useAuth } from '@/hooks/useAuth';
import { useCredits } from './CreditContext';
import { useStudioProject } from './StudioProjectContext';
import { ThemeToggle } from './ThemeToggle';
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
    isServerSessionId,
    loadChatState,
    renameSession,
    saveChatState,
    setCurrentChatSessionId as persistCurrentChatSessionId,
    sortSessionsByUpdated,
    togglePinSession,
} from '@/lib/chatSessions';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuItem,
    DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';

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
    const { data: authSession } = useSession();
    const token =
        authSession?.accessToken ||
        (authSession as { token?: string } | null)?.token ||
        (authSession?.user as { accessToken?: string; token?: string } | undefined)?.accessToken ||
        (authSession?.user as { accessToken?: string; token?: string } | undefined)?.token;
    const { credits, isLoadingCredits } = useCredits();
    const {
        isStudioActive,
        projectName: studioProjectName,
        saveStatus: studioSaveStatus,
        renameStudioProject,
    } = useStudioProject();
    const t = useTranslations('Sidebar');
    const tStudio = useTranslations('StudioEditor.topBar');
    const intlLocale = useLocale();
    const params = useParams();
    const pathname = usePathname();
    const router = useRouter();

    const [historyOpen, setHistoryOpen] = useState(false);
    const [moreOpen, setMoreOpen] = useState(false);
    const [historyTab, setHistoryTab] = useState<'chats' | 'projects'>('chats');
    const [chatSessions, setChatSessions] = useState<ChatSession[]>([]);
    const [currentChatId, setCurrentChatId] = useState<string>('');
    const [openMenuId, setOpenMenuId] = useState<string | null>(null);
    const [renamingId, setRenamingId] = useState<string | null>(null);
    const [renameValue, setRenameValue] = useState<string>('');
    const [isEditingStudioName, setIsEditingStudioName] = useState(false);
    const [studioNameDraft, setStudioNameDraft] = useState('');
    const [studioRenamePos, setStudioRenamePos] = useState<{ top: number; left: number } | null>(null);
    const studioSubItemRef = useRef<HTMLButtonElement>(null);
    const studioNameInputRef = useRef<HTMLInputElement>(null);
    const historyRef = useRef<HTMLDivElement>(null);
    const moreRef = useRef<HTMLDivElement>(null);

    const pathLocale = pathname?.split('/').filter(Boolean)[0];
    const supportedLocales = ['vi', 'en', 'zh', 'ja', 'ko', 'fr', 'de', 'es', 'pt', 'ru'];
    const locale = intlLocale
        || (typeof params?.locale === 'string' && supportedLocales.includes(params.locale) ? params.locale : '')
        || (pathLocale && supportedLocales.includes(pathLocale) ? pathLocale : '')
        || 'vi';

    const { projects: recents, isLoading: isRecentsLoading } = useRecentProjects();
    const timeGroups = useMemo(() => groupByTime(recents), [recents]);

    const syncChatSessions = useCallback(() => {
        const state = loadChatState();
        setChatSessions(state.sessions);
        setCurrentChatId(state.currentSessionId);
    }, []);

    useEffect(() => {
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
    }, [syncChatSessions]);

    // Sync ChatSessions from Database so History works across reloads/devices
    useEffect(() => {
        if (!token) return;
        let cancelled = false;
        const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
        (async () => {
            try {
                const res = await fetch(`${apiBase}/api/chat/sessions`, {
                    headers: { Authorization: `Bearer ${token}` },
                });
                if (!res.ok || cancelled) return;
                const serverRows = (await res.json()) as Array<{
                    id: string;
                    title: string;
                    isPinned?: boolean;
                    createdAt: number;
                    updatedAt: number;
                }>;
                if (cancelled || !Array.isArray(serverRows) || serverRows.length === 0) return;

                const currentLocal = loadChatState();
                const localById = new Map(currentLocal.sessions.map((s) => [s.id, s]));
                const serverIds = new Set(serverRows.map((r) => r.id));

                const mergedServer: ChatSession[] = serverRows.map((row) => {
                    const existing = localById.get(row.id);
                    return {
                        id: row.id,
                        title: row.title || existing?.title || DEFAULT_SESSION_TITLE,
                        isPinned: Boolean(row.isPinned),
                        createdAt: row.createdAt || existing?.createdAt || Date.now(),
                        updatedAt: row.updatedAt || existing?.updatedAt || Date.now(),
                        messages: existing?.messages ?? [],
                    };
                });

                const unsavedLocal = currentLocal.sessions.filter(
                    (s) => !serverIds.has(s.id) && !isServerSessionId(s.id)
                );

                const merged = sortSessionsByUpdated([...unsavedLocal, ...mergedServer]);
                const activeId = merged.some((s) => s.id === currentLocal.currentSessionId)
                    ? currentLocal.currentSessionId
                    : merged[0]?.id || '';
                setChatSessions(merged);
                setCurrentChatId(activeId);
                saveChatState(merged, activeId, true, 'sidebar');
            } catch {
                // fallback silently
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [token]);

    // Close flyout panels when clicking outside
    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            const target = e.target as HTMLElement | null;
            if (target?.closest('[role="menu"]')) return;
            if (historyRef.current && !historyRef.current.contains(target as Node)) {
                setHistoryOpen(false);
            }
            if (moreRef.current && !moreRef.current.contains(target as Node)) {
                setMoreOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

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
        setHistoryOpen(false);
        if (!pathname?.includes('/chat')) {
            router.push(`/${locale}/chat`);
        }
    }

    function handleSelectChatSession(sessionId: string) {
        setCurrentChatId(sessionId);
        persistCurrentChatSessionId(sessionId, true);
        setHistoryOpen(false);
        if (!pathname?.includes('/chat')) {
            router.push(`/${locale}/chat`);
        }
    }

    function handleRetryChatSession(e: React.MouseEvent, chat: ChatSession) {
        e.stopPropagation();
        const lastUserPrompt = [...chat.messages].reverse().find(
            (message) => message.role === 'user' && message.content.trim()
        )?.content;
        if (!lastUserPrompt) return;
        setHistoryOpen(false);
        router.push(`/${locale}/chat?prompt=${encodeURIComponent(lastUserPrompt)}&retry=${Date.now()}`);
    }

    async function handleCopyChatSession(e: React.MouseEvent, chat: ChatSession) {
        e.stopPropagation();
        const transcript = chat.messages
            .filter((message) => message.content.trim())
            .map((message) => `${message.role === 'user' ? 'You' : 'Farnese'}: ${message.content}`)
            .join('\n\n');
        try {
            await navigator.clipboard.writeText(transcript || chat.title || DEFAULT_SESSION_TITLE);
        } catch {
            // Clipboard access can be unavailable outside a secure browser context.
        }
    }

    function handleDeleteChatSession(e: React.MouseEvent, sessionId: string) {
        e.stopPropagation();
        if (token && isServerSessionId(sessionId)) {
            const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
            void fetch(`${apiBase}/api/chat/sessions/${sessionId}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` },
            }).catch(() => {});
        }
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
        const nextCurrentId = currentChatId === sessionId ? remaining[0].id : currentChatId;
        setChatSessions(remaining);
        setCurrentChatId(nextCurrentId);
        saveChatState(remaining, nextCurrentId, true);
    }

    function handleSelectLanguage(targetLocale: string) {
        setMoreOpen(false);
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

    function handleRecentClick(project: RecentProject) {
        setHistoryOpen(false);
        const tab = project.type === 'radio' ? 'radio' : 'text';
        router.push(`/${locale}/generator/radio?tab=${tab}&projectId=${encodeURIComponent(project.id)}`);
    }

    function handleSectionLink(hash: string) {
        setMoreOpen(false);
        const targetId = hash.replace('#', '');
        const el = typeof document !== 'undefined' ? document.getElementById(targetId) : null;
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
            router.push(`/${locale}${hash}`);
        }
    }

    const isActive = (href: string, exact: boolean) => {
        const full = `/${locale}${href === '/' ? '' : href}`;
        if (href === '/') {
            return pathname === full || pathname === `/${locale}`;
        }
        return exact
            ? pathname === full
            : pathname === full || pathname?.startsWith(`${full}/`) || pathname?.startsWith(`${full}?`);
    };

    const navItems = [
        { href: '/', label: t('home'), icon: House, exact: true },
        { href: '/generator/radio', label: t('create'), icon: PhPlus, exact: false },
        { href: '/library', label: t('library'), icon: Books, exact: false },
        { href: '/chat', label: t('chat'), icon: ChatCircle, exact: false },
        ...((user?.role || '').toLowerCase() === 'admin'
            ? [{ href: '/admin', label: t('admin'), icon: PhShieldCheck, exact: false }]
            : []),
    ];

    const dateFnsLocale =
        locale === 'vi' ? vi : locale === 'de' ? de : locale === 'fr' ? fr : enUS;

    const userInitial = (user?.name || user?.email || 'U').charAt(0).toUpperCase();
    const accountTier =
        (user?.role || '').toLowerCase() === 'admin'
            ? t('admin')
            : (user?.role || t('personal'));

    return (
        <>
            {/* ── Mobile Floating Theme Toggle (when Sidebar is hidden) ── */}
            {/* ── Floating Leonardo.AI Style Sidebar ── */}
            <aside className="fixed left-4 top-4 bottom-4 w-20 rounded-3xl bg-white/90 dark:bg-zinc-950/80 backdrop-blur-xl border border-black/5 dark:border-white/10 shadow-xl shadow-black/5 dark:shadow-2xl hidden lg:flex flex-col items-center py-4 px-1.5 justify-between gap-2 z-50 select-none overflow-visible">
                {/* ── TOP: Brand + Vertical Icon Rail ── */}
                <div className="flex flex-col items-center w-full gap-3 flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-0.5">
                    <Link
                        href={`/${locale}`}
                        aria-label="FARNESE.AI"
                        className="group flex flex-col items-center gap-1 rounded-2xl p-1 hover:bg-black/5 dark:hover:bg-white/10 transition"
                    >
                        <AppLogo
                            alt="Farnese"
                            width={40}
                            height={40}
                            className="size-10 ring-1 ring-black/10 dark:ring-white/15 shadow-sm group-hover:scale-105 transition-transform"
                        />
                    </Link>

                    <div className="w-10 h-px bg-black/10 dark:bg-white/10" />

                    <nav className="flex flex-col items-center w-full gap-1.5">
                        {navItems.map(({ href, label, icon: Icon, exact }) => {
                            const active = isActive(href, exact);
                            const fullHref = `/${locale}${href === '/' ? '' : href}`;
                            const isCreateItem = href === '/generator/radio';
                            return (
                                <div key={href} className="flex flex-col items-center w-full gap-1">
                                    <Link
                                        href={fullHref}
                                        aria-label={label}
                                        className={`relative flex flex-col items-center justify-center gap-1 w-full py-2 px-1 rounded-2xl transition-all duration-150 ${
                                            active
                                                ? 'bg-pink-500/15 text-pink-600 dark:text-pink-400 font-semibold ring-1 ring-pink-500/30 shadow-xs'
                                                : 'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-950 dark:hover:text-white'
                                        }`}
                                    >
                                        <Icon size={22} weight={active ? 'fill' : 'bold'} className="shrink-0" />
                                        <span className="text-[10.5px] font-semibold leading-tight text-center truncate w-full px-0.5">
                                            {label}
                                        </span>
                                    </Link>

                                    {isCreateItem && isStudioActive && (
                                        <div className="w-full px-0.5">
                                            <button
                                                ref={studioSubItemRef}
                                                type="button"
                                                onClick={() => {
                                                    const rect = studioSubItemRef.current?.getBoundingClientRect();
                                                    if (rect) {
                                                        setStudioRenamePos({
                                                            top: Math.max(12, Math.min(window.innerHeight - 72, rect.top)),
                                                            left: rect.right + 10,
                                                        });
                                                    }
                                                    setStudioNameDraft(studioProjectName || tStudio('untitledProject'));
                                                    setIsEditingStudioName(true);
                                                    setTimeout(() => studioNameInputRef.current?.select(), 0);
                                                }}
                                                title={`${studioProjectName || tStudio('untitledProject')} — ${tStudio('renameHint')}`}
                                                aria-label={`${studioProjectName || tStudio('untitledProject')} — ${tStudio('renameHint')}`}
                                                className="group flex flex-col items-center gap-0.5 w-full rounded-xl border border-pink-500/20 bg-pink-500/5 hover:bg-pink-500/10 px-1 py-1.5 text-left transition-colors cursor-text"
                                            >
                                                <div className="flex items-center justify-center gap-0.5 w-full min-w-0">
                                                    <span className="text-[9.5px] font-medium text-foreground/90 truncate max-w-full">
                                                        {studioProjectName || tStudio('untitledProject')}
                                                    </span>
                                                    <Pencil className="size-2.5 shrink-0 text-zinc-500 dark:text-zinc-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity" />
                                                </div>
                                                {studioSaveStatus !== 'idle' && (
                                                    <span
                                                        role="status"
                                                        data-testid="studio-save-status"
                                                        title={tStudio(studioSaveStatus)}
                                                        className={`inline-flex items-center gap-1 max-w-full truncate text-[9px] font-medium leading-none ${
                                                            studioSaveStatus === 'saveError' || studioSaveStatus === 'loadError'
                                                                ? 'text-destructive'
                                                                : studioSaveStatus === 'saving'
                                                                    ? 'text-muted-foreground'
                                                                    : 'text-emerald-600 dark:text-emerald-400'
                                                        }`}
                                                    >
                                                        <span
                                                            className={`size-1.5 shrink-0 rounded-full ${
                                                                studioSaveStatus === 'saveError' || studioSaveStatus === 'loadError'
                                                                    ? 'bg-destructive'
                                                                    : studioSaveStatus === 'saving'
                                                                        ? 'bg-muted-foreground animate-pulse'
                                                                        : 'bg-emerald-500'
                                                            }`}
                                                        />
                                                        <span className="truncate">{tStudio(studioSaveStatus)}</span>
                                                    </span>
                                                )}
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        })}

                        {/* History Button (Chat Threads + Recent Projects Flyout) */}
                        <button
                            type="button"
                            onClick={() => {
                                setHistoryOpen((prev) => !prev);
                                setMoreOpen(false);
                            }}
                            aria-label={t('chatHistory')}
                            className={`relative flex flex-col items-center justify-center gap-1 w-full py-2 px-1 rounded-2xl transition-all duration-150 cursor-pointer ${
                                historyOpen
                                    ? 'bg-pink-500/15 text-pink-600 dark:text-pink-400 font-semibold ring-1 ring-pink-500/30'
                                    : 'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-950 dark:hover:text-white'
                            }`}
                        >
                            <ClockCounterClockwise size={22} weight={historyOpen ? 'fill' : 'bold'} className="shrink-0" />
                            <span className="text-[10.5px] font-semibold leading-tight text-center truncate w-full px-0.5">
                                {t('history')}
                            </span>
                            {chatSessions.length > 0 && (
                                <span className="absolute top-1.5 right-3 size-1.5 rounded-full bg-pink-500" />
                            )}
                        </button>
                    </nav>
                </div>

                {/* ── BOTTOM SECTION (Leonardo.AI Stack: More -> hr -> Settings -> Credits -> Upgrade -> Avatar + CaretDown) ── */}
                <div className="relative z-20 shrink-0 flex flex-col items-center w-full gap-2 pt-2">
                    {/* Theme Toggle (Light / Dark Mode) */}
                    <div className="flex items-center justify-center w-full pb-0.5">
                        <ThemeToggle className="size-9 rounded-2xl border-black/5 dark:border-white/10 bg-zinc-100/80 dark:bg-white/5 hover:bg-zinc-200/80 dark:hover:bg-white/10" />
                    </div>

                    {/* More Button -> Opens Flyout Menu */}
                    <button
                        type="button"
                        onClick={() => {
                            setMoreOpen((prev) => !prev);
                            setHistoryOpen(false);
                        }}
                        aria-label={t('more')}
                        className={`flex flex-col items-center justify-center gap-1 w-full py-2 px-1 rounded-2xl transition-all duration-150 cursor-pointer ${
                            moreOpen
                                ? 'bg-pink-500/15 text-pink-600 dark:text-pink-400 font-semibold ring-1 ring-pink-500/30'
                                : 'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-950 dark:hover:text-white'
                        }`}
                    >
                        <DotsThree size={24} weight="bold" className="shrink-0" />
                        <span className="text-[10.5px] font-semibold leading-tight text-center truncate w-full px-0.5">
                            {t('more')}
                        </span>
                    </button>

                    <hr className="w-10 border-zinc-200 dark:border-zinc-800 my-1" />

                    {/* Settings -> Direct link to /[locale]/profile */}
                    <Link
                        href={`/${locale}/profile`}
                        aria-label={t('settings')}
                        className={`flex flex-col items-center justify-center gap-1 w-full py-2 px-1 rounded-2xl transition-all duration-150 ${
                            isActive('/profile', false)
                                ? 'bg-pink-500/15 text-pink-600 dark:text-pink-400 font-semibold ring-1 ring-pink-500/30'
                                : 'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-950 dark:hover:text-white'
                        }`}
                    >
                        <Gear size={22} weight={isActive('/profile', false) ? 'fill' : 'bold'} className="shrink-0" />
                        <span className="text-[10.5px] font-semibold leading-tight text-center truncate w-full px-0.5">
                            {t('settings')}
                        </span>
                    </Link>

                    {isAuthLoading ? (
                        <div className="size-10 rounded-full bg-muted/60 animate-pulse shrink-0 mt-1" />
                    ) : isAuthenticated && user ? (
                        <>
                            {/* Credits (Leaf icon + balance) */}
                            <div
                                aria-label={t('creditsAvailable', { count: credits !== null ? credits : '…' })}
                                title={t('creditsAvailable', { count: credits !== null ? credits : '…' })}
                                className="flex items-center justify-center gap-1.5 w-full py-1 text-xs font-bold text-zinc-800 dark:text-zinc-200 shrink-0"
                            >
                                <PhLeaf size={16} weight="fill" className="text-emerald-500 shrink-0" />
                                <span>{credits !== null ? credits : '…'}</span>
                            </div>

                            {/* Upgrade Button (Green) */}
                            <Link
                                href={`/${locale}/#pricing`}
                                aria-label={t('upgrade')}
                                className="w-full py-1.5 px-2 rounded-lg bg-green-500 hover:bg-green-400 text-black text-[11px] font-bold text-center shadow-xs transition active:scale-95 truncate"
                            >
                                {t('upgrade')}
                            </Link>

                            {/* Avatar + CaretDown -> DropdownMenu (Name, Email, Logout) */}
                            <div className="relative z-30 flex items-center justify-center w-full pt-1 shrink-0">
                                <DropdownMenu>
                                    <DropdownMenuTrigger
                                        aria-label={user.name || user.email || t('profile')}
                                        onClick={(e) => e.stopPropagation()}
                                        className="relative flex items-center justify-center gap-1 rounded-full outline-none cursor-pointer group p-0.5 hover:bg-black/5 dark:hover:bg-white/10 transition"
                                    >
                                        <Avatar className="size-9 ring-2 ring-pink-500/40 group-hover:ring-pink-500 transition">
                                            <AvatarImage src={(user.avatarUrl || user.image) ?? undefined} alt={user.name || 'User'} />
                                            <AvatarFallback className="bg-gradient-to-br from-amber-400 to-orange-500 text-black text-xs font-bold">
                                                {userInitial}
                                            </AvatarFallback>
                                        </Avatar>
                                        <CaretDown size={12} weight="bold" className="text-zinc-600 dark:text-zinc-400 shrink-0" />
                                    </DropdownMenuTrigger>

                                    <DropdownMenuContent side="right" sideOffset={14} className="w-64 z-[999]">
                                        <DropdownMenuLabel className="flex items-center gap-2.5 py-2">
                                            <Avatar className="size-9 shrink-0">
                                                <AvatarImage src={(user.avatarUrl || user.image) ?? undefined} alt={user.name || 'User'} />
                                                <AvatarFallback className="bg-gradient-to-br from-amber-400 to-orange-500 text-black text-xs font-bold">
                                                    {userInitial}
                                                </AvatarFallback>
                                            </Avatar>
                                            <div className="min-w-0 flex-1">
                                                <p className="text-xs font-semibold text-foreground truncate">
                                                    {user.name || user.email?.split('@')[0]}
                                                </p>
                                                {user.email && (
                                                    <p className="text-[11px] font-normal text-muted-foreground truncate">
                                                        {user.email}
                                                    </p>
                                                )}
                                                <span className="inline-block mt-1 text-[10px] font-semibold px-1.5 py-0.2 rounded-full bg-pink-500/15 text-pink-500 border border-pink-500/25">
                                                    {accountTier}
                                                </span>
                                            </div>
                                        </DropdownMenuLabel>

                                        <DropdownMenuSeparator />

                                        <DropdownMenuItem
                                            onClick={() => logout()}
                                            className="text-destructive focus:text-destructive focus:bg-destructive/10 cursor-pointer"
                                        >
                                            <SignOut size={16} weight="bold" />
                                            <span>{t('logout')}</span>
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </div>
                        </>
                    ) : (
                        <Link
                            href={`/${locale}/login`}
                            aria-label={t('login')}
                            className="flex flex-col items-center justify-center gap-1 w-full py-2 px-1 rounded-2xl bg-transparent text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-950 dark:hover:text-white transition-all duration-150"
                        >
                            <SignIn size={22} weight="bold" className="shrink-0" />
                            <span className="text-[10.5px] font-semibold leading-tight text-center truncate w-full px-0.5">
                                {t('login')}
                            </span>
                        </Link>
                    )}
                </div>
            </aside>

            {/* ── History Flyout (Chat Threads + Recent Projects) ── */}
            {historyOpen && (
                <div
                    ref={historyRef}
                    className="hidden lg:flex fixed left-28 top-4 bottom-4 w-80 flex-col rounded-3xl border border-black/10 dark:border-white/10 bg-white/95 dark:bg-zinc-950/90 backdrop-blur-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-left-4 duration-200"
                >
                    <div className="flex items-center justify-between px-4 py-3.5 border-b border-black/10 dark:border-white/10 shrink-0">
                        <div className="flex items-center gap-1.5 bg-muted/60 p-1 rounded-xl">
                            <button
                                type="button"
                                onClick={() => setHistoryTab('chats')}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                                    historyTab === 'chats'
                                        ? 'bg-background text-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground'
                                }`}
                            >
                                {t('chatHistory')}
                            </button>
                            <button
                                type="button"
                                onClick={() => setHistoryTab('projects')}
                                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                                    historyTab === 'projects'
                                        ? 'bg-background text-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground'
                                }`}
                            >
                                {t('recentProjects')}
                            </button>
                        </div>
                        <button
                            type="button"
                            onClick={() => setHistoryOpen(false)}
                            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition cursor-pointer"
                        >
                            <X className="size-4" />
                        </button>
                    </div>

                    {historyTab === 'chats' ? (
                        <div className="flex-1 min-h-0 flex flex-col p-3 gap-2">
                            <button
                                type="button"
                                onClick={handleNewChatSession}
                                className="flex items-center justify-center gap-2 w-full py-2 px-3 rounded-xl bg-pink-600 hover:bg-pink-500 text-white text-xs font-semibold shadow-sm transition cursor-pointer shrink-0"
                            >
                                <Plus className="size-3.5" />
                                <span>{t('newChat')}</span>
                            </button>

                            <div className="flex-1 min-h-0 overflow-y-auto space-y-1 pr-0.5">
                                {chatSessions.map((item) => {
                                    const active = item.id === currentChatId;
                                    const isEditing = renamingId === item.id;
                                    return (
                                        <div
                                            key={item.id}
                                            className={`group rounded-lg px-3 py-2 text-xs transition ${
                                                active
                                                    ? 'bg-zinc-200/80 dark:bg-zinc-800 text-foreground font-semibold'
                                                    : 'text-muted-foreground hover:bg-muted dark:hover:bg-zinc-800/50 hover:text-foreground'
                                            }`}
                                        >
                                            <div className="flex min-w-0 items-center gap-2">
                                                <MessageSquare className="size-3.5 shrink-0" />
                                                {isEditing ? (
                                                    <input
                                                        type="text"
                                                        value={renameValue}
                                                        onChange={(e) => setRenameValue(e.target.value)}
                                                        onClick={(e) => e.stopPropagation()}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter') {
                                                                e.preventDefault();
                                                                e.stopPropagation();
                                                                const next = renameSession(item.id, renameValue);
                                                                setChatSessions(next);
                                                                setRenamingId(null);
                                                                if (token && isServerSessionId(item.id) && renameValue.trim()) {
                                                                    const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
                                                                    void fetch(`${apiBase}/api/chat/sessions/${item.id}`, {
                                                                        method: 'PATCH',
                                                                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                                                                        body: JSON.stringify({ title: renameValue.trim() }),
                                                                    }).catch(() => {});
                                                                }
                                                            } else if (e.key === 'Escape') {
                                                                e.preventDefault();
                                                                e.stopPropagation();
                                                                setRenamingId(null);
                                                            }
                                                        }}
                                                        onBlur={() => {
                                                            const next = renameSession(item.id, renameValue);
                                                            setChatSessions(next);
                                                            setRenamingId(null);
                                                            if (token && isServerSessionId(item.id) && renameValue.trim()) {
                                                                const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
                                                                void fetch(`${apiBase}/api/chat/sessions/${item.id}`, {
                                                                    method: 'PATCH',
                                                                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                                                                    body: JSON.stringify({ title: renameValue.trim() }),
                                                                }).catch(() => {});
                                                            }
                                                        }}
                                                        autoFocus
                                                        className="min-w-0 flex-1 rounded border border-pink-500/50 bg-background/90 px-1.5 py-0.5 text-xs text-foreground outline-none"
                                                    />
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleSelectChatSession(item.id)}
                                                        className="min-w-0 flex-1 truncate py-0.5 text-left"
                                                    >
                                                        {item.title || DEFAULT_SESSION_TITLE}
                                                    </button>
                                                )}
                                                {item.isPinned && !isEditing && <Pin className="size-3 shrink-0 text-pink-500" aria-label={t('pinned')} />}
                                                {!isEditing && (
                                                    <DropdownMenu
                                                        open={openMenuId === item.id}
                                                        onOpenChange={(open) => setOpenMenuId(open ? item.id : null)}
                                                    >
                                                        <DropdownMenuTrigger
                                                            aria-label={t('chatOptions')}
                                                            className="rounded-md p-1 text-zinc-600 dark:text-zinc-400 opacity-0 outline-none transition-opacity hover:bg-black/5 hover:text-foreground focus:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100 dark:hover:bg-white/10"
                                                        >
                                                            <MoreHorizontal className="size-3.5" />
                                                        </DropdownMenuTrigger>
                                                        <DropdownMenuContent align="end" className="z-50 w-40">
                                                            <DropdownMenuItem onClick={() => {
                                                                setOpenMenuId(null);
                                                                setRenamingId(item.id);
                                                                setRenameValue(item.title || DEFAULT_SESSION_TITLE);
                                                            }}>
                                                                <Pencil className="size-3.5" /><span>{t('rename')}</span>
                                                            </DropdownMenuItem>
                                                            <DropdownMenuItem onClick={() => {
                                                                setOpenMenuId(null);
                                                                const next = togglePinSession(item.id);
                                                                setChatSessions(next);
                                                                if (token && isServerSessionId(item.id)) {
                                                                    const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
                                                                    void fetch(`${apiBase}/api/chat/sessions/${item.id}`, {
                                                                        method: 'PATCH',
                                                                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                                                                        body: JSON.stringify({ isPinned: !item.isPinned }),
                                                                    }).catch(() => {});
                                                                }
                                                            }}>
                                                                <Pin className="size-3.5" /><span>{item.isPinned ? t('unpin') : t('pin')}</span>
                                                            </DropdownMenuItem>
                                                            <DropdownMenuSeparator />
                                                            <DropdownMenuItem onClick={(e) => {
                                                                setOpenMenuId(null);
                                                                handleDeleteChatSession(e, item.id);
                                                            }} className="text-destructive focus:bg-destructive/10 focus:text-destructive">
                                                                <Trash2 className="size-3.5" /><span>{t('deleteChat')}</span>
                                                            </DropdownMenuItem>
                                                        </DropdownMenuContent>
                                                    </DropdownMenu>
                                                )}
                                            </div>
                                            {!isEditing && (
                                                <div className="ml-[22px] mt-1 flex flex-col gap-1">
                                                    <span className="text-[11px] font-normal text-zinc-600 dark:text-zinc-400">
                                                        {formatDistanceToNow(new Date(item.updatedAt), { addSuffix: true, locale: dateFnsLocale })}
                                                    </span>
                                                    <div className="flex items-center gap-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                                                        <button type="button" onClick={(e) => handleRetryChatSession(e, item)} aria-label={t('retry')} title={t('retry')} className="text-zinc-600 dark:text-zinc-400 transition-colors hover:text-pink-500 focus-visible:text-pink-500">
                                                            <RotateCw className="size-4" />
                                                        </button>
                                                        <button type="button" onClick={(e) => { e.stopPropagation(); setRenamingId(item.id); setRenameValue(item.title || DEFAULT_SESSION_TITLE); }} aria-label={t('rename')} title={t('rename')} className="text-zinc-600 dark:text-zinc-400 transition-colors hover:text-pink-500 focus-visible:text-pink-500">
                                                            <Pencil className="size-4" />
                                                        </button>
                                                        <button type="button" onClick={(e) => void handleCopyChatSession(e, item)} aria-label={t('copy')} title={t('copy')} className="text-zinc-600 dark:text-zinc-400 transition-colors hover:text-pink-500 focus-visible:text-pink-500">
                                                            <Copy className="size-4" />
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="flex-1 overflow-y-auto p-3 space-y-3">
                                {isRecentsLoading && recents.length === 0 ? (
                                    <div className="py-8 text-center text-xs text-zinc-600 dark:text-zinc-400">{t('loading')}</div>
                                ) : recents.length === 0 ? (
                                    <div className="py-8 text-center text-xs text-muted-foreground">{t('noRecentProjects')}</div>
                                ) : (
                                    timeGroups.map((group) => (
                                        <div key={group.groupKey} className="space-y-1">
                                            <p className="px-2 font-mono text-[9px] uppercase tracking-wider text-muted-foreground/70 font-bold">
                                                {group.groupKey === 'today' ? t('today') : group.groupKey === 'yesterday' ? t('yesterday') : t('earlier')}
                                            </p>
                                            <div className="space-y-0.5">
                                                {group.projects.map((project) => (
                                                    <button
                                                        key={project.id}
                                                        type="button"
                                                        onClick={() => handleRecentClick(project)}
                                                        className="group w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-muted/80 transition-all cursor-pointer"
                                                    >
                                                        <div className="shrink-0 size-7 rounded-lg flex items-center justify-center bg-pink-500/15 text-pink-500">
                                                            {project.type === 'radio' ? <Radio className="size-3.5" /> : <FileText className="size-3.5" />}
                                                        </div>
                                                        <div className="min-w-0 flex-1">
                                                            <p className="text-xs font-medium text-foreground truncate group-hover:text-pink-500 transition-colors">
                                                                {project.title}
                                                            </p>
                                                            <p className="text-[10px] text-muted-foreground">
                                                                {formatRelativeTime(project.timestamp)}
                                                            </p>
                                                        </div>
                                                        <ChevronRight className="size-3.5 text-muted-foreground/40 opacity-0 group-hover:opacity-100 transition-all shrink-0" />
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                            <div className="p-3 border-t border-black/10 dark:border-white/10 shrink-0 bg-muted/30">
                                <Link
                                    href={`/${locale}/library`}
                                    onClick={() => setHistoryOpen(false)}
                                    className="flex items-center justify-center gap-2 w-full py-2 rounded-xl text-xs font-semibold bg-secondary hover:bg-muted text-foreground transition"
                                >
                                    <span>{t('viewAllLibrary')}</span>
                                    <ArrowRight className="size-3.5" />
                                </Link>
                            </div>
                        </>
                    )}
                </div>
            )}

            {/* ── More Flyout Menu (Leonardo.AI Reference Style, Light/Dark Sync) ── */}
            {moreOpen && (
                <div
                    ref={moreRef}
                    className="hidden lg:flex fixed left-28 top-4 bottom-4 w-[336px] flex-col justify-between rounded-3xl border border-black/10 dark:border-white/10 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-2xl shadow-2xl p-6 z-50 overflow-hidden text-zinc-900 dark:text-white animate-in fade-in slide-in-from-left-4 duration-200"
                >
                    {/* Header */}
                    <div className="flex items-center justify-between pb-4 shrink-0">
                        <span className="text-lg font-extrabold tracking-tight text-zinc-900 dark:text-white">
                            FARNESE.AI
                        </span>
                        <button
                            type="button"
                            onClick={() => setMoreOpen(false)}
                            aria-label={t('close')}
                            className="rounded-xl p-1.5 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-900 dark:hover:text-white transition cursor-pointer"
                        >
                            <X className="size-4" />
                        </button>
                    </div>

                    {/* Scrollable Items */}
                    <div className="flex-1 min-h-0 overflow-y-auto pr-1 -mr-1">
                        {/* Nhóm 1: Công cụ */}
                        <div className="flex flex-col gap-1.5">
                            <div className="flex items-start gap-3.5 px-3 py-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/5 transition cursor-default">
                                <Palette className="size-5 text-zinc-600 dark:text-zinc-300 shrink-0 mt-0.5" />
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                        <span className="text-sm font-semibold text-zinc-900 dark:text-white">{t('moreMenu.realtimeCanvas')}</span>
                                        <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded-full bg-zinc-200/80 dark:bg-white/10 text-zinc-600 dark:text-zinc-300">
                                            {t('soon')}
                                        </span>
                                    </div>
                                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                                        {t('moreMenu.realtimeCanvasDesc')}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-start gap-3.5 px-3 py-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/5 transition cursor-default">
                                <Cpu className="size-5 text-zinc-600 dark:text-zinc-300 shrink-0 mt-0.5" />
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                        <span className="text-sm font-semibold text-zinc-900 dark:text-white">{t('moreMenu.modelsTraining')}</span>
                                        <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded-full bg-zinc-200/80 dark:bg-white/10 text-zinc-600 dark:text-zinc-300">
                                            {t('soon')}
                                        </span>
                                    </div>
                                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                                        {t('moreMenu.modelsTrainingDesc')}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <hr className="border-zinc-200 dark:border-white/10 my-4" />

                        {/* Nhóm 2: Hỗ trợ */}
                        <div className="flex flex-col gap-1.5">
                            <button
                                type="button"
                                onClick={() => handleSectionLink('#features')}
                                className="w-full flex items-start gap-3.5 px-3 py-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/5 transition text-left cursor-pointer"
                            >
                                <BookOpen className="size-5 text-zinc-600 dark:text-zinc-300 shrink-0 mt-0.5" />
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-semibold text-zinc-900 dark:text-white">{t('moreMenu.learn')}</p>
                                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                                        {t('moreMenu.learnDesc')}
                                    </p>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => handleSectionLink('#faq')}
                                className="w-full flex items-start gap-3.5 px-3 py-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/5 transition text-left cursor-pointer"
                            >
                                <HelpCircle className="size-5 text-zinc-600 dark:text-zinc-300 shrink-0 mt-0.5" />
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-semibold text-zinc-900 dark:text-white">{t('moreMenu.faqHelp')}</p>
                                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                                        {t('moreMenu.faqHelpDesc')}
                                    </p>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => handleSectionLink('#contact')}
                                className="w-full flex items-start gap-3.5 px-3 py-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/5 transition text-left cursor-pointer"
                            >
                                <MessageCircle className="size-5 text-zinc-600 dark:text-zinc-300 shrink-0 mt-0.5" />
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-semibold text-zinc-900 dark:text-white">{t('moreMenu.feedback')}</p>
                                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                                        {t('moreMenu.feedbackDesc')}
                                    </p>
                                </div>
                            </button>
                        </div>

                        <hr className="border-zinc-200 dark:border-white/10 my-4" />

                        {/* Nhóm 3: Điều hướng cũ */}
                        <div className="flex flex-col gap-1">
                            {[
                                {
                                    label: t('moreMenu.features'),
                                    desc: t('moreMenu.learnDesc'),
                                    hash: '#features',
                                    Icon: Layers,
                                },
                                {
                                    label: t('moreMenu.pricing'),
                                    desc: t('upgrade'),
                                    hash: '#pricing',
                                    Icon: DollarSign,
                                },
                                {
                                    label: t('moreMenu.faq'),
                                    desc: t('moreMenu.faqHelpDesc'),
                                    hash: '#faq',
                                    Icon: HelpCircle,
                                },
                                {
                                    label: t('moreMenu.contact'),
                                    desc: t('moreMenu.feedbackDesc'),
                                    hash: '#contact',
                                    Icon: Mail,
                                },
                            ].map(({ label, desc, hash, Icon }) => (
                                <button
                                    key={hash}
                                    type="button"
                                    onClick={() => handleSectionLink(hash)}
                                    className="w-full flex items-start gap-3.5 px-3 py-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/5 transition text-left cursor-pointer"
                                >
                                    <Icon className="size-5 text-zinc-600 dark:text-zinc-300 shrink-0 mt-0.5" />
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold text-zinc-900 dark:text-white">{label}</p>
                                        <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">{desc}</p>
                                    </div>
                                </button>
                            ))}
                        </div>

                        <hr className="border-zinc-200 dark:border-white/10 my-4" />

                        {/* Chọn ngôn ngữ gọn gàng */}
                        <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-zinc-100/80 dark:bg-white/5">
                            <div className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                                <Globe className="size-4 text-zinc-600 dark:text-zinc-300 shrink-0" />
                                <span>{t('language')}</span>
                            </div>
                            <select
                                value={locale}
                                onChange={(e) => handleSelectLanguage(e.target.value)}
                                aria-label={t('language')}
                                className="bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-white border border-zinc-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 outline-none focus:border-pink-500 cursor-pointer"
                            >
                                {LANGUAGES.map((item) => (
                                    <option key={item.code} value={item.code} className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                                        {item.flag} {item.native}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {/* Footer: Legal Links + Social Icons */}
                    <div className="pt-4 mt-4 border-t border-zinc-200 dark:border-white/10 shrink-0 space-y-3">
                        <div className="flex items-center justify-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                            <Link
                                href={`/${locale}/terms`}
                                onClick={() => setMoreOpen(false)}
                                className="hover:text-zinc-900 dark:hover:text-white transition"
                            >
                                {t('moreMenu.terms')}
                            </Link>
                            <span className="text-zinc-300 dark:text-zinc-600">|</span>
                            <Link
                                href={`/${locale}/terms`}
                                onClick={() => setMoreOpen(false)}
                                className="hover:text-zinc-900 dark:hover:text-white transition"
                            >
                                {t('moreMenu.dmca')}
                            </Link>
                            <span className="text-zinc-300 dark:text-zinc-600">|</span>
                            <Link
                                href={`/${locale}/privacy`}
                                onClick={() => setMoreOpen(false)}
                                className="hover:text-zinc-900 dark:hover:text-white transition"
                            >
                                {t('moreMenu.privacyPolicy')}
                            </Link>
                        </div>

                        <div className="flex items-center justify-center gap-4 text-zinc-500 dark:text-zinc-400">
                            <Link
                                href={`/${locale}`}
                                onClick={() => setMoreOpen(false)}
                                aria-label="Website"
                                className="hover:text-zinc-900 dark:hover:text-white transition"
                            >
                                <Globe className="size-4" />
                            </Link>
                            <a
                                href="#contact"
                                onClick={(e) => {
                                    e.preventDefault();
                                    handleSectionLink('#contact');
                                }}
                                aria-label="Discord"
                                className="hover:text-zinc-900 dark:hover:text-white transition"
                            >
                                <svg className="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028Z" />
                                </svg>
                            </a>
                            <a
                                href="#contact"
                                onClick={(e) => {
                                    e.preventDefault();
                                    handleSectionLink('#contact');
                                }}
                                aria-label="X"
                                className="hover:text-zinc-900 dark:hover:text-white transition"
                            >
                                <svg className="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                                </svg>
                            </a>
                            <a
                                href="#contact"
                                onClick={(e) => {
                                    e.preventDefault();
                                    handleSectionLink('#contact');
                                }}
                                aria-label="Facebook"
                                className="hover:text-zinc-900 dark:hover:text-white transition"
                            >
                                <svg className="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                    <path d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12Z" />
                                </svg>
                            </a>
                        </div>
                    </div>
                </div>
            )}

            {/* Contextual Studio Project Rename Popover */}
            {isStudioActive && isEditingStudioName && studioRenamePos && (
                <div
                    className="fixed z-[1000] rounded-xl border border-border bg-popover/95 backdrop-blur-md p-2 shadow-xl"
                    style={{ top: studioRenamePos.top, left: studioRenamePos.left }}
                >
                    <input
                        ref={studioNameInputRef}
                        type="text"
                        maxLength={256}
                        value={studioNameDraft}
                        onChange={(e) => setStudioNameDraft(e.target.value)}
                        onBlur={() => {
                            const next = studioNameDraft.trim() || tStudio('untitledProject');
                            renameStudioProject(next);
                            setIsEditingStudioName(false);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                const next = studioNameDraft.trim() || tStudio('untitledProject');
                                renameStudioProject(next);
                                setIsEditingStudioName(false);
                            } else if (e.key === 'Escape') {
                                setStudioNameDraft(studioProjectName || tStudio('untitledProject'));
                                setIsEditingStudioName(false);
                            }
                        }}
                        autoFocus
                        aria-label={tStudio('projectNameAria')}
                        className="w-56 rounded-lg border border-pink-500/60 bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground outline-none ring-2 ring-pink-500/15"
                    />
                </div>
            )}
        </>
    );
}
