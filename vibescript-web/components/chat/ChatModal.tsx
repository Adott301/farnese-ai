'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { Bot, User, Send, X, Sparkles } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export interface ChatMessage {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    isError?: boolean;
}

export interface ChatModalProps {
    isOpen: boolean;
    onClose: () => void;
    initialPrompt?: string | null;
    onInitialPromptConsumed?: () => void;
}

export function ChatModal({
    isOpen,
    onClose,
    initialPrompt,
    onInitialPromptConsumed,
}: ChatModalProps) {
    const t = useTranslations('ChatAgent');
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [input, setInput] = useState('');
    const [isTyping, setIsTyping] = useState(false);
    const bottomRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const lastConsumedPromptRef = useRef<string | null>(null);

    const scrollToBottom = useCallback(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, []);

    useEffect(() => {
        scrollToBottom();
    }, [messages, isTyping, scrollToBottom]);

    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, onClose]);

    const sendMessage = useCallback(
        async (text: string) => {
            const trimmed = text.trim();
            if (!trimmed) return;

            const userMsg: ChatMessage = {
                id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                role: 'user',
                content: trimmed,
            };
            setMessages((prev) => [...prev, userMsg]);
            setIsTyping(true);

            try {
                const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
                const res = await fetch(`${apiBase}/api/chat/ask`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ message: trimmed }),
                });

                const data = await res.json().catch(() => null);
                if (!res.ok || !data?.reply) {
                    const errText = data?.message || t('error');
                    setMessages((prev) => [
                        ...prev,
                        {
                            id: `e_${Date.now()}`,
                            role: 'assistant',
                            content: errText,
                            isError: true,
                        },
                    ]);
                    return;
                }

                setMessages((prev) => [
                    ...prev,
                    {
                        id: `a_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                        role: 'assistant',
                        content: data.reply,
                    },
                ]);
            } catch {
                setMessages((prev) => [
                    ...prev,
                    {
                        id: `e_${Date.now()}`,
                        role: 'assistant',
                        content: t('error'),
                        isError: true,
                    },
                ]);
            } finally {
                setIsTyping(false);
                setTimeout(() => inputRef.current?.focus(), 50);
            }
        },
        [t]
    );

    useEffect(() => {
        if (!isOpen) {
            lastConsumedPromptRef.current = null;
            return;
        }
        const trimmed = initialPrompt?.trim();
        if (trimmed && lastConsumedPromptRef.current !== trimmed) {
            lastConsumedPromptRef.current = trimmed;
            onInitialPromptConsumed?.();
            void sendMessage(trimmed);
        } else {
            setTimeout(() => inputRef.current?.focus(), 50);
        }
    }, [isOpen, initialPrompt, onInitialPromptConsumed, sendMessage]);

    const handleFormSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!input.trim() || isTyping) return;
        const msg = input;
        setInput('');
        void sendMessage(msg);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (!input.trim() || isTyping) return;
            const msg = input;
            setInput('');
            void sendMessage(msg);
        }
    };

    if (!isOpen) return null;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label={t('title')}
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div className="flex flex-col w-full max-w-2xl h-[80vh] max-h-[680px] rounded-2xl border border-border bg-card text-card-foreground shadow-2xl overflow-hidden">
                {/* Header */}
                <div className="flex items-center justify-between gap-3 border-b border-border px-4 sm:px-5 py-3.5 bg-background/60">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-pink-600/15 text-pink-500 border border-pink-500/30">
                            <Sparkles className="size-4" />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-sm font-semibold truncate">{t('title')}</h2>
                            <p className="text-[11px] text-muted-foreground truncate">{t('subtitle')}</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label={t('close')}
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition cursor-pointer"
                    >
                        <X className="size-4" />
                    </button>
                </div>

                {/* Messages */}
                <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
                    {messages.length === 0 && !isTyping && (
                        <div className="flex items-start gap-3">
                            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-pink-600/15 text-pink-500 border border-pink-500/30">
                                <Bot className="size-4" />
                            </div>
                            <div className="rounded-2xl rounded-tl-sm border border-border bg-muted/50 px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed max-w-[85%]">
                                {t('welcome')}
                            </div>
                        </div>
                    )}

                    {messages.map((m) => (
                        <div
                            key={m.id}
                            className={`flex items-start gap-2.5 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                        >
                            {m.role === 'assistant' && (
                                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-pink-600/15 text-pink-500 border border-pink-500/30">
                                    <Bot className="size-4" />
                                </div>
                            )}
                            <div
                                className={`rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed max-w-[82%] ${
                                    m.role === 'user'
                                        ? 'rounded-tr-sm bg-pink-600 text-white shadow-sm whitespace-pre-wrap'
                                        : m.isError
                                            ? 'rounded-tl-sm border border-destructive/40 bg-destructive/10 text-destructive whitespace-pre-wrap'
                                            : 'rounded-tl-sm border border-border bg-muted/60 text-foreground space-y-2'
                                }`}
                            >
                                {m.role === 'user' || m.isError ? (
                                    m.content
                                ) : (
                                    <div className="prose prose-sm dark:prose-invert max-w-none space-y-2 text-foreground leading-relaxed">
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
                                                    <code className="rounded bg-background/80 px-1.5 py-0.5 font-mono text-[11px] border border-border/60">
                                                        {children}
                                                    </code>
                                                ),
                                                table: ({ children }) => (
                                                    <div className="overflow-x-auto my-2">
                                                        <table className="w-full border-collapse text-xs border border-border">{children}</table>
                                                    </div>
                                                ),
                                                th: ({ children }) => <th className="border border-border bg-background/60 px-2 py-1 text-left font-semibold">{children}</th>,
                                                td: ({ children }) => <td className="border border-border px-2 py-1">{children}</td>,
                                            }}
                                        >
                                            {m.content}
                                        </ReactMarkdown>
                                    </div>
                                )}
                            </div>
                            {m.role === 'user' && (
                                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary border border-primary/25">
                                    <User className="size-4" />
                                </div>
                            )}
                        </div>
                    ))}

                    {isTyping && (
                        <div className="flex items-start gap-2.5">
                            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-pink-600/15 text-pink-500 border border-pink-500/30">
                                <Bot className="size-4" />
                            </div>
                            <div className="rounded-2xl rounded-tl-sm border border-border bg-muted/60 px-3.5 py-2.5 text-xs text-muted-foreground flex items-center gap-2">
                                <span className="flex gap-1" aria-hidden>
                                    <span className="size-1.5 rounded-full bg-pink-500 animate-bounce [animation-delay:-0.3s]" />
                                    <span className="size-1.5 rounded-full bg-pink-500 animate-bounce [animation-delay:-0.15s]" />
                                    <span className="size-1.5 rounded-full bg-pink-500 animate-bounce" />
                                </span>
                                <span>{t('typing')}</span>
                            </div>
                        </div>
                    )}
                    <div ref={bottomRef} />
                </div>

                {/* Input bar */}
                <form
                    onSubmit={handleFormSubmit}
                    className="border-t border-border bg-background/70 p-3 sm:p-4 flex items-end gap-2"
                >
                    <textarea
                        ref={inputRef}
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder={t('placeholder')}
                        rows={1}
                        disabled={isTyping}
                        className="flex-1 resize-none rounded-xl border border-input bg-background px-3.5 py-2.5 text-xs sm:text-sm outline-none focus:border-pink-500 max-h-28 disabled:opacity-60"
                    />
                    <button
                        type="submit"
                        disabled={!input.trim() || isTyping}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-pink-600 hover:bg-pink-500 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
                    >
                        <span>{t('send')}</span>
                        <Send className="size-3.5" />
                    </button>
                </form>
            </div>
        </div>
    );
}
