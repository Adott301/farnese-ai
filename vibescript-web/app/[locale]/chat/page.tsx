'use client';

import React, { Suspense, useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams, useRouter, useParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { TaskBoard } from '@/components/chat/TaskBoard';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';
import {
    Sparkles,
    ArrowRight,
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
} from 'lucide-react';

interface ChatTurn {
    id: string;
    prompt: string;
    reply: string;
    createdAt: number;
    filterTag?: string;
    tasksUpdated?: boolean;
    isLoading?: boolean;
    isError?: boolean;
}

const STORAGE_KEY = 'farnese_chat_history_v1';

type FilterId = 'all' | 'script' | 'voice' | 'audio' | 'tips';

function ChatWorkspaceInner() {
    const t = useTranslations('ChatAgent');
    const tBoard = useTranslations('TaskBoard');
    const { data: session } = useSession();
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
    const [turns, setTurns] = useState<ChatTurn[]>([]);
    const [taskRefreshTrigger, setTaskRefreshTrigger] = useState(0);
    const [isHydrated, setIsHydrated] = useState(false);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const consumedUrlPromptRef = useRef<string | null>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    // Load history from localStorage on mount (deferred to avoid sync setState-in-effect)
    useEffect(() => {
        const timer = setTimeout(() => {
            try {
                const raw = localStorage.getItem(STORAGE_KEY);
                if (raw) {
                    const parsed = JSON.parse(raw) as ChatTurn[];
                    if (Array.isArray(parsed)) {
                        setTurns(parsed.filter((item) => item && typeof item.prompt === 'string'));
                    }
                }
            } catch {
                // ignore corrupted storage
            } finally {
                setIsHydrated(true);
            }
        }, 0);
        return () => clearTimeout(timer);
    }, []);

    // Persist completed turns to localStorage
    useEffect(() => {
        if (!isHydrated) return;
        try {
            const persistable = turns.filter((item) => !item.isLoading);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable.slice(0, 50)));
        } catch {
            // ignore quota errors
        }
    }, [turns, isHydrated]);

    // Auto-resize textarea
    useEffect(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${Math.min(Math.max(el.scrollHeight, 44), 180)}px`;
    }, [promptInput]);

    const sendPrompt = useCallback(
        async (rawText: string, filterTag: FilterId = 'all') => {
            const trimmed = rawText.trim();
            if (!trimmed) return;

            const turnId = `turn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
            const optimisticTurn: ChatTurn = {
                id: turnId,
                prompt: trimmed,
                reply: '',
                createdAt: Date.now(),
                filterTag,
                isLoading: true,
            };

            // Newest on top (Leonardo.AI style)
            setTurns((prev) => [optimisticTurn, ...prev]);

            try {
                const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
                const res = await fetch(`${apiBase}/api/chat/ask`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(token ? { Authorization: `Bearer ${token}` } : {}),
                    },
                    body: JSON.stringify({ message: trimmed }),
                });

                if (handleUnauthorized401(res.status)) return;
                const data = await res.json().catch(() => null);
                if (!res.ok || !data?.reply) {
                    const errMsg = data?.message || t('error');
                    setTurns((prev) =>
                        prev.map((item) =>
                            item.id === turnId
                                ? { ...item, reply: errMsg, isLoading: false, isError: true }
                                : item
                        )
                    );
                    return;
                }

                const tasksUpdated = Boolean(data.tasksUpdated);
                if (tasksUpdated) {
                    setTaskRefreshTrigger((n) => n + 1);
                }

                setTurns((prev) =>
                    prev.map((item) =>
                        item.id === turnId
                            ? { ...item, reply: data.reply, tasksUpdated, isLoading: false, isError: false }
                            : item
                    )
                );
            } catch {
                setTurns((prev) =>
                    prev.map((item) =>
                        item.id === turnId
                            ? { ...item, reply: t('error'), isLoading: false, isError: true }
                            : item
                    )
                );
            }
        },
        [t, token]
    );

    // Read ?prompt=... from URL on load and auto-trigger /api/chat/ask
    useEffect(() => {
        const urlPrompt = searchParams?.get('prompt')?.trim();
        if (!urlPrompt) return;
        if (consumedUrlPromptRef.current === urlPrompt) return;
        consumedUrlPromptRef.current = urlPrompt;

        setPromptInput(urlPrompt);
        void sendPrompt(urlPrompt, activeFilter);
        router.replace(`/${locale}/chat`, { scroll: false });
    }, [searchParams, sendPrompt, activeFilter, router, locale]);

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
        setTurns([]);
        try {
            localStorage.removeItem(STORAGE_KEY);
        } catch {
            // ignore
        }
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

    const isAnyLoading = turns.some((item) => item.isLoading);

    return (
        <div className="min-h-full bg-background text-foreground">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
                {/* ── Top Header + Clear History ── */}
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

                    {turns.length > 0 && (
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

                {/* ── 2-Column Workspace: Left 2/3 Chat | Right 1/3 TaskBoard ── */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                    <div className="lg:col-span-2 space-y-6 min-w-0">
                        {/* ── Top Prompt Bar (Leonardo.AI style) ── */}
                <div className="space-y-3">
                    <form
                        onSubmit={handleFormSubmit}
                        className="rounded-2xl border border-border bg-card/90 shadow-lg backdrop-blur-md p-2.5 sm:p-3 focus-within:border-pink-500/70 focus-within:ring-2 focus-within:ring-pink-500/20 transition"
                    >
                        <div className="flex items-end gap-2 sm:gap-3">
                            <textarea
                                ref={textareaRef}
                                value={promptInput}
                                onChange={(e) => setPromptInput(e.target.value)}
                                onKeyDown={handleKeyDown}
                                placeholder={t('placeholder')}
                                rows={1}
                                className="flex-1 bg-transparent resize-none outline-none text-foreground placeholder:text-muted-foreground text-sm sm:text-base leading-relaxed py-2 px-2 min-h-[44px] max-h-[180px]"
                            />
                            <button
                                type="submit"
                                disabled={!promptInput.trim() || isAnyLoading}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-pink-600 hover:bg-pink-500 px-4 sm:px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-pink-600/25 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
                            >
                                <span>{t('generate')}</span>
                                <ArrowRight className="size-4" />
                            </button>
                        </div>
                    </form>

                    {/* Filter Pills */}
                    <div className="flex flex-wrap items-center gap-2">
                        {filters.map((f) => {
                            const Icon = f.icon;
                            const isActive = activeFilter === f.id;
                            return (
                                <button
                                    key={f.id}
                                    type="button"
                                    onClick={() => setActiveFilter(f.id)}
                                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium border transition cursor-pointer ${
                                        isActive
                                            ? 'bg-pink-600 text-white border-pink-500 shadow-sm'
                                            : 'bg-card text-muted-foreground border-border hover:text-foreground hover:bg-muted/60'
                                    }`}
                                >
                                    <Icon className="size-3.5" />
                                    <span>{f.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* ── Timeline History (Newest First) ── */}
                {turns.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-border bg-card/40 p-10 text-center space-y-3">
                        <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-pink-600/10 text-pink-500 border border-pink-500/20">
                            <Bot className="size-6" />
                        </div>
                        <h2 className="text-base font-semibold">{t('emptyTitle')}</h2>
                        <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
                            {t('emptyDesc')}
                        </p>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {turns.map((turn) => (
                            <article
                                key={turn.id}
                                className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden transition hover:border-border/80"
                            >
                                {/* User Prompt Header */}
                                <div className="flex items-start justify-between gap-3 border-b border-border/60 bg-muted/30 px-4 sm:px-5 py-3.5">
                                    <div className="flex items-start gap-2.5 min-w-0">
                                        <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary border border-primary/25 mt-0.5">
                                            <User className="size-3.5" />
                                        </div>
                                        <p className="text-sm font-medium text-foreground whitespace-pre-wrap break-words">
                                            {turn.prompt}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        {turn.tasksUpdated && (
                                            <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                                                {tBoard('tasksUpdatedBadge')}
                                            </span>
                                        )}
                                        <span className="inline-flex items-center rounded-full border border-pink-500/30 bg-pink-500/10 px-2 py-0.5 text-[10px] font-semibold text-pink-500">
                                            Chat Agent
                                        </span>
                                        <span className="inline-flex items-center rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                                            Gemini
                                        </span>
                                    </div>
                                </div>

                                {/* AI Response Body */}
                                <div className="px-4 sm:px-5 py-4">
                                    {turn.isLoading ? (
                                        <div className="flex items-center gap-2.5 text-xs sm:text-sm text-muted-foreground">
                                            <Bot className="size-4 text-pink-500 shrink-0" />
                                            <span className="flex gap-1" aria-hidden>
                                                <span className="size-1.5 rounded-full bg-pink-500 animate-bounce [animation-delay:-0.3s]" />
                                                <span className="size-1.5 rounded-full bg-pink-500 animate-bounce [animation-delay:-0.15s]" />
                                                <span className="size-1.5 rounded-full bg-pink-500 animate-bounce" />
                                            </span>
                                            <span>{t('typing')}</span>
                                        </div>
                                    ) : turn.isError ? (
                                        <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs sm:text-sm text-destructive">
                                            {turn.reply}
                                        </div>
                                    ) : (
                                        <div className="space-y-3">
                                            <div className="flex items-start gap-2.5">
                                                <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-pink-600/15 text-pink-500 border border-pink-500/30 mt-0.5">
                                                    <Bot className="size-3.5" />
                                                </div>
                                                <div className="flex-1 min-w-0 text-xs sm:text-sm leading-relaxed text-foreground space-y-2">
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
                                                        {turn.reply}
                                                    </ReactMarkdown>
                                                </div>
                                            </div>
                                            <div className="flex items-center justify-between pt-1 pl-9 text-[11px] text-muted-foreground">
                                                <span>
                                                    {new Date(turn.createdAt).toLocaleTimeString([], {
                                                        hour: '2-digit',
                                                        minute: '2-digit',
                                                    })}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => handleCopy(turn.id, turn.reply)}
                                                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-muted hover:text-foreground transition cursor-pointer"
                                                >
                                                    {copiedId === turn.id ? (
                                                        <>
                                                            <Check className="size-3 text-emerald-500" />
                                                            <span>{t('copied')}</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Copy className="size-3" />
                                                            <span>Copy</span>
                                                        </>
                                                    )}
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </article>
                        ))}
                    </div>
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
