export interface ChatAttachment {
    fileId?: string;
    url: string;
    mimeType?: string;
    fileName?: string;
    size?: number;
}

export interface ChatMessage {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    editHistory?: string[];
    attachmentUrl?: string;
    attachmentName?: string;
    attachments?: ChatAttachment[];
    createdAt: number;
    filterTag?: string;
    tasksUpdated?: boolean;
    thinkingTime?: number;
    isLoading?: boolean;
    isError?: boolean;
    liked?: boolean;
    disliked?: boolean;
}

export interface ChatSession {
    id: string;
    title: string;
    messages: ChatMessage[];
    createdAt: number;
    updatedAt: number;
    isPinned?: boolean;
}

export const CHAT_SESSIONS_STORAGE_KEY = 'farnese_chat_sessions_v1';
export const CURRENT_SESSION_ID_KEY = 'farnese_chat_current_session_v1';
export const LEGACY_HISTORY_STORAGE_KEY = 'farnese_chat_history_v1';
export const CHAT_PREFS_STORAGE_KEY = 'farnese_chat_prefs_v1';
export const CHAT_SESSIONS_EVENT = 'farnese-chat-sessions-updated';
export const DEFAULT_SESSION_TITLE = 'New Chat';

export const ONBOARDING_GREETING =
    'Chào bạn! Tôi là Farnese, trợ lý của bạn. Trước khi bắt đầu, tôi muốn biết:\n\n1. Tôi nên gọi bạn là gì?\n2. Bạn muốn tôi xưng hô thế nào (bạn/mình/anh/chị/sếp)?\n3. Bạn thích tôi trả lời ngắn gọn hay chi tiết?';

export function generateSessionId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `sess_${crypto.randomUUID()}`;
    }
    return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createNewChatSession(seedOnboarding = false): ChatSession {
    const now = Date.now();
    return {
        id: generateSessionId(),
        title: DEFAULT_SESSION_TITLE,
        messages: seedOnboarding
            ? [
                  {
                      id: `onboarding_${now}`,
                      role: 'assistant',
                      content: ONBOARDING_GREETING,
                      createdAt: now,
                  },
              ]
            : [],
        createdAt: now,
        updatedAt: now,
        isPinned: false,
    };
}

export function sortSessionsByUpdated(sessions: ChatSession[]): ChatSession[] {
    return [...sessions].sort((a, b) => {
        const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
        if (pinDiff !== 0) return pinDiff;
        return b.updatedAt - a.updatedAt;
    });
}

export function notifyChatSessionsChanged(source?: string): void {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(CHAT_SESSIONS_EVENT, { detail: { source } }));
    }
}

function migrateLegacyHistoryIfNeeded(): ChatSession[] {
    if (typeof window === 'undefined') return [];
    try {
        const legacyRaw = localStorage.getItem(LEGACY_HISTORY_STORAGE_KEY);
        if (!legacyRaw) return [];
        const legacyTurns = JSON.parse(legacyRaw) as Array<{
            id?: string;
            prompt?: string;
            reply?: string;
            createdAt?: number;
            filterTag?: string;
            tasksUpdated?: boolean;
            isError?: boolean;
        }>;
        if (!Array.isArray(legacyTurns) || legacyTurns.length === 0) return [];

        const messages: ChatMessage[] = [];
        let firstPrompt = '';
        for (const turn of legacyTurns) {
            if (!turn) continue;
            const ts = typeof turn.createdAt === 'number' ? turn.createdAt : Date.now();
            if (turn.prompt && turn.prompt.trim()) {
                if (!firstPrompt) firstPrompt = turn.prompt.trim();
                messages.push({
                    id: `${turn.id || ts}_u`,
                    role: 'user',
                    content: turn.prompt,
                    createdAt: ts,
                    filterTag: turn.filterTag,
                });
            }
            if (turn.reply && turn.reply.trim()) {
                messages.push({
                    id: `${turn.id || ts}_a`,
                    role: 'assistant',
                    content: turn.reply,
                    createdAt: ts,
                    tasksUpdated: turn.tasksUpdated,
                    isError: turn.isError,
                });
            }
        }
        if (messages.length === 0) return [];

        const createdAt = messages[0].createdAt;
        const updatedAt = messages[messages.length - 1].createdAt;
        return [
            {
                id: generateSessionId(),
                title: firstPrompt ? firstPrompt.slice(0, 30) : DEFAULT_SESSION_TITLE,
                messages,
                createdAt,
                updatedAt,
            },
        ];
    } catch {
        return [];
    }
}

