'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import {
    CheckCircle2,
    Circle,
    Clock,
    Plus,
    Trash2,
    Calendar,
    RefreshCw,
    Kanban,
} from 'lucide-react';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';

export type TaskStatus = 'Todo' | 'InProgress' | 'Done';

export interface ProjectTaskItem {
    id: string;
    title: string;
    status: TaskStatus;
    createdAt: string;
    dueDate?: string | null;
}

export interface TaskBoardProps {
    refreshTrigger?: number;
}

export function TaskBoard({ refreshTrigger = 0 }: TaskBoardProps) {
    const t = useTranslations('TaskBoard');
    const { data: session, status: authStatus } = useSession();
    const token =
        session?.accessToken ||
        (session as { token?: string } | null)?.token ||
        (session?.user as { accessToken?: string; token?: string } | undefined)?.accessToken ||
        (session?.user as { accessToken?: string; token?: string } | undefined)?.token;

    const [tasks, setTasks] = useState<ProjectTaskItem[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [isAdding, setIsAdding] = useState(false);
    const [newTitle, setNewTitle] = useState('');
    const [newDueDate, setNewDueDate] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';

    const fetchTasks = useCallback(async () => {
        if (!token) {
            setTasks([]);
            return;
        }
        setIsLoading(true);
        setError(null);
        try {
            const res = await fetch(`${apiBase}/api/tasks`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (handleUnauthorized401(res.status)) return;
            if (!res.ok) {
                throw new Error(`HTTP ${res.status}`);
            }
            const data = (await res.json()) as ProjectTaskItem[];
            if (Array.isArray(data)) {
                setTasks(data);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : t('loadError'));
        } finally {
            setIsLoading(false);
        }
    }, [apiBase, token, t]);

    useEffect(() => {
        if (authStatus === 'loading') return;
        const timer = setTimeout(() => {
            void fetchTasks();
        }, 0);
        return () => clearTimeout(timer);
    }, [authStatus, fetchTasks, refreshTrigger]);

    const handleCreateTask = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!token || !newTitle.trim() || isSubmitting) return;

        setIsSubmitting(true);
        setError(null);
        try {
            const res = await fetch(`${apiBase}/api/tasks`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    title: newTitle.trim(),
                    dueDate: newDueDate ? new Date(newDueDate).toISOString() : null,
                }),
            });
            if (handleUnauthorized401(res.status)) return;
            if (!res.ok) {
                throw new Error(`HTTP ${res.status}`);
            }
            const created = (await res.json()) as ProjectTaskItem;
            setTasks((prev) => [created, ...prev]);
            setNewTitle('');
            setNewDueDate('');
            setIsAdding(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : t('createError'));
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleStatusChange = async (taskId: string, nextStatus: TaskStatus) => {
        if (!token) return;
        setTasks((prev) =>
            prev.map((item) => (item.id === taskId ? { ...item, status: nextStatus } : item))
        );
        try {
            const res = await fetch(`${apiBase}/api/tasks/${taskId}/status`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ status: nextStatus }),
            });
            if (handleUnauthorized401(res.status)) return;
            if (!res.ok) {
                void fetchTasks();
            }
        } catch {
            void fetchTasks();
        }
    };

    const handleDeleteTask = async (taskId: string) => {
        if (!token) return;
        setTasks((prev) => prev.filter((item) => item.id !== taskId));
        try {
            const res = await fetch(`${apiBase}/api/tasks/${taskId}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` },
            });
            if (handleUnauthorized401(res.status)) return;
        } catch {
            void fetchTasks();
        }
    };

    const cycleStatus = (current: TaskStatus): TaskStatus => {
        if (current === 'Todo') return 'InProgress';
        if (current === 'InProgress') return 'Done';
        return 'Todo';
    };

    const statusBadge = (status: TaskStatus) => {
        if (status === 'Done') {
            return {
                label: t('done'),
                cls: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
                Icon: CheckCircle2,
            };
        }
        if (status === 'InProgress') {
            return {
                label: t('inProgress'),
                cls: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
                Icon: Clock,
            };
        }
        return {
            label: t('todo'),
            cls: 'bg-muted text-muted-foreground border-border',
            Icon: Circle,
        };
    };

    return (
        <aside className="rounded-2xl border border-border bg-card shadow-sm flex flex-col overflow-hidden h-fit lg:sticky lg:top-6">
            {/* Header */}
            <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3.5 bg-muted/30">
                <div className="flex items-center gap-2 min-w-0">
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-pink-600/15 text-pink-500 border border-pink-500/30">
                        <Kanban className="size-4" />
                    </div>
                    <div className="min-w-0">
                        <h2 className="text-sm font-semibold truncate">{t('title')}</h2>
                        <p className="text-[11px] text-muted-foreground truncate">{t('subtitle')}</p>
                    </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                    {token && (
                        <>
                            <button
                                type="button"
                                onClick={() => void fetchTasks()}
                                disabled={isLoading}
                                title={t('refresh')}
                                aria-label={t('refresh')}
                                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition cursor-pointer disabled:opacity-50"
                            >
                                <RefreshCw className={`size-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsAdding((v) => !v)}
                                className="inline-flex items-center gap-1 rounded-lg bg-pink-600 hover:bg-pink-500 px-2.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                            >
                                <Plus className="size-3.5" />
                                <span>{t('addTask')}</span>
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* Inline Add Task Form */}
            {isAdding && token && (
                <form
                    onSubmit={handleCreateTask}
                    className="border-b border-border bg-background/60 p-3.5 space-y-2.5"
                >
                    <input
                        type="text"
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        placeholder={t('titlePlaceholder')}
                        autoFocus
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs sm:text-sm outline-none focus:border-pink-500"
                    />
                    <div className="flex items-center justify-between gap-2">
                        <input
                            type="date"
                            value={newDueDate}
                            onChange={(e) => setNewDueDate(e.target.value)}
                            className="rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-muted-foreground outline-none focus:border-pink-500"
                        />
                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setIsAdding(false)}
                                className="rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-muted transition cursor-pointer"
                            >
                                {t('cancel')}
                            </button>
                            <button
                                type="submit"
                                disabled={!newTitle.trim() || isSubmitting}
                                className="rounded-lg bg-pink-600 hover:bg-pink-500 px-3 py-1.5 text-xs font-semibold text-white transition disabled:opacity-50 cursor-pointer"
                            >
                                {t('save')}
                            </button>
                        </div>
                    </div>
                </form>
            )}

            {/* Body */}
            <div className="p-3.5 space-y-2.5 max-h-[65vh] overflow-y-auto">
                {error && (
                    <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                        {error}
                    </div>
                )}

                {!token ? (
                    <p className="text-xs text-muted-foreground text-center py-6 px-2">
                        {t('signInHint')}
                    </p>
                ) : tasks.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-6 px-2">
                        {t('empty')}
                    </p>
                ) : (
                    tasks.map((task) => {
                        const badge = statusBadge(task.status);
                        const StatusIcon = badge.Icon;
                        return (
                            <div
                                key={task.id}
                                className="group rounded-xl border border-border bg-background/60 hover:bg-muted/40 p-3 space-y-2 transition"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            void handleStatusChange(
                                                task.id,
                                                task.status === 'Done' ? 'Todo' : 'Done'
                                            )
                                        }
                                        className="flex items-start gap-2 text-left min-w-0 flex-1 cursor-pointer"
                                    >
                                        <StatusIcon
                                            className={`size-4 shrink-0 mt-0.5 ${
                                                task.status === 'Done'
                                                    ? 'text-emerald-500'
                                                    : task.status === 'InProgress'
                                                        ? 'text-amber-500'
                                                        : 'text-muted-foreground'
                                            }`}
                                        />
                                        <span
                                            className={`text-xs sm:text-sm font-medium break-words ${
                                                task.status === 'Done'
                                                    ? 'line-through text-muted-foreground'
                                                    : 'text-foreground'
                                            }`}
                                        >
                                            {task.title}
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => void handleDeleteTask(task.id)}
                                        className="opacity-0 group-hover:opacity-100 rounded p-1 text-muted-foreground hover:text-destructive transition cursor-pointer shrink-0"
                                        aria-label={t('deleteTaskAria')}
                                    >
                                        <Trash2 className="size-3.5" />
                                    </button>
                                </div>

                                <div className="flex items-center justify-between gap-2 pl-6">
                                    <button
                                        type="button"
                                        onClick={() => void handleStatusChange(task.id, cycleStatus(task.status))}
                                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer ${badge.cls}`}
                                    >
                                        {badge.label}
                                    </button>
                                    {task.dueDate && (
                                        <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                                            <Calendar className="size-3" />
                                            {new Date(task.dueDate).toLocaleDateString()}
                                        </span>
                                    )}
                                </div>
                            </div>
                        );
                    })
                )}
            </div>
        </aside>
    );
}
