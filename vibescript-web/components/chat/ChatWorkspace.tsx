'use client';

import React, { Suspense, useState, useEffect, useRef, useCallback } from 'react';
import { AppLogo } from '@/components/ui/app-logo';
import Link from 'next/link';
import { useSearchParams, useRouter, useParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
    ArrowUp,
    User,
    Trash2,
    Copy,
    Check,
    Pencil,
    Undo2,
    FileText,
    FilePenLine,
    Mic,
    Music,
    Lightbulb,
    Layers,
    Settings,
    RotateCcw,
    ThumbsUp,
    ThumbsDown,
    ChevronRight,
    Sparkles,
    Crown,
    AlertTriangle,
    Paperclip,
    X,
    Plus,
    MoreVertical,
    PanelRightOpen,
    PanelRightClose,
    PanelLeftOpen,
    PanelLeftClose,
    Search,
    Folder,
    Library,
    ListFilter,
    MoreHorizontal,
    ChevronsUpDown,
    Loader2,
} from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { TaskBoard } from '@/components/chat/TaskBoard';
import { useCredits } from '@/ui/CreditContext';
import { readApiErrorWithCreditCheck } from '@/lib/creditErrors';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';
import {
    type ChatAttachment,
    type ChatMessage,
    type ChatSession,
    type DateBucket,
    CHAT_PREFS_STORAGE_KEY,
    CHAT_SESSIONS_EVENT,
    CHAT_SESSIONS_STORAGE_KEY,
    CURRENT_SESSION_ID_KEY,
    DEFAULT_SESSION_TITLE,
    createNewChatSession,
    deduplicateChatSessions,
    formatMessageDateLabel,
    formatMessageTimestamp,
    generateCleanChatTitle,
    getMessageDateKey,
    groupChatSessionsByDate,
    isServerSessionId,
    loadChatState,
    sanitizeScriptPrefill,
    saveChatState,
    sortSessionsByUpdated,
} from '@/lib/chatSessions';

function ThinkingIndicator({
    isLoading,
    thinkingTime,
    thinkingLabel,
    formatThoughtFor,
    showLabel,
    hideLabel,
}: {
    isLoading?: boolean;
    thinkingTime?: number;
    thinkingLabel: string;
    formatThoughtFor: (seconds: number) => string;
    showLabel: string;
    hideLabel: string;
}) {
    const [elapsed, setElapsed] = useState(0);
    const [expanded, setExpanded] = useState(false);

    useEffect(() => {
        if (!isLoading) return;
        const startedAt = Date.now();
        const resetTimer = setTimeout(() => setElapsed(0), 0);
        const timer = setInterval(() => {
            setElapsed(Math.floor((Date.now() - startedAt) / 1000));
        }, 1000);
        return () => {
            clearTimeout(resetTimer);
            clearInterval(timer);
        };
    }, [isLoading]);

    if (isLoading) {
        return (
            <span className="text-xs text-zinc-600 dark:text-zinc-400">
                {thinkingLabel} {elapsed > 0 ? `(${elapsed}s)` : ''}
            </span>
        );
    }

    if (typeof thinkingTime === 'number') {
        return (
            <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-zinc-600 dark:text-zinc-400 hover:bg-muted hover:text-foreground transition cursor-pointer"
                aria-expanded={expanded}
            >
                <ChevronRight className={`size-3 transition-transform ${expanded ? 'rotate-90' : ''}`} />
                <span>{expanded ? `${formatThoughtFor(thinkingTime)} · ${hideLabel}` : showLabel}</span>
            </button>
        );
    }

    return null;
}

type FilterId = 'all' | 'script' | 'voice' | 'audio' | 'tips';

