'use client';

import React, { Suspense, useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams, useRouter, useParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
    Sparkles,
    Send,
    Bot,
    User,
    Trash2,
    Copy,
    Check,
    FileText,
    Mic,
    Music,
    Lightbulb,
    Layers,
    Settings,
    RotateCcw,
    ThumbsUp,
} from 'lucide-react';
import { TaskBoard } from '@/components/chat/TaskBoard';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';
import {
    type ChatMessage,
    type ChatSession,
    CHAT_PREFS_STORAGE_KEY,
    CHAT_SESSIONS_EVENT,
    CHAT_SESSIONS_STORAGE_KEY,
    CURRENT_SESSION_ID_KEY,
    DEFAULT_SESSION_TITLE,
    ONBOARDING_GREETING,
    createNewChatSession,
    loadChatState,
    saveChatState,
    sortSessionsByUpdated,
} from '@/lib/chatSessions';

type FilterId = 'all' | 'script' | 'voice' | 'audio' | 'tips';

function ChatWorkspaceInner() {
    const t = useTranslations('ChatAgent');
    const tBoard = useTranslations('TaskBoard');
    const { data: session, status: authStatus } = useSession();
    const token =
        session?.accessToken ||
        (session as { token?: string } | null)?.token ||
        (session?.user as { accessToken?: string; token?: string } | undefined)?.accessToken ||
        (session?.user as { accessToken?: string; token?: string } | undefined)?.token;
    const searchParams = useSearchParams();
    const router = useRouter();
    const params = useParams();
    const locale = (params?.locale as string) || 'vi';

    const [promptInput, setPromptInput] = useState('');
    const [activeFilter, setActiveFilter] = useState<FilterId>('all');
    const [sessions, setSessions] = useState<ChatSession[]>([]);
    const [currentSessionId, setCurrentSessionId] = useState<string>('');
    const [userPrefs, setUserPrefs] = useState<string>('');
    const [showOnboarding, setShowOnboarding] = useState<boolean>(false);
    const [onboardingInput, setOnboardingInput] = useState<string>('');
    const [isHydrated, setIsHydrated] = useState(false);
    const [taskRefreshTrigger, setTaskRefreshTrigger] = useState(0);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const consumedUrlPromptRef = useRef<string | null>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const bottomRef = useRef<HTMLDivElement>(null);

    const currentSession =
        sessions.find((s) => s.id === currentSessionId) || sessions[0] || null;
    const messages = currentSession?.messages ?? [];

    // Load sessions, currentSessionId & onboarding preferences from localStorage on mount
    useEffect(() => {
        const timer = setTimeout(() => {
            try {
                const savedPrefs = localStorage.getItem(CHAT_PREFS_STORAGE_KEY)?.trim() || '';
                if (savedPrefs) {
                    setUserPrefs(savedPrefs);
                    setShowOnboarding(false);
                } else {
                    setShowOnboarding(true);
                }
                const state = loadChatState();
                setSessions(state.sessions);
                setCurrentSessionId(state.currentSessionId);
            } catch {
                // ignore corrupted storage
            } finally {
                setIsHydrated(true);
            }
        }, 0);

        const handleSyncEvent = (e: Event) => {
            const detail = (e as CustomEvent<{ source?: string }>).detail;
            if (detail?.source === 'chat-page') return;
            const state = loadChatState();
            setSessions(state.sessions);
            setCurrentSessionId(state.currentSessionId);
        };

        const handleStorageEvent = (e: StorageEvent) => {
            if (e.key === CHAT_SESSIONS_STORAGE_KEY || e.key === CURRENT_SESSION_ID_KEY) {
                const state = loadChatState();
                setSessions(state.sessions);
                setCurrentSessionId(state.currentSessionId);
            }
        };

        window.addEventListener(CHAT_SESSIONS_EVENT, handleSyncEvent);
        window.addEventListener('storage', handleStorageEvent);

        return () => {
            clearTimeout(timer);
            window.removeEventListener(CHAT_SESSIONS_EVENT, handleSyncEvent);
            window.removeEventListener('storage', handleStorageEvent);
        };
    }, []);

    // Auto-scroll to latest message whenever active session or messages update
    useEffect(() => {
        if (!isHydrated) return;
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [currentSessionId, messages.length, isHydrated]);

    // Auto-resize bottom textarea
    useEffect(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${Math.min(Math.max(el.scrollHeight, 44), 160)}px`;
    }, [promptInput]);

    const sendPrompt = useCallback(
        async (rawText: string, filterTag: FilterId = 'all', forceNewSession = false) => {
            const trimmed = rawText.trim();
            if (!trimmed) return;

            let effectivePrefs = userPrefs;
            if (!effectivePrefs) {
                effectivePrefs = trimmed.slice(0, 500);
                setUserPrefs(effectivePrefs);
                try {
                    localStorage.setItem(CHAT_PREFS_STORAGE_KEY, effectivePrefs);
                } catch {
                    // ignore
                }
            }

            const now = Date.now();
            const userMsgId = `msg_${now}_${Math.random().toString(36).slice(2, 7)}_u`;
            const assistantMsgId = `msg_${now}_${Math.random().toString(36).slice(2, 7)}_a`;

            const userMessage: ChatMessage = {
                id: userMsgId,
                role: 'user',
                content: trimmed,
                createdAt: now,
                filterTag,
            };
            const loadingAssistantMessage: ChatMessage = {
                id: assistantMsgId,
                role: 'assistant',
                content: '',
                createdAt: now,
                filterTag,
                isLoading: true,
            };

            let targetSessionId = currentSessionId;
            setSessions((prev) => {
                let baseList = prev;
                let target = baseList.find((s) => s.id === targetSessionId) || baseList[0];

                if (
                    forceNewSession &&
                    target &&
                    target.messages.some((m) => m.role === 'user')
                ) {
                    const fresh = createNewChatSession(false);
                    targetSessionId = fresh.id;
                    target = fresh;
                    baseList = [fresh, ...baseList];
                } else if (!target) {
                    const fresh = createNewChatSession(false);
                    targetSessionId = fresh.id;
                    target = fresh;
                    baseList = [fresh];
                } else {
                    targetSessionId = target.id;
                }

                const nextTitle =
                    !target.title || target.title === DEFAULT_SESSION_TITLE
                        ? trimmed.slice(0, 30)
                        : target.title;

                const updated = sortSessionsByUpdated(
                    baseList.map((s) =>
                        s.id === targetSessionId
                            ? {
                                  ...s,
                                  title: nextTitle,
                                  messages: [...s.messages, userMessage, loadingAssistantMessage],
                                  updatedAt: now,
                              }
                            : s
                    )
                );
                saveChatState(updated, targetSessionId, true, 'chat-page');
                return updated;
            });
            setCurrentSessionId(targetSessionId);

            const applyAssistantReply = (
                replyText: string,
                options: { tasksUpdated?: boolean; isError?: boolean }
            ) => {
                const replyTs = Date.now();
                setSessions((prev) => {
                    const updated = sortSessionsByUpdated(
                        prev.map((s) =>
                            s.id === targetSessionId
                                ? {
                                      ...s,
                                      updatedAt: replyTs,
                                      messages: s.messages.map((m) =>
                                          m.id === assistantMsgId
                                              ? {
                                                    ...m,
                                                    content: replyText,
                                                    createdAt: replyTs,
                                                    tasksUpdated: options.tasksUpdated,
                                                    isLoading: false,
                                                    isError: options.isError,
                                                }
                                              : m
                                      ),
                                  }
                                : s
                        )
                    );
                    saveChatState(updated, targetSessionId, true, 'chat-page');
                    return updated;
                });
            };

            try {
                const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
                const res = await fetch(`${apiBase}/api/chat/ask`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(token ? { Authorization: `Bearer ${token}` } : {}),
                    },
                    body: JSON.stringify({
                        message: trimmed,
                        preferences: effectivePrefs || undefined,
                    }),
                });

                if (handleUnauthorized401(res.status)) return;
                const data = await res.json().catch(() => null);
                if (!res.ok || !data?.reply) {
                    const errMsg = data?.message || t('error');
                    applyAssistantReply(errMsg, { isError: true });
                    return;
                }

                const tasksUpdated = Boolean(data.tasksUpdated);
                if (tasksUpdated) {
                    setTaskRefreshTrigger((n) => n + 1);
                }

                applyAssistantReply(data.reply, { tasksUpdated, isError: false });
            } catch {
                applyAssistantReply(t('error'), { isError: true });
            } finally {
                setTimeout(() => textareaRef.current?.focus(), 50);
            }
        },
        [t, token, userPrefs, currentSessionId]
    );

    // Read ?prompt=... from URL on load and auto-trigger /api/chat/ask
    useEffect(() => {
        if (!isHydrated || showOnboarding) return;
        const urlPrompt = searchParams?.get('prompt')?.trim();
        if (!urlPrompt) return;
        if (consumedUrlPromptRef.current === urlPrompt) return;
        consumedUrlPromptRef.current = urlPrompt;

        void sendPrompt(urlPrompt, activeFilter, true);
        router.replace(`/${locale}/chat`, { scroll: false });
    }, [isHydrated, showOnboarding, searchParams, sendPrompt, activeFilter, router, locale]);

    const handleFormSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = promptInput.trim();
        if (!trimmed) return;
        setPromptInput('');
        void sendPrompt(trimmed, activeFilter);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            const trimmed = promptInput.trim();
            if (!trimmed) return;
            setPromptInput('');
            void sendPrompt(trimmed, activeFilter);
        }
    };

    const handleClearHistory = () => {
        const now = Date.now();
        const nextMessages: ChatMessage[] = !userPrefs
            ? [
                  {
                      id: `onboarding_${now}`,
                      role: 'assistant',
                      content: ONBOARDING_GREETING,
                      createdAt: now,
                  },
              ]
            : [];

        setSessions((prev) => {
            const updated = sortSessionsByUpdated(
                prev.map((s) =>
                    s.id === currentSessionId
                        ? {
                              ...s,
                              title: DEFAULT_SESSION_TITLE,
                              messages: nextMessages,
                              updatedAt: now,
                          }
                        : s
                )
            );
            saveChatState(updated, currentSessionId, true, 'chat-page');
            return updated;
        });
    };

    const handleCopy = async (id: string, text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopiedId(id);
            setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
        } catch {
            // ignore
        }
    };

    const filters: { id: FilterId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
        { id: 'all', label: t('filters.all'), icon: Layers },
        { id: 'script', label: t('filters.script'), icon: FileText },
        { id: 'voice', label: t('filters.voice'), icon: Mic },
        { id: 'audio', label: t('filters.audio'), icon: Music },
        { id: 'tips', label: t('filters.tips'), icon: Lightbulb },
    ];

    const handleSaveOnboarding = (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = onboardingInput.trim().slice(0, 500);
        if (!trimmed) return;
        setUserPrefs(trimmed);
        setShowOnboarding(false);
        try {
            localStorage.setItem(CHAT_PREFS_STORAGE_KEY, trimmed);
        } catch {
            // ignore
        }
    };

    const handleOpenPreferences = () => {
        setOnboardingInput(userPrefs);
        setShowOnboarding(true);
    };

    const handleToggleLike = (msgId: string) => {
        setSessions((prev) => {
            const updated = prev.map((s) =>
                s.id === currentSessionId
                    ? {
                          ...s,
                          messages: s.messages.map((m) =>
                              m.id === msgId ? { ...m, liked: !m.liked } : m
                          ),
                      }
                    : s
            );
            saveChatState(updated, currentSessionId, true, 'chat-page');
            return updated;
        });
    };

    const handleRegenerate = (msgIndex: number) => {
        if (isAnyLoading) return;
        for (let i = msgIndex - 1; i >= 0; i--) {
            if (messages[i]?.role === 'user' && messages[i].content.trim()) {
                void sendPrompt(messages[i].content, activeFilter);
                return;
            }
        }
    };

    useEffect(() => {
        if (authStatus === 'unauthenticated') {
            router.replace(`/${locale}/login?callbackUrl=${encodeURIComponent(`/${locale}/chat`)}`);
        }
    }, [authStatus, locale, router]);

    const userAvatarUrl = session?.user?.image || null;
    const userInitial = (session?.user?.name || session?.user?.email || 'U')
        .charAt(0)
        .toUpperCase();

    const isAnyLoading = messages.some((item) => item.isLoading);

    if (authStatus === 'loading' || authStatus === 'unauthenticated') {
        return (
            <div className="min-h-full bg-background p-8 flex items-center justify-center text-sm text-muted-foreground">
                Loading...
            </div>
        );
    }

    return (
        <div className="relative min-h-full bg-background text-foreground overflow-hidden">
            {/* ── Ambient Background Grid & Radial Glow ── */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(120,120,120,0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(120,120,120,0.06)_1px,transparent_1px)] bg-[size:32px_32px]"
            />
            <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 left-1/4 size-96 rounded-full bg-pink-500/10 blur-3xl"
            />
            <div
                aria-hidden="true"
                className="pointer-events-none absolute top-1/3 right-1/6 size-96 rounded-full bg-purple-500/10 blur-3xl"
            />

            <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-8 space-y-6">
                {/* ── Top Header + Settings + Clear History ── */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="flex size-10 items-center justify-center rounded-xl bg-pink-600/15 text-pink-500 border border-pink-500/30">
                            <Sparkles className="size-5" />
                        </div>
                        <div>
                            <h1 className="text-lg sm:text-xl font-bold tracking-tight">{t('title')}</h1>
                            <p className="text-xs text-muted-foreground">{t('subtitle')}</p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={handleOpenPreferences}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card hover:bg-muted px-3 py-2 text-xs font-medium text-foreground transition cursor-pointer"
                        >
                            <Settings className="size-3.5 text-pink-500" />
                            <span>Cài đặt xưng hô</span>
                        </button>

                        {messages.length > 0 && !showOnboarding && (
                            <button
                                type="button"
                                onClick={handleClearHistory}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card hover:bg-destructive/10 hover:text-destructive hover:border-destructive/40 px-3 py-2 text-xs font-medium text-muted-foreground transition cursor-pointer"
                            >
                                <Trash2 className="size-3.5" />
                                <span>{t('clearHistory')}</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* ── 2-Column Workspace: Left 2/3 Chat | Right 1/3 TaskBoard ── */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                    <div className="lg:col-span-2 flex flex-col min-w-0 min-h-[72vh] justify-between gap-5">
                        {isHydrated && showOnboarding ? (
                            <div className="space-y-4">
                                <article className="rounded-2xl border border-pink-500/30 bg-card shadow-sm overflow-hidden">
                                    <div className="flex items-center justify-between gap-2 border-b border-border/40 bg-pink-500/5 px-4 sm:px-5 py-2.5">
                                        <div className="flex items-center gap-2">
                                            <div className="flex size-6 shrink-0 items-center justify-center rounded-full bg-pink-600/15 text-pink-500 border border-pink-500/30">
                                                <Bot className="size-3.5" />
                                            </div>
                                            <span className="text-xs font-semibold text-foreground">Farnese</span>
                                        </div>
                                        <span className="inline-flex items-center rounded-full border border-pink-500/30 bg-pink-500/10 px-2 py-0.5 text-[10px] font-semibold text-pink-500">
                                            Cài đặt xưng hô
                                        </span>
                                    </div>
                                    <div className="px-4 sm:px-5 py-4 text-xs sm:text-sm leading-relaxed text-foreground whitespace-pre-line">
                                        {ONBOARDING_GREETING}
                                    </div>
                                </article>

                                <form
                                    onSubmit={handleSaveOnboarding}
                                    className="rounded-2xl border border-border bg-card shadow-lg p-4 space-y-3 focus-within:border-pink-500/70 focus-within:ring-2 focus-within:ring-pink-500/20 transition"
                                >
                                    <textarea
                                        value={onboardingInput}
                                        onChange={(e) => setOnboardingInput(e.target.value)}
                                        placeholder="Ví dụ: Gọi mình là Minh, xưng hô bạn - mình, trả lời ngắn gọn..."
                                        rows={3}
                                        className="w-full bg-transparent resize-none outline-none text-foreground placeholder:text-muted-foreground text-sm leading-relaxed"
                                    />
                                    <div className="flex items-center justify-end gap-2">
                                        {userPrefs && (
                                            <button
                                                type="button"
                                                onClick={() => setShowOnboarding(false)}
                                                className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-muted-foreground hover:bg-muted transition cursor-pointer"
                                            >
                                                Hủy
                                            </button>
                                        )}
                                        <button
                                            type="submit"
                                            disabled={!onboardingInput.trim()}
                                            className="inline-flex items-center gap-1.5 rounded-xl bg-pink-600 hover:bg-pink-500 px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-md shadow-pink-600/25 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                        >
                                            <Check className="size-4" />
                                            <span>Lưu & Bắt đầu</span>
                                        </button>
                                    </div>
                                </form>
                            </div>
                        ) : (
                        <>
                        {/* ── Conversation Timeline ── */}
                        <div className="space-y-3">
                            {isHydrated && messages.length === 0 && (
                                <div className="rounded-2xl border border-dashed border-border bg-card/50 p-8 text-center space-y-2">
                                    <Sparkles className="size-6 text-pink-500 mx-auto" />
                                    <p className="text-sm font-semibold text-foreground">{t('emptyTitle')}</p>
                                    <p className="text-xs text-muted-foreground max-w-md mx-auto">{t('emptyDesc')}</p>
                                </div>
                            )}
                            {messages.map((msg, msgIndex) =>
                                msg.role === 'user' ? (
                                    <article
                                        key={msg.id}
                                        className="rounded-2xl border border-pink-500/20 bg-pink-500/10 px-4 sm:px-5 py-3.5 shadow-xs backdrop-blur-sm"
                                    >
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="flex items-start gap-3 min-w-0">
                                                {userAvatarUrl ? (
                                                    // eslint-disable-next-line @next/next/no-img-element
                                                    <img
                                                        src={userAvatarUrl}
                                                        alt={session?.user?.name || 'User'}
                                                        className="size-8 shrink-0 rounded-full object-cover ring-2 ring-pink-500/30 mt-0.5"
                                                    />
                                                ) : (
                                                    <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-pink-500/20 text-pink-600 dark:text-pink-300 border border-pink-500/30 text-xs font-bold mt-0.5">
                                                        {userInitial || <User className="size-3.5" />}
                                                    </div>
                                                )}
                                                <p className="text-sm font-medium text-foreground whitespace-pre-wrap break-words pt-1">
                                                    {msg.content}
                                                </p>
                                            </div>
                                            <span className="text-[10px] text-muted-foreground shrink-0 pt-1.5">
                                                {new Date(msg.createdAt).toLocaleTimeString([], {
                                                    hour: '2-digit',
                                                    minute: '2-digit',
                                                })}
                                            </span>
                                        </div>
                                    </article>
                                ) : (
                                    <article
                                        key={msg.id}
                                        className="group rounded-2xl border border-zinc-200/80 dark:border-zinc-800/50 bg-white/85 dark:bg-zinc-900/50 shadow-sm backdrop-blur-sm overflow-hidden transition hover:border-pink-500/30"
                                    >
                                        <div className="flex items-center justify-between gap-2 border-b border-zinc-200/60 dark:border-zinc-800/60 bg-zinc-50/70 dark:bg-zinc-900/40 px-4 sm:px-5 py-2.5">
                                            <div className="flex items-center gap-2.5">
                                                <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-fuchsia-600 text-white shadow-sm shadow-pink-500/30">
                                                    <Sparkles className="size-3.5" />
                                                </div>
                                                <span className="text-xs font-semibold text-foreground">Farnese</span>
                                            </div>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                {msg.tasksUpdated && (
                                                    <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                                        {tBoard('tasksUpdatedBadge')}
                                                    </span>
                                                )}
                                                <span className="inline-flex items-center rounded-full border border-pink-500/30 bg-pink-500/10 px-2 py-0.5 text-[10px] font-semibold text-pink-600 dark:text-pink-400">
                                                    Chat Agent
                                                </span>
                                                <span className="inline-flex items-center rounded-full border border-zinc-200 dark:border-zinc-800 bg-background/80 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                                                    Gemini
                                                </span>
                                            </div>
                                        </div>

                                        <div className="px-4 sm:px-5 py-4">
                                            {msg.isLoading ? (
                                                <div className="flex items-center gap-2.5 text-xs sm:text-sm text-muted-foreground">
                                                    <span className="flex gap-1" aria-hidden>
                                                        <span className="size-1.5 rounded-full bg-pink-500 animate-bounce [animation-delay:-0.3s]" />
                                                        <span className="size-1.5 rounded-full bg-pink-500 animate-bounce [animation-delay:-0.15s]" />
                                                        <span className="size-1.5 rounded-full bg-pink-500 animate-bounce" />
                                                    </span>
                                                    <span>{t('typing')}</span>
                                                </div>
                                            ) : msg.isError ? (
                                                <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs sm:text-sm text-destructive">
                                                    {msg.content}
                                                </div>
                                            ) : (
                                                <div className="space-y-3">
                                                    <div className="text-xs sm:text-sm leading-relaxed text-foreground space-y-2">
                                                        <ReactMarkdown
                                                            remarkPlugins={[remarkGfm]}
                                                            components={{
                                                                p: ({ children }) => <p className="mb-2 last:mb-0 leading-relaxed">{children}</p>,
                                                                strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
                                                                ul: ({ children }) => <ul className="list-disc pl-5 my-1.5 space-y-1">{children}</ul>,
                                                                ol: ({ children }) => <ol className="list-decimal pl-5 my-1.5 space-y-1">{children}</ol>,
                                                                li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                                                                h1: ({ children }) => <h1 className="text-base font-bold mt-2 mb-1 text-foreground">{children}</h1>,
                                                                h2: ({ children }) => <h2 className="text-sm font-bold mt-2 mb-1 text-foreground">{children}</h2>,
                                                                h3: ({ children }) => <h3 className="text-xs sm:text-sm font-semibold mt-1.5 mb-1 text-foreground">{children}</h3>,
                                                                a: ({ href, children }) => (
                                                                    <a
                                                                        href={href}
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        className="text-pink-500 underline underline-offset-2 hover:text-pink-400"
                                                                    >
                                                                        {children}
                                                                    </a>
                                                                ),
                                                                code: ({ children }) => (
                                                                    <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] border border-border/60">
                                                                        {children}
                                                                    </code>
                                                                ),
                                                                table: ({ children }) => (
                                                                    <div className="overflow-x-auto my-2">
                                                                        <table className="w-full border-collapse text-xs border border-border">{children}</table>
                                                                    </div>
                                                                ),
                                                                th: ({ children }) => <th className="border border-border bg-muted/60 px-2 py-1 text-left font-semibold">{children}</th>,
                                                                td: ({ children }) => <td className="border border-border px-2 py-1">{children}</td>,
                                                            }}
                                                        >
                                                            {msg.content}
                                                        </ReactMarkdown>
                                                    </div>
                                                    <div className="flex items-center justify-between pt-1 text-[11px] text-muted-foreground">
                                                        <span>
                                                            {new Date(msg.createdAt).toLocaleTimeString([], {
                                                                hour: '2-digit',
                                                                minute: '2-digit',
                                                            })}
                                                        </span>
                                                        <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                                                            <button
                                                                type="button"
                                                                onClick={() => handleCopy(msg.id, msg.content)}
                                                                title="Copy"
                                                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-muted hover:text-foreground transition cursor-pointer"
                                                            >
                                                                {copiedId === msg.id ? (
                                                                    <>
                                                                        <Check className="size-3.5 text-emerald-500" />
                                                                        <span>{t('copied')}</span>
                                                                    </>
                                                                ) : (
                                                                    <Copy className="size-3.5" />
                                                                )}
                                                            </button>
                                                            {msgIndex > 0 && messages[msgIndex - 1]?.role === 'user' && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleRegenerate(msgIndex)}
                                                                    disabled={isAnyLoading}
                                                                    title="Regenerate"
                                                                    className="inline-flex items-center rounded-lg p-1.5 hover:bg-muted hover:text-foreground transition cursor-pointer disabled:opacity-50"
                                                                >
                                                                    <RotateCcw className="size-3.5" />
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() => handleToggleLike(msg.id)}
                                                                title="Like"
                                                                className={`inline-flex items-center rounded-lg p-1.5 transition cursor-pointer ${
                                                                    msg.liked
                                                                        ? 'text-pink-500 bg-pink-500/15'
                                                                        : 'hover:bg-muted hover:text-foreground'
                                                                }`}
                                                            >
                                                                <ThumbsUp className="size-3.5" />
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </article>
                                )
                            )}
                            <div ref={bottomRef} />
                        </div>

                        {/* ── Sticky Bottom Input Bar ── */}
                        <div className="sticky bottom-4 pb-4 z-20 space-y-2.5 pt-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                                {filters.map((f) => {
                                    const Icon = f.icon;
                                    const isActive = activeFilter === f.id;
                                    return (
                                        <button
                                            key={f.id}
                                            type="button"
                                            onClick={() => setActiveFilter(f.id)}
                                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium border transition cursor-pointer backdrop-blur-sm ${
                                                isActive
                                                    ? 'bg-pink-600 text-white border-pink-500 shadow-sm'
                                                    : 'bg-card/90 text-muted-foreground border-border hover:text-foreground hover:bg-muted/80'
                                            }`}
                                        >
                                            <Icon className="size-3" />
                                            <span>{f.label}</span>
                                        </button>
                                    );
                                })}
                            </div>

                            <form
                                onSubmit={handleFormSubmit}
                                className="rounded-2xl border border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-zinc-950/80 shadow-lg backdrop-blur-md p-2.5 sm:p-3 focus-within:border-pink-500/70 focus-within:ring-2 focus-within:ring-pink-500/20 transition"
                            >
                                <div className="flex items-end gap-2 sm:gap-3">
                                    <textarea
                                        ref={textareaRef}
                                        value={promptInput}
                                        onChange={(e) => setPromptInput(e.target.value)}
                                        onKeyDown={handleKeyDown}
                                        placeholder={t('placeholder')}
                                        rows={1}
                                        className="flex-1 bg-transparent resize-none outline-none text-foreground placeholder:text-muted-foreground text-sm sm:text-base leading-relaxed py-2 px-2 min-h-[44px] max-h-[160px]"
                                    />
                                    <button
                                        type="submit"
                                        disabled={!promptInput.trim() || isAnyLoading}
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-pink-600 hover:bg-pink-500 px-4 sm:px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-pink-600/25 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
                                    >
                                        <span>{t('send')}</span>
                                        <Send className="size-4" />
                                    </button>
                                </div>
                            </form>
                        </div>
                        </>
                        )}
                    </div>

                    {/* Right 1/3 Column: TaskBoard */}
                    <div className="lg:col-span-1 min-w-0">
                        <TaskBoard refreshTrigger={taskRefreshTrigger} />
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function ChatPage() {
    return (
        <Suspense
            fallback={
                <div className="min-h-full bg-background p-8 flex items-center justify-center text-sm text-muted-foreground">
                    Loading...
                </div>
            }
        >
            <ChatWorkspaceInner />
        </Suspense>
    );
}