export function loadChatState(): { sessions: ChatSession[]; currentSessionId: string } {
    if (typeof window === 'undefined') {
        return { sessions: [], currentSessionId: '' };
    }

    let sessions: ChatSession[] = [];
    try {
        const raw = localStorage.getItem(CHAT_SESSIONS_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw) as ChatSession[];
            if (Array.isArray(parsed)) {
                sessions = parsed.filter(
                    (s) => s && typeof s.id === 'string' && Array.isArray(s.messages)
                );
            }
        } else {
            sessions = migrateLegacyHistoryIfNeeded();
            if (sessions.length > 0) {
                localStorage.setItem(CHAT_SESSIONS_STORAGE_KEY, JSON.stringify(sessions));
            }
        }
    } catch {
        sessions = [];
    }

    let currentSessionId = '';
    try {
        currentSessionId = localStorage.getItem(CURRENT_SESSION_ID_KEY) || '';
    } catch {
        currentSessionId = '';
    }

    if (sessions.length === 0) {
        let hasPrefs = false;
        try {
            hasPrefs = Boolean(localStorage.getItem(CHAT_PREFS_STORAGE_KEY));
        } catch {
            hasPrefs = false;
        }
        const initial = createNewChatSession(!hasPrefs);
        sessions = [initial];
        currentSessionId = initial.id;
        saveChatState(sessions, currentSessionId, false);
    } else if (!sessions.some((s) => s.id === currentSessionId)) {
        const sorted = sortSessionsByUpdated(sessions);
        currentSessionId = sorted[0].id;
        try {
            localStorage.setItem(CURRENT_SESSION_ID_KEY, currentSessionId);
        } catch {
            // ignore
        }
    }

    return { sessions: sortSessionsByUpdated(sessions), currentSessionId };
}

export function saveChatState(
    sessions: ChatSession[],
    currentSessionId: string,
    emit = true,
    source?: string
): void {
    if (typeof window === 'undefined') return;
    try {
        const sanitized = sortSessionsByUpdated(sessions).map((s) => ({
            ...s,
            messages: s.messages.filter((m) => !m.isLoading).slice(-100),
        }));
        localStorage.setItem(CHAT_SESSIONS_STORAGE_KEY, JSON.stringify(sanitized));
        if (currentSessionId) {
            localStorage.setItem(CURRENT_SESSION_ID_KEY, currentSessionId);
        } else {
            localStorage.removeItem(CURRENT_SESSION_ID_KEY);
        }
    } catch {
        // ignore quota errors
    }
    if (emit) {
        notifyChatSessionsChanged(source);
    }
}

export function setCurrentChatSessionId(sessionId: string, emit = true): void {
    if (typeof window === 'undefined') return;
    try {
        localStorage.setItem(CURRENT_SESSION_ID_KEY, sessionId);
    } catch {
        // ignore
    }
    if (emit) {
        notifyChatSessionsChanged();
    }
}

const GUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isServerSessionId(id: string | undefined | null): boolean {
    return Boolean(id && GUID_REGEX.test(id));
}

export function renameSession(sessionId: string, newTitle: string): ChatSession[] {
    const trimmed = newTitle.trim();
    if (!trimmed) {
        return loadChatState().sessions;
    }
    const state = loadChatState();
    const updated = state.sessions.map((s) =>
        s.id === sessionId ? { ...s, title: trimmed } : s
    );
    saveChatState(updated, state.currentSessionId, true);
    return sortSessionsByUpdated(updated);
}

/**
 * Generates a clean 3–6 word chat title in the user's language while preserving diacritics.
 */