function ChatWorkspaceInner({ embedded = false }: { embedded?: boolean }) {
    const t = useTranslations('ChatAgent');
    const tBoard = useTranslations('TaskBoard');
    const tSidebar = useTranslations('Sidebar');
    const { data: session, status: authStatus } = useSession();
    const { credits, refreshCredits, notifyInsufficientCredits } = useCredits();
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
    const [hasSyncedSessions, setHasSyncedSessions] = useState(false);
    const [taskRefreshTrigger, setTaskRefreshTrigger] = useState(0);
    const [isTaskBoardOpen, setIsTaskBoardOpen] = useState(embedded);
    const [isChatSidebarOpen, setIsChatSidebarOpen] = useState(true);
    const [isMobileHistoryOpen, setIsMobileHistoryOpen] = useState(false);
    const [sidebarSearchOpen, setSidebarSearchOpen] = useState(false);
    const [sidebarSearch, setSidebarSearch] = useState('');
    const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
    const [renameValue, setRenameValue] = useState('');
    const [pendingAttachments, setPendingAttachments] = useState<Array<{
        id: string;
        fileName: string;
        mimeType: string;
        size: number;
        previewUrl?: string;
        isImage: boolean;
        status: 'uploading' | 'ready';
        uploaded?: ChatAttachment;
    }>>([]);
    const [isUploadingFile, setIsUploadingFile] = useState(false);
    const [isSending, setIsSending] = useState(false);
    const [insufficientCreditsError, setInsufficientCreditsError] = useState<string | null>(null);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [creatingScriptMsgId, setCreatingScriptMsgId] = useState<string | null>(null);
    const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
    const [editDraft, setEditDraft] = useState('');
    const [editError, setEditError] = useState<string | null>(null);
    const [actionError, setActionError] = useState<{ msgId: string; text: string } | null>(null);
    const hasProcessedInitialPrompt = useRef(false);
    const sendingLockRef = useRef(false);
    const isSendingRef = useRef(false);
    const sessionsRef = useRef<ChatSession[]>([]);
    const currentSessionIdRef = useRef('');
    const isAnyLoadingRef = useRef(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const bottomRef = useRef<HTMLDivElement>(null);
    const sidebarSearchRef = useRef<HTMLInputElement>(null);
    const recentListRef = useRef<HTMLDivElement>(null);

    const currentSession =
        sessions.find((s) => s.id === currentSessionId) || sessions[0] || null;
    const resolvedSessionId = currentSession?.id || '';
    const messages = currentSession?.messages ?? [];
    const activeSessionMessageCount = currentSession?.messages.length ?? 0;
    const isAnyLoading = messages.some((item) => item.isLoading);
    const uniqueSessions = deduplicateChatSessions(sessions, resolvedSessionId);
    const filteredSessions = uniqueSessions.filter((item) => {
        const matchesSearch = (item.title || '').toLowerCase().includes(sidebarSearch.trim().toLowerCase());
        const matchesFilter =
            activeFilter === 'all' ||
            item.messages.some((m) => m.filterTag === activeFilter);
        return matchesSearch && matchesFilter;
    });
    const groupedSessions = groupChatSessionsByDate(filteredSessions);
    const dateBucketOrder: { key: DateBucket; label: string }[] = [
        { key: 'today', label: t('today') },
        { key: 'yesterday', label: t('yesterday') },
        { key: 'previous7Days', label: t('previous7Days') },
        { key: 'older', label: t('older') },
    ];
    const dateLabels = { today: t('today'), yesterday: t('yesterday') };

    useEffect(() => {
        sessionsRef.current = sessions;
        currentSessionIdRef.current = resolvedSessionId;
        isAnyLoadingRef.current = isAnyLoading;
    }, [sessions, resolvedSessionId, isAnyLoading]);

    useEffect(() => {
        if (!isHydrated) return;
        saveChatState(sessions, resolvedSessionId, true, 'chat-page');
    }, [sessions, resolvedSessionId, isHydrated]);

    useEffect(() => {
        const media = window.matchMedia('(max-width: 1279px)');
        const apply = () => {
            if (media.matches) {
                setIsChatSidebarOpen(false);
            }
        };
        apply();
        media.addEventListener('change', apply);
        return () => media.removeEventListener('change', apply);
    }, []);

    useEffect(() => {
        const handleShortcut = (event: KeyboardEvent) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
                event.preventDefault();
                setIsChatSidebarOpen((open) => !open);
            }
        };
        window.addEventListener('keydown', handleShortcut);
        return () => window.removeEventListener('keydown', handleShortcut);
    }, []);

    // Load sessions, currentSessionId & onboarding preferences from localStorage on mount
    useEffect(() => {
        const timer = setTimeout(() => {
            try {
                const urlParams = new URLSearchParams(window.location.search);
                const hasIncomingPrompt = Boolean(
                    urlParams.get('prompt')?.trim() || urlParams.get('chatPrompt')?.trim()
                );
                const savedPrefs = localStorage.getItem(CHAT_PREFS_STORAGE_KEY)?.trim() || '';
                if (savedPrefs) {
                    setUserPrefs(savedPrefs);
                    setShowOnboarding(false);
                } else if (hasIncomingPrompt) {
                    // Do not hide incoming HeroSearch auto-send behind onboarding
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

    // Sync saved ChatSessions from Database when authenticated
    useEffect(() => {
        if (!isHydrated || !token) return;
        let cancelled = false;
        const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';

        (async () => {
            try {
                const res = await fetch(`${apiBase}/api/chat/sessions`, {
                    headers: { Authorization: `Bearer ${token}` },
                });
                if (!res.ok || cancelled || isSendingRef.current) return;
                const serverRows = (await res.json()) as Array<{
                    id: string;
                    title: string;
                    isPinned?: boolean;
                    createdAt: number;
                    updatedAt: number;
                }>;
                if (cancelled || isSendingRef.current || !Array.isArray(serverRows) || serverRows.length === 0) return;

                setSessions((prev) => {
                    if (isSendingRef.current) return prev;
                    const localById = new Map(prev.map((s) => [s.id, s]));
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

                    // Preserve unsaved local sessions and any active/non-empty session
                    // so a stale GET /api/chat/sessions response never wipes a live auto-sent chat.
                    const unsavedLocal = prev.filter(
                        (s) =>
                            !serverIds.has(s.id) &&
                            (!isServerSessionId(s.id) ||
                                s.id === currentSessionIdRef.current ||
                                s.messages.length > 0)
                    );

                    const merged = sortSessionsByUpdated([...unsavedLocal, ...mergedServer]);
                    return merged;
                });
            } catch {
                // fallback to localStorage silently
            } finally {
                if (!cancelled) {
                    setHasSyncedSessions(true);
                }
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [isHydrated, token]);

    // Load messages from Database when selecting a server session with empty local messages
    useEffect(() => {
        if (!isHydrated || !token || !isServerSessionId(resolvedSessionId)) return;
        if (isSendingRef.current) return;
        if (activeSessionMessageCount > 0) return;

        let cancelled = false;
        const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
        const targetId = resolvedSessionId;

        (async () => {
            try {
                const res = await fetch(`${apiBase}/api/chat/sessions/${targetId}/messages`, {
                    headers: { Authorization: `Bearer ${token}` },
                });
                if (!res.ok || cancelled) return;
                const rows = (await res.json()) as Array<{
                    id: string;
                    role: 'user' | 'assistant';
                    content: string;
                    thinkingTime?: number | null;
                    tasksUpdated?: boolean;
                    createdAt: number;
                }>;
                if (cancelled || !Array.isArray(rows) || isSendingRef.current) return;

                const mapped: ChatMessage[] = rows.map((m) => {
                    const row = m as {
                        attachmentUrl?: string | null;
                        attachments?: ChatAttachment[];
                    };
                    return {
                        id: m.id,
                        role: m.role === 'user' ? 'user' : 'assistant',
                        content: m.content,
                        attachmentUrl: row.attachmentUrl ?? undefined,
                        attachments: Array.isArray(row.attachments) ? row.attachments : undefined,
                        createdAt: m.createdAt,
                    thinkingTime: typeof m.thinkingTime === 'number' ? m.thinkingTime : undefined,
                    tasksUpdated: Boolean(m.tasksUpdated),
                    };
                });

                setSessions((prev) => {
                    if (isSendingRef.current) return prev;
                    const updated = prev.map((s) =>
                        s.id === targetId && s.messages.length === 0 ? { ...s, messages: mapped } : s
                    );
                    return updated;
                });
            } catch {
                // ignore fetch error
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [isHydrated, token, resolvedSessionId, activeSessionMessageCount]);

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

    const MAX_CHAT_ATTACHMENTS = 3;
    const MAX_CHAT_UPLOAD_BYTES = 10 * 1024 * 1024;

    const clearPendingAttachments = useCallback(() => {
        setPendingAttachments((prev) => {
            for (const item of prev) {
                if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
            }
            return [];
        });
        setUploadError(null);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    }, []);

    const removePendingAttachment = useCallback((id: string) => {
        setPendingAttachments((prev) => {
            const target = prev.find((item) => item.id === id);
            if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
            return prev.filter((item) => item.id !== id);
        });
        setUploadError(null);
    }, []);

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files ?? []);
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (files.length === 0) return;

        const remainingSlots = MAX_CHAT_ATTACHMENTS - pendingAttachments.length;
        if (remainingSlots <= 0 || files.length > remainingSlots) {
            setUploadError(t('uploadMaxCountError', { max: MAX_CHAT_ATTACHMENTS }));
            return;
        }

        const allowedExts = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.txt'];
        const allowedMimes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain'];
        const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';

        setUploadError(null);
        setIsUploadingFile(true);
        try {
            for (const file of files) {
                const ext = file.name.includes('.') ? `.${file.name.split('.').pop()?.toLowerCase()}` : '';
                if (!allowedExts.includes(ext) || (file.type && file.type !== 'application/octet-stream' && !allowedMimes.includes(file.type.toLowerCase()))) {
                    setUploadError(t('uploadTypeError'));
                    continue;
                }
                if (file.size > MAX_CHAT_UPLOAD_BYTES) {
                    setUploadError(t('uploadSizeError'));
                    continue;
                }

                const isImage = file.type.startsWith('image/') || ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext);
                const previewUrl = isImage ? URL.createObjectURL(file) : undefined;
                const tempId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

                setPendingAttachments((prev) => [
                    ...prev,
                    {
                        id: tempId,
                        fileName: file.name,
                        mimeType: file.type || (isImage ? 'image/jpeg' : ext === '.pdf' ? 'application/pdf' : 'text/plain'),
                        size: file.size,
                        previewUrl,
                        isImage,
                        status: 'uploading',
                    },
                ]);

                try {
                    const formData = new FormData();
                    formData.append('file', file);
                    const uploadRes = await fetch(`${apiBase}/api/chat/upload`, {
                        method: 'POST',
                        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
                        body: formData,
                    });
                    if (handleUnauthorized401(uploadRes.status)) {
                        if (previewUrl) URL.revokeObjectURL(previewUrl);
                        setPendingAttachments((prev) => prev.filter((item) => item.id !== tempId));
                        return;
                    }
                    if (uploadRes.status === 402) {
                        const errMsg = await readApiErrorWithCreditCheck(uploadRes, t('uploadFailedError'), notifyInsufficientCredits);
                        setInsufficientCreditsError(errMsg);
                        if (previewUrl) URL.revokeObjectURL(previewUrl);
                        setPendingAttachments((prev) => prev.filter((item) => item.id !== tempId));
                        return;
                    }
                    const uploadData = await uploadRes.json().catch(() => null);
                    if (!uploadRes.ok || !uploadData?.url) {
                        setUploadError(uploadData?.message || t('uploadFailedError'));
                        if (previewUrl) URL.revokeObjectURL(previewUrl);
                        setPendingAttachments((prev) => prev.filter((item) => item.id !== tempId));
                        continue;
                    }

                    const uploaded: ChatAttachment = {
                        fileId: uploadData.fileId,
                        url: uploadData.url,
                        mimeType: uploadData.mimeType || file.type,
                        fileName: uploadData.fileName || file.name,
                        size: uploadData.size ?? file.size,
                    };

                    setPendingAttachments((prev) =>
                        prev.map((item) =>
                            item.id === tempId
                                ? { ...item, fileName: uploaded.fileName || item.fileName, status: 'ready', uploaded }
                                : item
                        )
                    );
                } catch {
                    setUploadError(t('uploadConnectionError'));
                    if (previewUrl) URL.revokeObjectURL(previewUrl);
                    setPendingAttachments((prev) => prev.filter((item) => item.id !== tempId));
                }
            }
        } finally {
            setIsUploadingFile(false);
        }
    };

    const handleCreateNewSession = () => {
        const fresh = createNewChatSession(false);
        setSessions((prev) => {
            return sortSessionsByUpdated([fresh, ...prev]);
        });
        setCurrentSessionId(fresh.id);
        setShowOnboarding(false);
        setIsMobileHistoryOpen(false);
        setTimeout(() => textareaRef.current?.focus(), 40);
    };

    const handleSelectSession = (sessionId: string) => {
        setCurrentSessionId(sessionId);
        setShowOnboarding(false);
        setIsMobileHistoryOpen(false);
        saveChatState(sessions, sessionId, true, 'chat-page');
    };

    const handleDeleteSession = (e: React.MouseEvent | undefined, sessionId: string) => {
        e?.stopPropagation();
        if (token && isServerSessionId(sessionId)) {
            const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
            void fetch(`${apiBase}/api/chat/sessions/${sessionId}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` },
            }).catch(() => {});
        }
        const remaining = sessions.filter((item) => item.id !== sessionId);
        if (!remaining.length) {
            const fresh = createNewChatSession(false);
            setSessions([fresh]);
            setCurrentSessionId(fresh.id);
            return;
        }
        setSessions(remaining);
        if (currentSessionId === sessionId) setCurrentSessionId(remaining[0].id);
    };

    const saveSessionRename = (sessionId: string) => {
        const title = renameValue.trim();
        if (title) {
            setSessions((prev) => prev.map((item) => item.id === sessionId ? { ...item, title, updatedAt: Date.now() } : item));
            if (token && isServerSessionId(sessionId)) {
                const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
                void fetch(`${apiBase}/api/chat/sessions/${sessionId}`, {
                    method: 'PATCH',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({ title }),
                }).catch(() => {});
            }
        }
        setRenamingSessionId(null);
    };

    const sendPrompt = useCallback(
        async (
            rawText: string,
            filterTag: FilterId = 'all',
            forceNewSession = false,
            attachmentsToSend?: ChatAttachment[] | null,
            skipPreferencesBootstrap = false
        ) => {
            const trimmed = rawText.trim();
            const safeAttachments = Array.isArray(attachmentsToSend) ? attachmentsToSend.slice(0, 3) : [];
            const activeSessionId = currentSessionIdRef.current;
            const loadingNow = isAnyLoadingRef.current;
            const hasAccessToken = Boolean(token);
            console.log('[ChatWorkspace] sendPrompt start:', {
                message: trimmed,
                isLoading: loadingNow,
                isSending: isSendingRef.current,
                hasAccessToken,
                sessionId: activeSessionId,
                attachmentsCount: safeAttachments.length,
            });
            if (!trimmed && safeAttachments.length === 0) return;
            if (isSendingRef.current || loadingNow) {
                console.warn('[ChatWorkspace] sendPrompt skipped: request already in progress');
                return;
            }
            if (credits === 0) {
                const msg =
                    locale === 'vi'
                        ? 'Bạn đã hết credit. Vui lòng nâng cấp để tiếp tục trò chuyện.'
                        : 'You are out of credits. Please upgrade to continue chatting.';
                setInsufficientCreditsError(msg);
                notifyInsufficientCredits(msg);
                return;
            }
            isSendingRef.current = true;
            setIsSending(true);
            setInsufficientCreditsError(null);

            let effectivePrefs = userPrefs;
            if (!effectivePrefs && trimmed && !skipPreferencesBootstrap) {
                effectivePrefs = trimmed.slice(0, 500);
                setUserPrefs(effectivePrefs);
                try {
                    localStorage.setItem(CHAT_PREFS_STORAGE_KEY, effectivePrefs);
                } catch {
                    // ignore
                }
            }

            const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
            const now = Date.now();
            const userMsgId = `temp-${now}-${Math.random().toString(36).slice(2, 7)}`;
            const assistantMsgId = `msg_${now}_${Math.random().toString(36).slice(2, 7)}_a`;

            const userMessage: ChatMessage = {
                id: userMsgId,
                role: 'user',
                content: trimmed,
                attachmentUrl: safeAttachments[0]?.url,
                attachmentName: safeAttachments[0]?.fileName,
                attachments: safeAttachments.length > 0 ? safeAttachments : undefined,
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

            let targetSessionId = activeSessionId;
            let baseList = sessionsRef.current;
            let target = baseList.find((item) => item.id === targetSessionId) || baseList[0];

            if (forceNewSession && target && target.messages.some((message) => message.role === 'user')) {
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

            const autoLabel = trimmed || safeAttachments[0]?.fileName || t('untitledChat');
            const isDefaultTitle =
                !target.title ||
                target.title === DEFAULT_SESSION_TITLE ||
                target.title === t('untitledChat');
            const nextTitle = isDefaultTitle
                ? generateCleanChatTitle(autoLabel, t('untitledChat'), 6)
                : target.title;
            setSessions((prev) => {
                const latest = prev.some((item) => item.id === targetSessionId) ? prev : [target!, ...prev];
                return sortSessionsByUpdated(latest.map((item) => item.id === targetSessionId
                    ? { ...item, title: nextTitle, messages: [...item.messages, userMessage, loadingAssistantMessage], updatedAt: now }
                    : item));
            });
            setCurrentSessionId(targetSessionId);

            const applyAssistantReply = (
                replyText: string,
                options: {
                    tasksUpdated?: boolean;
                    thinkingTime?: number;
                    serverSessionId?: string;
                    serverSessionTitle?: string;
                    serverUserMessageId?: string;
                    serverAssistantMessageId?: string;
                    isError?: boolean;
                }
            ) => {
                const replyTs = Date.now();
                const finalSessionId = options.serverSessionId || targetSessionId;
                setSessions((prev) => {
                    const updated = sortSessionsByUpdated(
                        prev.map((s) =>
                            s.id === targetSessionId
                                ? {
                                      ...s,
                                      id: finalSessionId,
                                      title: options.serverSessionTitle || s.title,
                                      updatedAt: replyTs,
                                      messages: s.messages.map((m) => {
                                          if (m.id === userMsgId && options.serverUserMessageId) {
                                              return { ...m, id: options.serverUserMessageId };
                                          }
                                          if (m.id === assistantMsgId) {
                                              return {
                                                  ...m,
                                                  id: options.serverAssistantMessageId || m.id,
                                                  content: replyText,
                                                  createdAt: replyTs,
                                                  tasksUpdated: options.tasksUpdated,
                                                  thinkingTime: options.thinkingTime,
                                                  isLoading: false,
                                                  isError: options.isError,
                                              };
                                          }
                                          return m;
                                      }),
                                  }
                                : s
                        )
                    );
                    return updated;
                });
                if (finalSessionId !== targetSessionId) {
                    setCurrentSessionId(finalSessionId);
                }
            };

            try {
                const requestPayload = JSON.stringify({
                    message: trimmed,
                    preferences: effectivePrefs || undefined,
                    sessionId: isServerSessionId(targetSessionId) ? targetSessionId : undefined,
                    attachments:
                        safeAttachments.length > 0
                            ? safeAttachments.map((a) => ({
                                  fileId: a.fileId,
                                  url: a.url,
                                  mimeType: a.mimeType,
                                  fileName: a.fileName,
                              }))
                            : undefined,
                });
                const requestHeaders = {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                };

                let streamedAny = false;
                let streamDone = false;
                let streamedAccum = '';

                try {
                    const streamRes = await fetch(`${apiBase}/api/chat/stream`, {
                        method: 'POST',
                        headers: requestHeaders,
                        body: requestPayload,
                    });

                    if (handleUnauthorized401(streamRes.status)) {
                        applyAssistantReply(t('error'), { isError: true });
                        return;
                    }

                    if (streamRes.status === 402) {
                        const errMsg = await readApiErrorWithCreditCheck(
                            streamRes,
                            locale === 'vi'
                                ? 'Bạn đã hết credit. Vui lòng nâng cấp để tiếp tục trò chuyện.'
                                : 'You are out of credits. Please upgrade to continue chatting.',
                            notifyInsufficientCredits
                        );
                        setInsufficientCreditsError(errMsg);
                        applyAssistantReply(errMsg, { isError: true });
                        return;
                    }

                    if (streamRes.ok && streamRes.body) {
                        const reader = streamRes.body.getReader();
                        const decoder = new TextDecoder();
                        let buffer = '';

                        while (true) {
                            const { value, done } = await reader.read();
                            if (done) break;
                            buffer += decoder.decode(value, { stream: true });

                            const events = buffer.split('\n\n');
                            buffer = events.pop() ?? '';

                            for (const evt of events) {
                                const line = evt
                                    .split('\n')
                                    .find((l) => l.startsWith('data:'));
                                if (!line) continue;
                                const jsonText = line.slice(5).trim();
                                if (!jsonText) continue;

                                let payload: Record<string, unknown>;
                                try {
                                    payload = JSON.parse(jsonText) as Record<string, unknown>;
                                } catch {
                                    continue;
                                }

                                const type = typeof payload.type === 'string' ? payload.type : '';
                                if (type === 'delta' && typeof payload.text === 'string' && payload.text) {
                                    streamedAny = true;
                                    streamedAccum += payload.text;
                                    const currentText = streamedAccum;
                                    setSessions((prev) =>
                                        prev.map((s) =>
                                            s.id === targetSessionId
                                                ? {
                                                      ...s,
                                                      messages: s.messages.map((m) =>
                                                          m.id === assistantMsgId
                                                              ? { ...m, content: currentText, isLoading: false }
                                                              : m
                                                      ),
                                                  }
                                                : s
                                        )
                                    );
                                } else if (type === 'done') {
                                    streamDone = true;
                                    const finalReply =
                                        (typeof payload.reply === 'string' && payload.reply.trim()) ||
                                        streamedAccum.trim();
                                    const tasksUpdated = Boolean(payload.tasksUpdated);
                                    const thinkingTime =
                                        typeof payload.thinkingTime === 'number' ? payload.thinkingTime : undefined;
                                    if (tasksUpdated) {
                                        setTaskRefreshTrigger((n) => n + 1);
                                    }
                                    applyAssistantReply(finalReply || t('emptyReplyError'), {
                                        tasksUpdated,
                                        thinkingTime,
                                        serverSessionId:
                                            typeof payload.sessionId === 'string' ? payload.sessionId : undefined,
                                        serverSessionTitle:
                                            typeof payload.sessionTitle === 'string' ? payload.sessionTitle : undefined,
                                        serverUserMessageId:
                                            typeof payload.userMessageId === 'string' ? payload.userMessageId : undefined,
                                        serverAssistantMessageId:
                                            typeof payload.assistantMessageId === 'string'
                                                ? payload.assistantMessageId
                                                : undefined,
                                        isError: !finalReply,
                                    });
                                    void refreshCredits();
                                } else if (type === 'error') {
                                    streamDone = true;
                                    const errMsg =
                                        typeof payload.message === 'string' ? payload.message : t('error');
                                    if (payload.code === 'INSUFFICIENT_CREDITS') {
                                        setInsufficientCreditsError(errMsg);
                                        notifyInsufficientCredits(errMsg);
                                    }
                                    applyAssistantReply(errMsg, { isError: true });
                                }
                            }
                        }

                        if (streamDone) return;
                        if (streamedAny) {
                            applyAssistantReply(streamedAccum.trim(), { isError: false });
                            return;
                        }
                    }
                } catch (streamErr) {
                    if (streamedAny) {
                        console.warn('[ChatWorkspace] Stream interrupted:', streamErr);
                        applyAssistantReply(streamedAccum.trim(), { isError: false });
                        return;
                    }
                    console.warn('[ChatWorkspace] Streaming unavailable, falling back to /api/chat/ask:', streamErr);
                }

                const requestUrl = `${apiBase}/api/chat/ask`;
                console.log('[ChatWorkspace] POST request:', requestUrl);
                const res = await fetch(requestUrl, {
                    method: 'POST',
                    headers: requestHeaders,
                    body: requestPayload,
                });

                if (handleUnauthorized401(res.status)) {
                    console.log('[ChatWorkspace] API response status:', res.status);
                    applyAssistantReply(t('error'), { isError: true });
                    return;
                }
                const rawResponse = await res.clone().text();
                console.log('[ChatWorkspace] RAW API response:', rawResponse);
                let data: Record<string, unknown> | null = null;
                try {
                    data = rawResponse ? JSON.parse(rawResponse) as Record<string, unknown> : null;
                } catch (parseError) {
                    console.error('[ChatWorkspace] API response JSON parse failed:', parseError);
                }
                console.log('[ChatWorkspace] API response:', { url: requestUrl, status: res.status, data });
                if (!res.ok) {
                    const errMsg = typeof data?.message === 'string' ? data.message : t('error');
                    if (res.status === 402 || data?.code === 'INSUFFICIENT_CREDITS') {
                        setInsufficientCreditsError(errMsg);
                        notifyInsufficientCredits(errMsg);
                    }
                    applyAssistantReply(errMsg, { isError: true });
                    return;
                }

                const contentFromResponse = [data?.reply, data?.assistantMessage, data?.content]
                    .find((value): value is string => typeof value === 'string' && value.trim().length > 0);
                let replyText = contentFromResponse?.trim() || '';
                let serverSessionId = typeof data?.sessionId === 'string' ? data.sessionId : undefined;
                let serverSessionTitle = typeof data?.sessionTitle === 'string' ? data.sessionTitle : undefined;

                if (!replyText && token) {
                    console.warn('[ChatWorkspace] API returned no reply; loading the saved assistant message');
                    try {
                        const sessionsRes = await fetch(`${apiBase}/api/chat/sessions`, {
                            headers: { Authorization: `Bearer ${token}` },
                        });
                        const sessionRows = sessionsRes.ok
                            ? await sessionsRes.json() as Array<{ id: string; title: string; updatedAt: number }>
                            : [];
                        const expectedTitle = trimmed.length > 48 ? `${trimmed.slice(0, 48).trimEnd()}...` : trimmed;
                        const matchedSession = sessionRows
                            .filter((item) => item.title === expectedTitle)
                            .sort((a, b) => b.updatedAt - a.updatedAt)[0];
                        const fallbackSessionId = serverSessionId || (isServerSessionId(targetSessionId) ? targetSessionId : matchedSession?.id);
                        if (fallbackSessionId) {
                            serverSessionId = fallbackSessionId;
                            serverSessionTitle = serverSessionTitle || matchedSession?.title;
                            const messagesRes = await fetch(`${apiBase}/api/chat/sessions/${fallbackSessionId}/messages`, {
                                headers: { Authorization: `Bearer ${token}` },
                            });
                            const savedMessages = messagesRes.ok
                                ? await messagesRes.json() as Array<{ role: string; content: string }>
                                : [];
                            replyText = [...savedMessages].reverse().find(
                                (message) => message.role.toLowerCase() === 'assistant' && message.content.trim()
                            )?.content.trim() || '';
                            console.log('[ChatWorkspace] DB fallback result:', {
                                sessionId: fallbackSessionId,
                                recoveredReply: Boolean(replyText),
                            });
                        }
                    } catch (fallbackError) {
                        console.error('[ChatWorkspace] DB fallback failed:', fallbackError);
                    }
                }

                if (!replyText) {
                    applyAssistantReply(t('emptyReplyError'), { isError: true });
                    return;
                }

                const tasksUpdated = Boolean(data?.tasksUpdated);
                const thinkingTime = typeof data?.thinkingTime === 'number' ? data.thinkingTime : undefined;
                const serverUserMessageId = typeof data?.userMessageId === 'string' ? data.userMessageId : undefined;
                const serverAssistantMessageId = typeof data?.assistantMessageId === 'string' ? data.assistantMessageId : undefined;
                if (tasksUpdated) {
                    setTaskRefreshTrigger((n) => n + 1);
                }

                applyAssistantReply(replyText, {
                    tasksUpdated,
                    thinkingTime,
                    serverSessionId,
                    serverSessionTitle,
                    serverUserMessageId,
                    serverAssistantMessageId,
                    isError: false,
                });
                void refreshCredits();
            } catch (error) {
                console.error('[ChatWorkspace] API request failed:', error, { url: `${apiBase}/api/chat/ask` });
                applyAssistantReply(t('error'), { isError: true });
            } finally {
                isSendingRef.current = false;
                setIsSending(false);
                setTimeout(() => textareaRef.current?.focus(), 50);
            }
        },
        [t, token, userPrefs, credits, locale, notifyInsufficientCredits, refreshCredits]
    );

    // Consume ?prompt=... or ?chatPrompt=... once after hydration, auth, and initial session sync
    useEffect(() => {
        if (
            !isHydrated ||
            authStatus !== 'authenticated' ||
            !token ||
            !hasSyncedSessions ||
            isAnyLoading ||
            isSendingRef.current
        ) {
            return;
        }
        const urlPrompt = (searchParams?.get('prompt') || searchParams?.get('chatPrompt'))?.trim();
        if (!urlPrompt || hasProcessedInitialPrompt.current) return;

        hasProcessedInitialPrompt.current = true;
        setShowOnboarding(false);

        // Persist default addressing prefs when missing so F5 keeps the conversation visible
        if (!userPrefs) {
            const defaultPrefs =
                locale === 'vi'
                    ? 'Gọi mình là bạn, xưng mình.'
                    : 'Address me politely and keep responses clear.';
            setUserPrefs(defaultPrefs);
            try {
                localStorage.setItem(CHAT_PREFS_STORAGE_KEY, defaultPrefs);
            } catch {
                // ignore storage errors
            }
        }

        // Strip only prompt/chatPrompt while preserving locale, pathname, and other query params
        const nextParams = new URLSearchParams(searchParams?.toString() || '');
        nextParams.delete('prompt');
        nextParams.delete('chatPrompt');
        const nextQuery = nextParams.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}`;
        router.replace(nextUrl, { scroll: false });

        void sendPrompt(urlPrompt, activeFilter, true, null, true);
    }, [
        isHydrated,
        authStatus,
        token,
        hasSyncedSessions,
        searchParams,
        isAnyLoading,
        userPrefs,
        locale,
        router,
        sendPrompt,
        activeFilter,
    ]);

    const submitCurrentInput = () => {
        const trimmed = promptInput.trim();
        const readyAttachments = pendingAttachments
            .filter((a) => a.status === 'ready' && a.uploaded)
            .map((a) => a.uploaded!);
        if ((!trimmed && readyAttachments.length === 0) || isAnyLoading || isUploadingFile || sendingLockRef.current) return;
        sendingLockRef.current = true;
        setPromptInput('');
        clearPendingAttachments();
        void sendPrompt(trimmed, activeFilter, false, readyAttachments).finally(() => {
            sendingLockRef.current = false;
        });
    };

    const handleFormSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        submitCurrentInput();
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submitCurrentInput();
        }
    };

    const handleClearHistory = () => {
        const now = Date.now();
        const nextMessages: ChatMessage[] = !userPrefs
            ? [
                  {
                      id: `onboarding_${now}`,
                      role: 'assistant',
                      content: t('onboardingGreeting'),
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
            return updated;
        });
    };

    const handleCopy = async (id: string, text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopiedId(id);
            setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1500);
        } catch {
            // ignore
        }
    };

    const persistMessageContent = async (messageId: string, nextContent: string): Promise<boolean> => {
        if (!token || !isServerSessionId(messageId)) {
            return true;
        }
        try {
            const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
            const res = await fetch(`${apiBase}/api/chat/messages/${messageId}`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ content: nextContent }),
            });
            if (handleUnauthorized401(res.status)) return false;
            return res.ok;
        } catch {
            return false;
        }
    };

    const handleStartEdit = (msg: ChatMessage) => {
        setEditingMessageId(msg.id);
        setEditDraft(msg.content);
        setEditError(null);
        setActionError(null);
    };

    const handleCancelEdit = () => {
        setEditingMessageId(null);
        setEditDraft('');
        setEditError(null);
    };

    const handleSaveEdit = async (msg: ChatMessage) => {
        const nextContent = editDraft.trim();
        if (!nextContent) {
            setEditError(t('editEmptyError'));
            return;
        }
        if (nextContent === msg.content) {
            handleCancelEdit();
            return;
        }

        const prevContent = msg.content;
        const prevHistory = msg.editHistory ?? [];
        const nextHistory = [...prevHistory, prevContent];
        const targetSessionId = currentSessionId;

        setActionError(null);
        setEditError(null);
        setEditingMessageId(null);
        setEditDraft('');

        setSessions((prev) =>
            prev.map((s) =>
                s.id === targetSessionId
                    ? {
                          ...s,
                          messages: s.messages.map((m) =>
                              m.id === msg.id
                                  ? { ...m, content: nextContent, editHistory: nextHistory }
                                  : m
                          ),
                      }
                    : s
            )
        );

        const ok = await persistMessageContent(msg.id, nextContent);
        if (!ok) {
            setSessions((prev) =>
                prev.map((s) =>
                    s.id === targetSessionId
                        ? {
                              ...s,
                              messages: s.messages.map((m) =>
                                  m.id === msg.id
                                      ? { ...m, content: prevContent, editHistory: prevHistory }
                                      : m
                              ),
                          }
                        : s
                )
            );
            setActionError({ msgId: msg.id, text: t('editSaveError') });
        }
    };

    const handleUndoMessage = async (msg: ChatMessage) => {
        const prevHistory = msg.editHistory ?? [];
        if (prevHistory.length === 0) return;

        const prevContent = msg.content;
        const restoredContent = prevHistory[prevHistory.length - 1];
        const nextHistory = prevHistory.slice(0, -1);
        const targetSessionId = currentSessionId;

        setActionError(null);
        setSessions((prev) =>
            prev.map((s) =>
                s.id === targetSessionId
                    ? {
                          ...s,
                          messages: s.messages.map((m) =>
                              m.id === msg.id
                                  ? { ...m, content: restoredContent, editHistory: nextHistory }
                                  : m
                          ),
                      }
                    : s
            )
        );

        const ok = await persistMessageContent(msg.id, restoredContent);
        if (!ok) {
            setSessions((prev) =>
                prev.map((s) =>
                    s.id === targetSessionId
                        ? {
                              ...s,
                              messages: s.messages.map((m) =>
                                  m.id === msg.id
                                      ? { ...m, content: prevContent, editHistory: prevHistory }
                                      : m
                              ),
                          }
                        : s
                )
            );
            setActionError({ msgId: msg.id, text: t('undoError') });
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
                              m.id === msgId
                                  ? { ...m, liked: !m.liked, disliked: !m.liked ? false : m.disliked }
                                  : m
                          ),
                      }
                    : s
            );
            return updated;
        });
    };

    const handleToggleDislike = (msgId: string) => {
        setSessions((prev) => {
            const updated = prev.map((s) =>
                s.id === currentSessionId
                    ? {
                          ...s,
                          messages: s.messages.map((m) =>
                              m.id === msgId
                                  ? { ...m, disliked: !m.disliked, liked: !m.disliked ? false : m.liked }
                                  : m
                          ),
                      }
                    : s
            );
            return updated;
        });
    };

    const handleCreateScriptFromMessage = (msgId: string, content: string) => {
        const cleaned = sanitizeScriptPrefill(content);
        if (!cleaned || creatingScriptMsgId || credits === 0) return;
        setCreatingScriptMsgId(msgId);
        try {
            sessionStorage.setItem('farnese_studio_prefill_script', cleaned);
        } catch {
            // ignore storage errors
        }
        router.push(`/${locale}/generator/radio`);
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

    if (authStatus === 'loading' || authStatus === 'unauthenticated') {
        return (
            <div className="min-h-full bg-background p-8 flex items-center justify-center text-sm text-zinc-600 dark:text-zinc-400">
                {t('loading')}
            </div>
        );
    }

    const hasReadyAttachment = pendingAttachments.some((a) => a.status === 'ready' && a.uploaded);
    const isOutOfCredits = credits === 0 || Boolean(insufficientCreditsError);
    const isSendDisabled =
        isOutOfCredits || (!promptInput.trim() && !hasReadyAttachment) || isAnyLoading || isUploadingFile || isSending;

    const suggestionChips = [
        { id: 'script', label: t('suggestions.script'), prompt: t('suggestions.scriptPrompt'), Icon: FileText },
        { id: 'voice', label: t('suggestions.voice'), prompt: t('suggestions.voicePrompt'), Icon: Mic },
        { id: 'music', label: t('suggestions.music'), prompt: t('suggestions.musicPrompt'), Icon: Music },
        { id: 'tips', label: t('suggestions.tips'), prompt: t('suggestions.tipsPrompt'), Icon: Lightbulb },
    ];

    const examplePromptsRaw = t.raw('examplePrompts');
    const examplePrompts = Array.isArray(examplePromptsRaw) ? (examplePromptsRaw as string[]) : [];

    const handleApplySuggestion = (text: string) => {
        setPromptInput(text);
        setTimeout(() => textareaRef.current?.focus(), 20);
    };

    const chatInputBar = (
        <div className="w-full space-y-2.5">
            {/* Clearly labeled Suggestion Chips (separate from sidebar filters) */}
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 pr-0.5">
                    {t('suggestionsLabel')}:
                </span>
                {suggestionChips.map(({ id, label, prompt, Icon }) => (
                    <button
                        key={id}
                        type="button"
                        onClick={() => handleApplySuggestion(prompt)}
                        className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-card px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-pink-500/40 hover:bg-pink-500/5 hover:text-pink-600 dark:hover:text-pink-400 transition-colors cursor-pointer"
                    >
                        <Icon className="size-3 shrink-0" />
                        <span>{label}</span>
                    </button>
                ))}
            </div>

            {pendingAttachments.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                    {pendingAttachments.map((att) => (
                        <div
                            key={att.id}
                            className="inline-flex items-center gap-2 rounded-xl border border-border bg-card/95 px-2.5 py-1.5 shadow-sm max-w-xs"
                        >
                            {att.isImage && att.previewUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                    src={att.previewUrl}
                                    alt={att.fileName}
                                    className="size-8 rounded-lg object-cover border border-border shrink-0"
                                />
                            ) : (
                                <div className="flex size-8 items-center justify-center rounded-lg bg-pink-500/10 text-pink-500 shrink-0">
                                    {att.status === 'uploading' ? (
                                        <Loader2 className="size-4 animate-spin" />
                                    ) : (
                                        <FileText className="size-4" />
                                    )}
                                </div>
                            )}
                            <div className="min-w-0 flex-1">
                                <p className="text-xs font-medium text-foreground truncate">
                                    {att.fileName}
                                </p>
                                <p className="text-[10px] text-zinc-600 dark:text-zinc-400">
                                    {att.status === 'uploading'
                                        ? t('uploadingAttachment')
                                        : `${Math.max(1, Math.round(att.size / 1024))} KB${att.isImage ? ` · ${t('attachmentImageCostHint')}` : ''}`}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => removePendingAttachment(att.id)}
                                aria-label={t('removeAttachmentAria')}
                                className="rounded-full p-1 text-zinc-600 dark:text-zinc-400 hover:text-foreground hover:bg-muted transition cursor-pointer shrink-0"
                            >
                                <X className="size-3.5" />
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {isOutOfCredits && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                    <div className="flex items-center gap-2 min-w-0">
                        <AlertTriangle className="size-4 shrink-0" />
                        <span>
                            {insufficientCreditsError ||
                                (locale === 'vi'
                                    ? 'Bạn đã hết credit. Vui lòng nâng cấp để tiếp tục trò chuyện.'
                                    : 'You are out of credits. Please upgrade to continue chatting.')}
                        </span>
                    </div>
                    <Link
                        href={`/${locale}/#pricing`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-pink-500 px-3 py-1 text-xs font-bold text-white shadow-xs hover:brightness-110 transition shrink-0"
                    >
                        <Crown className="size-3.5" />
                        <span>{tSidebar('upgrade')}</span>
                    </Link>
                </div>
            )}

            {uploadError && (
                <p className="text-xs text-destructive px-1">{uploadError}</p>
            )}

            <form
                onSubmit={handleFormSubmit}
                className={`rounded-xl border border-border p-2.5 sm:p-3 transition-colors focus-within:border-pink-700/50 ${embedded ? 'bg-muted/20 shadow-none' : 'bg-card shadow-sm focus-within:ring-2 focus-within:ring-pink-500/20'}`}
            >
                <div className="flex items-end gap-2">
                    <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,.png,.jpg,.jpeg,.webp,.gif,.pdf,.txt"
                        onChange={(e) => void handleFileSelect(e)}
                        className="hidden"
                    />
                    <TooltipProvider>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <button
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={isAnyLoading || isUploadingFile}
                                    aria-label={t('attachFileAria')}
                                    className="inline-flex items-center justify-center size-10 rounded-xl text-zinc-600 dark:text-zinc-400 hover:text-foreground hover:bg-muted transition cursor-pointer disabled:opacity-50 shrink-0"
                                >
                                    <Paperclip className="size-4" />
                                </button>
                            </TooltipTrigger>
                            <TooltipContent side="top">
                                {t('attachFileTooltip')}
                            </TooltipContent>
                        </Tooltip>
                    </TooltipProvider>

                    <textarea
                        ref={textareaRef}
                        value={promptInput}
                        onChange={(e) => setPromptInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder={t('placeholder')}
                        rows={1}
                        className="flex-1 bg-transparent resize-none outline-none text-foreground placeholder:text-muted-foreground text-sm sm:text-base leading-relaxed py-2 px-1 min-h-[44px] max-h-[160px]"
                    />

                    <TooltipProvider>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <button
                                    type="submit"
                                    aria-label={t('send')}
                                    disabled={isSendDisabled}
                                    className="inline-flex items-center justify-center size-10 rounded-xl bg-pink-600 hover:bg-pink-500 text-white shadow-md shadow-pink-600/25 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
                                >
                                    {isUploadingFile ? (
                                        <Loader2 className="size-4 animate-spin" />
                                    ) : (
                                        <ArrowUp className="size-4" />
                                    )}
                                </button>
                            </TooltipTrigger>
                            <TooltipContent side="top">{t('send')}</TooltipContent>
                        </Tooltip>
                    </TooltipProvider>
                </div>
            </form>
        </div>
    );

    const isImageAttachmentUrl = (url: string) =>
        /\.(png|jpe?g|webp|gif)(\?|$)/i.test(url);

    const renderUserMessageActions = (msg: ChatMessage) => {
        const canUndo = (msg.editHistory?.length ?? 0) > 0;
        const isCopied = copiedId === msg.id;

        return (
            <TooltipProvider>
                <div className="mt-0.5 flex items-center justify-end gap-1 text-xs text-zinc-600 dark:text-zinc-400 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity duration-150">
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <button
                                type="button"
                                onClick={() => handleCopy(msg.id, msg.content)}
                                aria-label={isCopied ? t('copied') : t('copy')}
                                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-zinc-600 dark:text-zinc-400 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/40 transition-colors cursor-pointer"
                            >
                                {isCopied ? (
                                    <>
                                        <Check className="size-3.5 text-emerald-500" />
                                        <span className="text-emerald-600 dark:text-emerald-400">{t('copied')}</span>
                                    </>
                                ) : (
                                    <>
                                        <Copy className="size-3.5" />
                                        <span>{t('copy')}</span>
                                    </>
                                )}
                            </button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">{isCopied ? t('copied') : t('copy')}</TooltipContent>
                    </Tooltip>

                    <Tooltip>
                        <TooltipTrigger asChild>
                            <button
                                type="button"
                                onClick={() => handleStartEdit(msg)}
                                aria-label={t('edit')}
                                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-zinc-600 dark:text-zinc-400 hover:bg-muted hover:text-pink-600 dark:hover:text-pink-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/40 transition-colors cursor-pointer"
                            >
                                <Pencil className="size-3.5" />
                                <span>{t('edit')}</span>
                            </button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">{t('edit')}</TooltipContent>
                    </Tooltip>

                    {canUndo && (
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <button
                                    type="button"
                                    onClick={() => void handleUndoMessage(msg)}
                                    aria-label={t('undo')}
                                    className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-zinc-600 dark:text-zinc-400 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/40 transition-colors cursor-pointer"
                                >
                                    <Undo2 className="size-3.5" />
                                    <span>{t('undo')}</span>
                                </button>
                            </TooltipTrigger>
                            <TooltipContent side="bottom">{t('undo')}</TooltipContent>
                        </Tooltip>
                    )}
                </div>
            </TooltipProvider>
        );
    };

    const renderInlineEditor = (msg: ChatMessage, align: 'left' | 'right') => (
        <div className="w-full space-y-2 mt-1">
            <Textarea
                value={editDraft}
                onChange={(e) => {
                    setEditDraft(e.target.value);
                    if (editError) setEditError(null);
                }}
                onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                        e.preventDefault();
                        handleCancelEdit();
                    } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                        e.preventDefault();
                        void handleSaveEdit(msg);
                    }
                }}
                placeholder={t('editPlaceholder')}
                rows={3}
                autoFocus
                className="min-h-[84px] text-sm bg-background text-foreground border-border"
            />
            {editError && (
                <p className="text-xs text-destructive" role="alert">
                    {editError}
                </p>
            )}
            <div className={`flex items-center gap-2 ${align === 'right' ? 'justify-end' : 'justify-start'}`}>
                <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/40 transition-colors cursor-pointer"
                >
                    {t('cancel')}
                </button>
                <button
                    type="button"
                    onClick={() => void handleSaveEdit(msg)}
                    className="rounded-lg bg-pink-600 hover:bg-pink-500 px-3 py-1.5 text-xs font-semibold text-white shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/40 transition-colors cursor-pointer"
                >
                    {t('save')}
                </button>
            </div>
        </div>
    );

    const historySidebarContent = (onCloseMobile?: () => void) => (
        <>
            <header className="flex h-14 shrink-0 items-center justify-between border-b border-border/60 px-4">
                <span className="text-sm font-semibold tracking-tight text-foreground">FARNESE</span>
                <TooltipProvider>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <button
                                type="button"
                                onClick={() => (onCloseMobile ? onCloseMobile() : setIsChatSidebarOpen(false))}
                                aria-label={t('hideSidebar')}
                                className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-400 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/40 cursor-pointer"
                            >
                                {onCloseMobile ? <X className="size-4" /> : <PanelLeftClose className="size-4" />}
                            </button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">{t('hideSidebar')}{onCloseMobile ? '' : ' (Ctrl+B)'}</TooltipContent>
                    </Tooltip>
                </TooltipProvider>
            </header>

            <div className="space-y-1 border-b border-border/60 p-3">
                <button type="button" onClick={handleCreateNewSession} className="flex h-9 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted cursor-pointer">
                    <Plus className="size-4 text-zinc-600 dark:text-zinc-400" />
                    <span>{t('newChat')}</span>
                </button>
                <button type="button" onClick={() => { setSidebarSearchOpen(true); setTimeout(() => sidebarSearchRef.current?.focus(), 0); }} className="flex h-9 w-full items-center gap-3 rounded-lg px-3 text-sm text-zinc-700 dark:text-zinc-300 transition-colors hover:bg-muted hover:text-foreground cursor-pointer">
                    <Search className="size-4" />
                    <span>{t('search')}</span>
                </button>
                <button type="button" onClick={() => recentListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="flex h-9 w-full items-center gap-3 rounded-lg px-3 text-sm text-zinc-700 dark:text-zinc-300 transition-colors hover:bg-muted hover:text-foreground cursor-pointer">
                    <Folder className="size-4" />
                    <span>{t('projects')}</span>
                </button>
                <button type="button" onClick={() => { onCloseMobile?.(); router.push(`/${locale}/library`); }} className="flex h-9 w-full items-center gap-3 rounded-lg px-3 text-sm text-zinc-700 dark:text-zinc-300 transition-colors hover:bg-muted hover:text-foreground cursor-pointer">
                    <Library className="size-4" />
                    <span>{t('library')}</span>
                </button>
            </div>

            <section ref={recentListRef} className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 pt-3">
                {/* Filter chips live at the top of the chat list (not next to the input) */}
                <div className="flex flex-wrap items-center gap-1 px-1 pb-3">
                    {filters.map((f) => {
                        const Icon = f.icon;
                        const isActive = activeFilter === f.id;
                        return (
                            <button
                                key={f.id}
                                type="button"
                                onClick={() => setActiveFilter(f.id)}
                                className={`inline-flex h-6 items-center gap-1 rounded-full px-2 text-[10.5px] font-medium border transition-colors cursor-pointer ${
                                    isActive
                                        ? 'bg-pink-700/10 text-pink-800 dark:text-pink-300 border-pink-700/30'
                                        : 'bg-background text-zinc-600 dark:text-zinc-400 border-border hover:text-foreground hover:bg-muted'
                                }`}
                            >
                                <Icon className="size-2.5 shrink-0" />
                                <span>{f.label}</span>
                            </button>
                        );
                    })}
                </div>

                <div className="flex h-8 items-center justify-between px-2">
                    <h2 className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">{t('recent')}</h2>
                    <Button type="button" variant="ghost" size="icon" aria-label={t('searchHistory')} title={t('searchHistory')} onClick={() => { setSidebarSearchOpen((open) => !open); setTimeout(() => sidebarSearchRef.current?.focus(), 0); }} className="size-7 rounded-md text-zinc-600 dark:text-zinc-400">
                        <ListFilter className="size-4" />
                    </Button>
                </div>
                {sidebarSearchOpen && (
                    <div className="px-1 pb-2 pt-1">
                        <div className="flex h-9 items-center gap-2 rounded-lg border border-border bg-background px-2.5">
                            <Search className="size-4 shrink-0 text-zinc-600 dark:text-zinc-400" />
                            <input
                                ref={sidebarSearchRef}
                                value={sidebarSearch}
                                onChange={(event) => setSidebarSearch(event.target.value)}
                                placeholder={t('searchChatsPlaceholder')}
                                aria-label={t('searchChatsPlaceholder')}
                                className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-zinc-500 dark:placeholder:text-zinc-400"
                            />
                            <button
                                type="button"
                                onClick={() => { setSidebarSearch(''); setSidebarSearchOpen(false); }}
                                aria-label={t('closeSearch')}
                                className="text-xs text-zinc-600 dark:text-zinc-400 hover:text-foreground cursor-pointer"
                            >
                                ×
                            </button>
                        </div>
                    </div>
                )}

                <div className="space-y-3">
                    {dateBucketOrder.map(({ key, label }) => {
                        const groupItems = groupedSessions[key];
                        if (!groupItems.length) return null;
                        return (
                            <div key={key} className="space-y-0.5">
                                <p className="px-2 pt-1 pb-0.5 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                                    {label}
                                </p>
                                {groupItems.map((item) => {
                                    const isActive = item.id === currentSessionId;
                                    const isRenaming = renamingSessionId === item.id;
                                    const displayTitle = item.title && item.title !== DEFAULT_SESSION_TITLE ? item.title : t('untitledChat');
                                    return (
                                        <div
                                            key={item.id}
                                            className={`group flex h-9 items-center gap-1 rounded-lg px-2 ${
                                                isActive
                                                    ? 'bg-muted text-foreground font-medium'
                                                    : 'text-zinc-700 dark:text-zinc-300 hover:bg-muted/70 hover:text-foreground'
                                            }`}
                                        >
                                            {isRenaming ? (
                                                <form
                                                    className="min-w-0 flex-1"
                                                    onSubmit={(event) => {
                                                        event.preventDefault();
                                                        saveSessionRename(item.id);
                                                    }}
                                                >
                                                    <input
                                                        autoFocus
                                                        value={renameValue}
                                                        onChange={(event) => setRenameValue(event.target.value)}
                                                        onBlur={() => saveSessionRename(item.id)}
                                                        onKeyDown={(event) => {
                                                            if (event.key === 'Escape') setRenamingSessionId(null);
                                                        }}
                                                        aria-label={t('renameChatAria')}
                                                        className="w-full bg-transparent text-xs outline-none"
                                                    />
                                                </form>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => handleSelectSession(item.id)}
                                                    className="min-w-0 flex-1 truncate py-2 text-left text-xs cursor-pointer"
                                                >
                                                    {displayTitle}
                                                </button>
                                            )}
                                            {!isRenaming && (
                                                <DropdownMenu>
                                                    <DropdownMenuTrigger asChild>
                                                        <button
                                                            type="button"
                                                            aria-label={t('chatItemOptions', { title: displayTitle })}
                                                            title={t('moreOptionsTooltip')}
                                                            className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-zinc-600 dark:text-zinc-400 opacity-0 transition-opacity hover:bg-background hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 cursor-pointer"
                                                        >
                                                            <MoreHorizontal className="size-4" />
                                                        </button>
                                                    </DropdownMenuTrigger>
                                                    <DropdownMenuContent align="end" className="w-36">
                                                        <DropdownMenuItem
                                                            onClick={() => {
                                                                setRenameValue(displayTitle);
                                                                setRenamingSessionId(item.id);
                                                            }}
                                                        >
                                                            <span>{t('rename')}</span>
                                                        </DropdownMenuItem>
                                                        <DropdownMenuSeparator />
                                                        <DropdownMenuItem
                                                            onClick={() => handleDeleteSession(undefined, item.id)}
                                                            className="text-destructive focus:text-destructive"
                                                        >
                                                            <Trash2 className="size-4" />
                                                            <span>{t('delete')}</span>
                                                        </DropdownMenuItem>
                                                    </DropdownMenuContent>
                                                </DropdownMenu>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        );
                    })}
                    {!filteredSessions.length && (
                        <p className="px-2 py-3 text-xs text-zinc-600 dark:text-zinc-400">{t('noChats')}</p>
                    )}
                </div>
            </section>

            <footer className="shrink-0 border-t border-border/60 p-3 pb-20 lg:pb-4">
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <button type="button" className="flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-muted cursor-pointer">
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-foreground">
                                {session?.user?.name?.charAt(0)?.toUpperCase() || <User className="size-4" />}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium text-foreground">
                                    {session?.user?.name || t('defaultUser')}
                                </span>
                                {session?.user?.email && (
                                    <span className="block truncate text-xs text-zinc-600 dark:text-zinc-400">
                                        {session.user.email}
                                    </span>
                                )}
                            </span>
                            <ChevronsUpDown className="size-4 shrink-0 text-zinc-600 dark:text-zinc-400" />
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" side="top" className="w-52">
                        <DropdownMenuItem onClick={() => { onCloseMobile?.(); handleOpenPreferences(); }}>
                            <Settings className="size-4" />
                            <span>{t('quickSettings')}</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => { onCloseMobile?.(); router.push(`/${locale}/profile`); }}>
                            <User className="size-4" />
                            <span>{t('profile')}</span>
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </footer>
        </>
    );

    return (
        <div className={embedded ? 'flex min-h-[calc(100svh-56px)] w-full flex-col overflow-hidden bg-background text-foreground lg:h-[calc(100svh-56px)] lg:flex-row' : 'flex h-[100dvh] min-h-0 w-full overflow-hidden bg-background text-foreground'}>
            {/* ── Cột trái: Sidebar Lịch sử Chat (Desktop, auto-collapsed < 1280px) ── */}
            {!embedded && (
                <aside className={`hidden min-h-0 shrink-0 flex-col overflow-hidden border-r border-border/60 bg-card/70 transition-[width] duration-200 md:flex ${isChatSidebarOpen ? 'md:w-60 lg:w-64' : 'md:w-0 border-r-0'}`}>
                    {historySidebarContent()}
                </aside>
            )}

            {/* ── Mobile Slide-over Drawer for Chat History ── */}
            {!embedded && isMobileHistoryOpen && (
                <div className="fixed inset-0 z-50 flex md:hidden">
                    <div
                        className="fixed inset-0 bg-black/50 backdrop-blur-xs"
                        onClick={() => setIsMobileHistoryOpen(false)}
                        aria-hidden="true"
                    />
                    <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-border/60 bg-card shadow-2xl">
                        {historySidebarContent(() => setIsMobileHistoryOpen(false))}
                    </aside>
                </div>
            )}

            {/* ── Cột giữa: Khu vực Chat chính ── */}
            <div className={`relative flex min-h-0 min-w-0 flex-1 flex-col bg-muted/20 ${embedded ? 'min-h-[600px] lg:h-full lg:min-h-0' : ''}`}>
                {/* Compact Top Bar */}
                <div className="mx-auto flex w-full max-w-4xl shrink-0 items-center justify-between gap-2 border-b border-border/40 px-4 py-3 sm:px-6">
                    <div className="flex min-w-0 items-center gap-2.5">
                        {!embedded && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => setIsMobileHistoryOpen(true)}
                                    aria-label={t('openHistory')}
                                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-zinc-700 dark:text-zinc-300 hover:bg-muted hover:text-foreground md:hidden cursor-pointer"
                                >
                                    <PanelLeftOpen className="size-4" />
                                </button>
                                <span className="text-sm font-semibold tracking-tight text-foreground md:hidden">FARNESE</span>
                                <button
                                    type="button"
                                    onClick={handleCreateNewSession}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted md:hidden cursor-pointer"
                                >
                                    <Plus className="size-3.5" />
                                    <span>{t('newChat')}</span>
                                </button>
                                {!isChatSidebarOpen && (
                                    <TooltipProvider>
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <button
                                                    type="button"
                                                    onClick={() => setIsChatSidebarOpen(true)}
                                                    aria-label={t('showSidebar')}
                                                    className="hidden size-8 shrink-0 items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-400 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/40 md:inline-flex cursor-pointer"
                                                >
                                                    <PanelLeftOpen className="size-4" />
                                                </button>
                                            </TooltipTrigger>
                                            <TooltipContent side="bottom">{t('showSidebar')} (Ctrl+B)</TooltipContent>
                                        </Tooltip>
                                    </TooltipProvider>
                                )}
                            </>
                        )}
                    </div>

                    <div className="flex items-center gap-2">
                        {!embedded && (
                            <TooltipProvider>
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <button
                                            type="button"
                                            onClick={() => setIsTaskBoardOpen((prev) => !prev)}
                                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                                                isTaskBoardOpen
                                                    ? 'border-pink-500/40 bg-pink-500/10 text-pink-600 dark:text-pink-400'
                                                    : 'border-border bg-card text-foreground hover:bg-muted'
                                            }`}
                                        >
                                            {isTaskBoardOpen ? (
                                                <PanelRightClose className="size-3.5" />
                                            ) : (
                                                <PanelRightOpen className="size-3.5" />
                                            )}
                                            <span>{tBoard('title')}</span>
                                        </button>
                                    </TooltipTrigger>
                                    <TooltipContent side="bottom">{t('taskBoardTooltip')}</TooltipContent>
                                </Tooltip>
                            </TooltipProvider>
                        )}

                        <DropdownMenu>
                            <TooltipProvider>
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <DropdownMenuTrigger asChild>
                                            <button
                                                type="button"
                                                aria-label={t('chatOptions')}
                                                className="inline-flex items-center justify-center size-8 rounded-xl border border-border bg-card text-zinc-600 dark:text-zinc-400 hover:text-foreground hover:bg-muted transition cursor-pointer"
                                            >
                                                <MoreVertical className="size-4" />
                                            </button>
                                        </DropdownMenuTrigger>
                                    </TooltipTrigger>
                                    <TooltipContent side="bottom">{t('moreOptionsTooltip')}</TooltipContent>
                                </Tooltip>
                            </TooltipProvider>
                            <DropdownMenuContent align="end" className="w-52 z-50">
                                <DropdownMenuItem onClick={handleOpenPreferences} className="cursor-pointer">
                                    <Settings className="size-3.5 text-pink-500" />
                                    <span>{t('preferencesTitle')}</span>
                                </DropdownMenuItem>
                                {messages.length > 0 && !showOnboarding && (
                                    <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                            onClick={handleClearHistory}
                                            className="text-destructive focus:text-destructive focus:bg-destructive/10 cursor-pointer"
                                        >
                                            <Trash2 className="size-3.5" />
                                            <span>{t('clearHistory')}</span>
                                        </DropdownMenuItem>
                                    </>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>

                {/* Chat Body */}
                {isHydrated && showOnboarding ? (
                    <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
                        <div className="mx-auto max-w-4xl space-y-4">
                            <article className="rounded-2xl border border-pink-500/30 bg-card shadow-sm overflow-hidden">
                                <div className="flex items-center justify-between gap-2 border-b border-border/40 bg-pink-500/5 px-4 sm:px-5 py-2.5">
                                    <div className="flex items-center gap-2">
                                        <AppLogo
                                            width={24}
                                            height={24}
                                            className="size-6 ring-1 ring-black/10 dark:ring-white/15"
                                        />
                                    </div>
                                    <span className="inline-flex items-center rounded-full border border-pink-500/30 bg-pink-500/10 px-2 py-0.5 text-[10px] font-semibold text-pink-500">
                                        {t('preferencesTitle')}
                                    </span>
                                </div>
                                <div className="px-4 sm:px-5 py-4 text-xs sm:text-sm leading-relaxed text-foreground whitespace-pre-line">
                                    {t('onboardingGreeting')}
                                </div>
                            </article>

                            <form
                                onSubmit={handleSaveOnboarding}
                                className="rounded-2xl border border-border bg-card shadow-lg p-4 space-y-3 focus-within:border-pink-500/70 focus-within:ring-2 focus-within:ring-pink-500/20 transition"
                            >
                                <textarea
                                    value={onboardingInput}
                                    onChange={(e) => setOnboardingInput(e.target.value)}
                                    placeholder={t('onboardingPlaceholder')}
                                    rows={3}
                                    className="w-full bg-transparent resize-none outline-none text-foreground placeholder:text-zinc-500 dark:placeholder:text-zinc-400 text-sm leading-relaxed"
                                />
                                <div className="flex items-center justify-end gap-2">
                                    {userPrefs && (
                                        <button
                                            type="button"
                                            onClick={() => setShowOnboarding(false)}
                                            className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-muted transition cursor-pointer"
                                        >
                                            {t('cancel')}
                                        </button>
                                    )}
                                    <button
                                        type="submit"
                                        disabled={!onboardingInput.trim()}
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-pink-600 hover:bg-pink-500 px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-md shadow-pink-600/25 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                    >
                                        <Check className="size-4" />
                                        <span>{t('saveAndStart')}</span>
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                ) : isHydrated && messages.length === 0 ? (
                    /* ── Empty State: Input Bar + Clickable Example Prompts ── */
                    <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 py-6 sm:px-8">
                        <div className="w-full max-w-4xl space-y-6">
                            <div className="text-center space-y-2">
                                <AppLogo
                                    width={44}
                                    height={44}
                                    className="size-11 ring-1 ring-black/10 dark:ring-white/15 mx-auto"
                                />
                                <p className="text-base sm:text-lg font-semibold text-foreground">{t('emptyTitle')}</p>
                                <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto">{t('emptyDesc')}</p>
                            </div>
                            {examplePrompts.length > 0 && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                    {examplePrompts.map((prompt) => (
                                        <button
                                            key={prompt}
                                            type="button"
                                            onClick={() => void sendPrompt(prompt, activeFilter)}
                                            className="group flex items-start gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-xs sm:text-sm text-zinc-700 dark:text-zinc-200 hover:border-pink-500/40 hover:bg-pink-500/5 hover:text-foreground transition cursor-pointer shadow-xs"
                                        >
                                            <Sparkles className="size-3.5 shrink-0 mt-0.5 text-pink-500 opacity-80 group-hover:opacity-100" />
                                            <span className="leading-snug">{prompt}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                            {chatInputBar}
                        </div>
                    </div>
                ) : (
                    /* ── Active Chat: Scrollable Timeline + Sticky Bottom Input Bar ── */
                    <>
                        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
                            <div className="mx-auto max-w-4xl space-y-6">
                                {messages.map((msg, msgIndex) => {
                                    const prevMsg = msgIndex > 0 ? messages[msgIndex - 1] : null;
                                    const showDateSeparator =
                                        !prevMsg ||
                                        getMessageDateKey(msg.createdAt) !== getMessageDateKey(prevMsg.createdAt);
                                    const dateSeparator = showDateSeparator ? (
                                        <div className="flex items-center gap-3 py-1" role="separator">
                                            <div className="h-px flex-1 bg-border/60" />
                                            <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                                                {formatMessageDateLabel(msg.createdAt, locale, dateLabels)}
                                            </span>
                                            <div className="h-px flex-1 bg-border/60" />
                                        </div>
                                    ) : null;

                                    return (
                                        <React.Fragment key={msg.id}>
                                            {dateSeparator}
                                            {msg.role === 'user' ? (
                                                <article className="group relative flex items-start justify-end gap-3">
                                                    <div className="flex flex-col items-end gap-1 max-w-[85%] sm:max-w-[78%] w-full sm:w-auto">
                                                        {(() => {
                                                            const msgAttachments: ChatAttachment[] =
                                                                msg.attachments && msg.attachments.length > 0
                                                                    ? msg.attachments
                                                                    : msg.attachmentUrl
                                                                      ? [{ url: msg.attachmentUrl, fileName: msg.attachmentName }]
                                                                      : [];
                                                            if (msgAttachments.length === 0) return null;
                                                            return (
                                                                <div className="flex flex-wrap justify-end gap-2">
                                                                    {msgAttachments.map((att, idx) => {
                                                                        const isImg =
                                                                            att.mimeType?.startsWith('image/') ||
                                                                            isImageAttachmentUrl(att.url);
                                                                        return isImg ? (
                                                                            <a
                                                                                key={`${att.fileId || att.url}_${idx}`}
                                                                                href={att.url}
                                                                                target="_blank"
                                                                                rel="noopener noreferrer"
                                                                                className="block rounded-xl overflow-hidden border border-border shadow-sm max-w-[220px]"
                                                                            >
                                                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                                                <img
                                                                                    src={att.url}
                                                                                    alt={att.fileName || t('attachmentFallback')}
                                                                                    className="w-full h-auto max-h-48 object-cover"
                                                                                />
                                                                            </a>
                                                                        ) : (
                                                                            <a
                                                                                key={`${att.fileId || att.url}_${idx}`}
                                                                                href={att.url}
                                                                                target="_blank"
                                                                                rel="noopener noreferrer"
                                                                                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-muted/60 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition"
                                                                            >
                                                                                <FileText className="size-3.5 text-pink-500 shrink-0" />
                                                                                <span className="truncate max-w-[200px]">
                                                                                    {att.fileName || t('attachmentFallback')}
                                                                                </span>
                                                                            </a>
                                                                        );
                                                                    })}
                                                                </div>
                                                            );
                                                        })()}
                                                        {editingMessageId === msg.id ? (
                                                            renderInlineEditor(msg, 'right')
                                                        ) : (
                                                            <>
                                                                {msg.content && (
                                                                    <p className="text-sm sm:text-[15px] font-medium text-foreground whitespace-pre-wrap break-words text-right leading-relaxed">
                                                                        {msg.content}
                                                                    </p>
                                                                )}
                                                                <span className="text-[11px] text-zinc-600 dark:text-zinc-400">
                                                                    {formatMessageTimestamp(msg.createdAt, locale, dateLabels)}
                                                                </span>
                                                                {actionError?.msgId === msg.id && (
                                                                    <p className="text-xs text-destructive text-right" role="alert">
                                                                        {actionError.text}
                                                                    </p>
                                                                )}
                                                                {renderUserMessageActions(msg)}
                                                            </>
                                                        )}
                                                    </div>
                                                    <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary border border-primary/25 mt-0.5">
                                                        {userAvatarUrl ? (
                                                            // eslint-disable-next-line @next/next/no-img-element
                                                            <img
                                                                src={userAvatarUrl}
                                                                alt={session?.user?.name || t('userFallback')}
                                                                className="size-7 rounded-full object-cover"
                                                            />
                                                        ) : (
                                                            <span className="text-xs font-bold">{userInitial || <User className="size-3.5" />}</span>
                                                        )}
                                                    </div>
                                                </article>
                                            ) : (
                                                <article className="group relative space-y-3">
                                                    <div className="flex items-center gap-2.5">
                                                        <AppLogo
                                                            width={28}
                                                            height={28}
                                                            className="size-7 ring-1 ring-black/10 dark:ring-white/15"
                                                        />
                                                        <ThinkingIndicator
                                                            isLoading={msg.isLoading}
                                                            thinkingTime={msg.thinkingTime}
                                                            thinkingLabel={t('thinking')}
                                                            formatThoughtFor={(seconds) => t('thoughtFor', { seconds })}
                                                            showLabel={t('thoughtShow')}
                                                            hideLabel={t('thoughtHide')}
                                                        />
                                                        {msg.tasksUpdated && (
                                                            <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                                                {tBoard('tasksUpdatedBadge')}
                                                            </span>
                                                        )}
                                                    </div>

                                                    <div className="pl-9">
                                                        {msg.isLoading ? (
                                                            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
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
                                                        ) : editingMessageId === msg.id ? (
                                                            renderInlineEditor(msg, 'left')
                                                        ) : (
                                                            <div className="space-y-2">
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
                                                                {(() => {
                                                                    const isCreating = creatingScriptMsgId === msg.id;
                                                                    const isEmptyReply = !msg.content?.trim();
                                                                    const isCtaDisabled = isEmptyReply || isOutOfCredits || Boolean(creatingScriptMsgId);
                                                                    const ctaTooltip = isEmptyReply
                                                                        ? t('createScriptDisabledEmpty')
                                                                        : isOutOfCredits
                                                                          ? t('createScriptDisabledCredits')
                                                                          : isCreating
                                                                            ? t('createScriptLoading')
                                                                            : t('createScriptTooltip');
                                                                    const canRegenerate =
                                                                        msgIndex > 0 && messages[msgIndex - 1]?.role === 'user';

                                                                    return (
                                                                        <TooltipProvider>
                                                                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-border/50 text-xs text-zinc-600 dark:text-zinc-400">
                                                                                <div className="flex items-center gap-1.5 min-w-0">
                                                                                    {/* Primary CTA: always visible & tappable on desktop and mobile */}
                                                                                    <Tooltip>
                                                                                        <TooltipTrigger asChild>
                                                                                            <span
                                                                                                tabIndex={isCtaDisabled ? 0 : undefined}
                                                                                                className="inline-flex rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/50"
                                                                                            >
                                                                                                <button
                                                                                                    type="button"
                                                                                                    onClick={() => handleCreateScriptFromMessage(msg.id, msg.content)}
                                                                                                    disabled={isCtaDisabled}
                                                                                                    aria-label={ctaTooltip}
                                                                                                    className="inline-flex size-9 sm:size-8 items-center justify-center rounded-lg border border-pink-500/20 bg-pink-600/10 text-pink-600 dark:text-pink-400 hover:bg-pink-600 hover:text-white hover:border-pink-600 active:bg-pink-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/50 focus-visible:ring-offset-1 focus-visible:ring-offset-background cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-pink-600/10 disabled:hover:text-pink-600 dark:disabled:hover:text-pink-400 disabled:hover:border-pink-500/20 shrink-0"
                                                                                                >
                                                                                                    {isCreating ? (
                                                                                                        <Loader2 className="size-4 animate-spin shrink-0" />
                                                                                                    ) : (
                                                                                                        <FilePenLine className="size-4 shrink-0" />
                                                                                                    )}
                                                                                                </button>
                                                                                            </span>
                                                                                        </TooltipTrigger>
                                                                                        <TooltipContent side="top">{ctaTooltip}</TooltipContent>
                                                                                    </Tooltip>

                                                                                    {/* Desktop/tablet inline secondary actions */}
                                                                                    <div className="hidden sm:flex items-center gap-0.5 pl-1 border-l border-border/60">
                                                                                        <Tooltip>
                                                                                            <TooltipTrigger asChild>
                                                                                                <button
                                                                                                    type="button"
                                                                                                    onClick={() => handleCopy(msg.id, msg.content)}
                                                                                                    aria-label={copiedId === msg.id ? t('copied') : t('copy')}
                                                                                                    className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-zinc-600 dark:text-zinc-400 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/40 transition-colors cursor-pointer"
                                                                                                >
                                                                                                    {copiedId === msg.id ? (
                                                                                                        <>
                                                                                                            <Check className="size-3.5 text-emerald-500" />
                                                                                                            <span className="text-emerald-600 dark:text-emerald-400">{t('copied')}</span>
                                                                                                        </>
                                                                                                    ) : (
                                                                                                        <>
                                                                                                            <Copy className="size-3.5" />
                                                                                                            <span>{t('copy')}</span>
                                                                                                        </>
                                                                                                    )}
                                                                                                </button>
                                                                                            </TooltipTrigger>
                                                                                            <TooltipContent side="top">{copiedId === msg.id ? t('copied') : t('copy')}</TooltipContent>
                                                                                        </Tooltip>

                                                                                        {canRegenerate && (
                                                                                            <Tooltip>
                                                                                                <TooltipTrigger asChild>
                                                                                                    <button
                                                                                                        type="button"
                                                                                                        onClick={() => handleRegenerate(msgIndex)}
                                                                                                        disabled={isAnyLoading}
                                                                                                        aria-label={t('regenerate')}
                                                                                                        className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-zinc-600 dark:text-zinc-400 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/40 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                                                                                    >
                                                                                                        <RotateCcw className="size-3.5" />
                                                                                                        <span className="hidden md:inline">{t('regenerate')}</span>
                                                                                                    </button>
                                                                                                </TooltipTrigger>
                                                                                                <TooltipContent side="top">{t('regenerate')}</TooltipContent>
                                                                                            </Tooltip>
                                                                                        )}

                                                                                        <Tooltip>
                                                                                            <TooltipTrigger asChild>
                                                                                                <button
                                                                                                    type="button"
                                                                                                    onClick={() => handleToggleLike(msg.id)}
                                                                                                    aria-label={t('like')}
                                                                                                    aria-pressed={Boolean(msg.liked)}
                                                                                                    className={`inline-flex size-7 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/40 cursor-pointer ${
                                                                                                        msg.liked
                                                                                                            ? 'text-pink-600 dark:text-pink-400 bg-pink-500/10'
                                                                                                            : 'text-zinc-600 dark:text-zinc-400 hover:bg-muted hover:text-foreground'
                                                                                                    }`}
                                                                                                >
                                                                                                    <ThumbsUp className="size-3.5" />
                                                                                                </button>
                                                                                            </TooltipTrigger>
                                                                                            <TooltipContent side="top">{t('like')}</TooltipContent>
                                                                                        </Tooltip>

                                                                                        <Tooltip>
                                                                                            <TooltipTrigger asChild>
                                                                                                <button
                                                                                                    type="button"
                                                                                                    onClick={() => handleToggleDislike(msg.id)}
                                                                                                    aria-label={t('dislike')}
                                                                                                    aria-pressed={Boolean(msg.disliked)}
                                                                                                    className={`inline-flex size-7 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500/40 cursor-pointer ${
                                                                                                        msg.disliked
                                                                                                            ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10'
                                                                                                            : 'text-zinc-600 dark:text-zinc-400 hover:bg-muted hover:text-foreground'
                                                                                                    }`}
                                                                                                >
                                                                                                    <ThumbsDown className="size-3.5" />
                                                                                                </button>
                                                                                            </TooltipTrigger>
                                                                                            <TooltipContent side="top">{t('dislike')}</TooltipContent>
                                                                                        </Tooltip>
                                                                                    </div>

                                                                                    {/* Mobile overflow menu for secondary actions */}
                                                                                    <div className="sm:hidden">
                                                                                        <DropdownMenu>
                                                                                            <DropdownMenuTrigger asChild>
                                                                                                <button
                                                                                                    type="button"
                                                                                                    aria-label={t('moreActionsAria')}
                                                                                                    className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-card text-zinc-600 dark:text-zinc-400 hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                                                                                                >
                                                                                                    <MoreHorizontal className="size-4" />
                                                                                                </button>
                                                                                            </DropdownMenuTrigger>
                                                                                            <DropdownMenuContent align="start" className="w-44">
                                                                                                <DropdownMenuItem onClick={() => handleCopy(msg.id, msg.content)}>
                                                                                                    {copiedId === msg.id ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                                                                                                    <span>{copiedId === msg.id ? t('copied') : t('copy')}</span>
                                                                                                </DropdownMenuItem>
                                                                                                {canRegenerate && (
                                                                                                    <DropdownMenuItem
                                                                                                        className={isAnyLoading ? 'opacity-40 pointer-events-none' : undefined}
                                                                                                        onClick={() => {
                                                                                                            if (!isAnyLoading) handleRegenerate(msgIndex);
                                                                                                        }}
                                                                                                    >
                                                                                                        <RotateCcw className="size-3.5" />
                                                                                                        <span>{t('regenerate')}</span>
                                                                                                    </DropdownMenuItem>
                                                                                                )}
                                                                                                <DropdownMenuSeparator />
                                                                                                <DropdownMenuItem onClick={() => handleToggleLike(msg.id)}>
                                                                                                    <ThumbsUp className={`size-3.5 ${msg.liked ? 'text-pink-500' : ''}`} />
                                                                                                    <span>{t('like')}</span>
                                                                                                </DropdownMenuItem>
                                                                                                <DropdownMenuItem onClick={() => handleToggleDislike(msg.id)}>
                                                                                                    <ThumbsDown className={`size-3.5 ${msg.disliked ? 'text-amber-500' : ''}`} />
                                                                                                    <span>{t('dislike')}</span>
                                                                                                </DropdownMenuItem>
                                                                                            </DropdownMenuContent>
                                                                                        </DropdownMenu>
                                                                                    </div>
                                                                                </div>

                                                                                <span className="text-[11px] text-zinc-600 dark:text-zinc-400 shrink-0 tabular-nums">
                                                                                    {formatMessageTimestamp(msg.createdAt, locale, dateLabels)}
                                                                                </span>
                                                                            </div>
                                                                        </TooltipProvider>
                                                                    );
                                                                })()}
                                                                {actionError?.msgId === msg.id && (
                                                                    <p className="text-xs text-destructive" role="alert">
                                                                        {actionError.text}
                                                                    </p>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                </article>
                                            )}
                                        </React.Fragment>
                                    );
                                })}
                                <div ref={bottomRef} />
                            </div>
                        </div>

                        {/* Sticky Bottom Input Bar */}
                        <div className="sticky bottom-0 z-20 border-t border-border/40 bg-background/95 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8">
                            <div className="mx-auto max-w-4xl">
                                {chatInputBar}
                            </div>
                        </div>
                    </>
                )}
            </div>

            {/* ── Cột phải: Bảng Công Việc (Collapsible Right Panel) ── */}
            {(embedded || isTaskBoardOpen) && (
                <aside className={embedded ? 'min-h-80 w-full shrink-0 overflow-y-auto border-t border-border/60 bg-card/30 p-4 lg:min-h-0 lg:w-[30%] lg:min-w-[300px] lg:max-w-[420px] lg:border-l lg:border-t-0' : 'hidden lg:block w-80 xl:w-96 shrink-0 border-l border-border/60 bg-card/20 p-4 overflow-y-auto'}>
                    <TaskBoard refreshTrigger={taskRefreshTrigger} />
                </aside>
            )}
        </div>
    );
}

export function ChatWorkspace({ embedded = false }: { embedded?: boolean }) {
    const t = useTranslations('ChatAgent');
    return (
        <Suspense
            fallback={
                <div className="min-h-full bg-background p-8 flex items-center justify-center text-sm text-zinc-600 dark:text-zinc-400">
                    {t('loading')}
                </div>
            }
        >
            <ChatWorkspaceInner embedded={embedded} />
        </Suspense>
    );
}

export default function ChatPage() {
    return <ChatWorkspace />;
}
