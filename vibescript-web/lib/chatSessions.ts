export interface ChatMessage {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    createdAt: number;
    filterTag?: string;
    tasksUpdated?: boolean;
    isLoading?: boolean;
    isError?: boolean;
    liked?: boolean;
}

export interface ChatSession {
    id: string;
    title: string;
    messages: ChatMessage[];
    createdAt: number;
    updatedAt: number;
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
    };
}

export function sortSessionsByUpdated(sessions: ChatSession[]): ChatSession[] {
    return [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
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