export function generateCleanChatTitle(
    rawText: string,
    fallback = DEFAULT_SESSION_TITLE,
    maxWords = 6
): string {
    const cleaned = rawText
        .replace(/[`*_~#>]+/g, ' ')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/https?:\/\/\S+/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^[.,;:!?\-–—"'“”‘’()[\]{}]+|[.,;:!?\-–—"'“”‘’()[\]{}]+$/g, '')
        .trim();

    if (!cleaned) return fallback;

    const words = cleaned.split(' ').filter(Boolean);
    const sliced = words.length > maxWords ? words.slice(0, maxWords).join(' ') : words.join(' ');
    const title = sliced.replace(/[.,;:!?]+$/, '').trim();
    if (!title) return fallback;

    // Capitalize only the first character, preserving user's language diacritics & casing
    return title.charAt(0).toUpperCase() + title.slice(1);
}

function isDefaultOrEmptyTitle(title: string | undefined): boolean {
    if (!title) return true;
    const normalized = title.trim().toLowerCase();
    return (
        !normalized ||
        normalized === DEFAULT_SESSION_TITLE.toLowerCase() ||
        normalized === 'cuộc trò chuyện mới' ||
        normalized === 'new conversation' ||
        normalized === 'neuer chat' ||
        normalized === 'nouvelle discussion'
    );
}

/**
 * Deduplicates chat sessions:
 * - Drops duplicate sessions with the same id (keeping the one with more messages / newer updatedAt)
 * - Drops redundant empty sessions (keeping the currently active empty session or at most one)
 * - Merges/keeps only the richer/newer session when two non-pinned sessions share the exact same normalized title & empty-or-identical message count
 */
export function deduplicateChatSessions(
    sessions: ChatSession[],
    activeSessionId?: string
): ChatSession[] {
    const byId = new Map<string, ChatSession>();
    for (const s of sessions) {
        if (!s || !s.id) continue;
        const existing = byId.get(s.id);
        if (
            !existing ||
            s.messages.length > existing.messages.length ||
            (s.messages.length === existing.messages.length && s.updatedAt > existing.updatedAt)
        ) {
            byId.set(s.id, s);
        }
    }

    const sorted = sortSessionsByUpdated(Array.from(byId.values()));
    const result: ChatSession[] = [];
    let keptEmpty = false;
    const seenTitleKeys = new Map<string, number>();

    for (const s of sorted) {
        const hasUserMessage = s.messages.some((m) => m.role === 'user');
        const isEmpty = s.messages.length === 0 || (!hasUserMessage && isDefaultOrEmptyTitle(s.title));

        if (isEmpty && !s.isPinned) {
            if (s.id === activeSessionId) {
                if (!keptEmpty) {
                    keptEmpty = true;
                    result.push(s);
                }
                continue;
            }
            if (!keptEmpty && !isServerSessionId(s.id)) {
                keptEmpty = true;
                result.push(s);
            }
            continue;
        }

        const normTitle = (s.title || '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (normTitle && !isDefaultOrEmptyTitle(normTitle) && !s.isPinned) {
            const firstUser = s.messages.find((m) => m.role === 'user')?.content.trim().toLowerCase() || '';
            const dedupeKey = `${normTitle}::${firstUser.slice(0, 80)}`;
            const existingIdx = seenTitleKeys.get(dedupeKey);
            if (existingIdx !== undefined) {
                const existing = result[existingIdx];
                if (s.id === activeSessionId || s.messages.length > existing.messages.length) {
                    result[existingIdx] = s;
                }
                continue;
            }
            seenTitleKeys.set(dedupeKey, result.length);
        }

        result.push(s);
    }

    return sortSessionsByUpdated(result);
}

export type DateBucket = 'today' | 'yesterday' | 'previous7Days' | 'older';

export function getDateBucket(timestamp: number, now = new Date()): DateBucket {
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
    const startOf7Days = startOfToday - 7 * 24 * 60 * 60 * 1000;

    if (timestamp >= startOfToday) return 'today';
    if (timestamp >= startOfYesterday) return 'yesterday';
    if (timestamp >= startOf7Days) return 'previous7Days';
    return 'older';
}

export function groupChatSessionsByDate(
    sessions: ChatSession[],
    now = new Date()
): Record<DateBucket, ChatSession[]> {
    const groups: Record<DateBucket, ChatSession[]> = {
        today: [],
        yesterday: [],
        previous7Days: [],
        older: [],
    };
    for (const s of sessions) {
        const bucket = getDateBucket(s.updatedAt || s.createdAt || now.getTime(), now);
        groups[bucket].push(s);
    }
    return groups;
}

export function getMessageDateKey(timestamp: number): string {
    const d = new Date(timestamp);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatMessageDateLabel(
    timestamp: number,
    locale: string,
    labels: { today: string; yesterday: string }
): string {
    const bucket = getDateBucket(timestamp);
    if (bucket === 'today') return labels.today;
    if (bucket === 'yesterday') return labels.yesterday;
    try {
        return new Date(timestamp).toLocaleDateString(locale, {
            month: 'short',
            day: 'numeric',
            year: new Date(timestamp).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
        });
    } catch {
        return new Date(timestamp).toLocaleDateString();
    }
}

export function formatMessageTimestamp(
    timestamp: number,
    locale: string,
    labels: { today: string; yesterday: string }
): string {
    const dateLabel = formatMessageDateLabel(timestamp, locale, labels);
    let timeStr = '';
    try {
        timeStr = new Date(timestamp).toLocaleTimeString(locale, {
            hour: '2-digit',
            minute: '2-digit',
        });
    } catch {
        timeStr = new Date(timestamp).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
        });
    }
    return `${dateLabel} ${timeStr}`;
}


export function togglePinSession(sessionId: string): ChatSession[] {
    const state = loadChatState();
    const updated = state.sessions.map((s) =>
        s.id === sessionId ? { ...s, isPinned: !s.isPinned } : s
    );
    saveChatState(updated, state.currentSessionId, true);
    return sortSessionsByUpdated(updated);
}

const TRAILING_STUDIO_CTA_PATTERNS: RegExp[] = [
    // Vietnamese: instructions to click pen icon / create script button / action button -> Studio
    /(bấm|nhấn|chọn|dùng|click).{0,80}(biểu tượng cây bút|biểu tượng bút|cây bút|nút tạo kịch bản|tạo kịch bản|nút hành động).{0,100}studio/i,
    /^hãy\s+(bấm|nhấn|dùng|chọn).{0,80}(tạo kịch bản|studio|cây bút|bên dưới)/i,
    // English: instructions to click the pen icon / Create script button -> Studio
    /(click|tap|press|hit|use).{0,60}(pen icon|edit icon|pencil icon|create script|action button).{0,100}studio/i,
    /(click|tap|press|hit).{0,40}(pen|pencil)\s+icon.{0,40}(below|under)/i,
];

/**
 * Cleans Markdown formatting and removes trailing UI CTA instructions (e.g. "click the pen icon below...")
 * before prefilling an assistant reply into the Studio script textarea.
 * Does NOT alter the message stored or rendered in chat history.
 */
export function sanitizeScriptPrefill(rawText: string): string {
    if (!rawText) return '';

    let text = rawText.replace(/\r\n?/g, '\n').trim();
    if (!text) return '';

    const lines = text.split('\n').map((rawLine) => {
        let line = rawLine;

        // Convert Markdown bullet markers at line start to clean bullets before stripping *
        line = line.replace(/^(\s*)[-*+]\s+/, '$1• ');

        // Remove Markdown heading prefixes and blockquote prefixes
        line = line.replace(/^#{1,6}\s+/, '');
        line = line.replace(/^>\s?/, '');

        // Unwrap Markdown links [label](url) -> label
        line = line.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1');

        // Remove inline code backticks and fenced code block markers
        if (/^\s*```/.test(line)) {
            return '';
        }
        line = line.replace(/`([^`]*)`/g, '$1');

        // Strip bold/italic emphasis markers (**text**, __text__, *text*)
        line = line.replace(/\*\*([^*]+)\*\*/g, '$1');
        line = line.replace(/__([^_]+)__/g, '$1');
        line = line.replace(/\*([^*\n]+)\*/g, '$1');
        line = line.replace(/\*\*|__/g, '');
        line = line.replace(/\*+/g, '');

        return line.replace(/[ \t]+$/g, '');
    });

    // Drop trailing blank lines before inspecting closing CTA line(s)
    while (lines.length > 0 && !lines[lines.length - 1].trim()) {
        lines.pop();
    }

    // Remove up to 2 trailing closing UI CTA lines if they clearly match button/icon-to-Studio instructions
    for (let i = 0; i < 2 && lines.length > 0; i++) {
        const last = lines[lines.length - 1].trim();
        if (!last) {
            lines.pop();
            continue;
        }
        const isTrailingCta = TRAILING_STUDIO_CTA_PATTERNS.some((re) => re.test(last));
        if (isTrailingCta) {
            lines.pop();
            while (lines.length > 0 && !lines[lines.length - 1].trim()) {
                lines.pop();
            }
            continue;
        }
        break;
    }

    text = lines
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    return text;
}
