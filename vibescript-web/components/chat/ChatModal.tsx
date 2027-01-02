'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import { Bot, User, Send, X, Sparkles, AlertTriangle, Crown, Paperclip, FileText, Loader2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useCredits } from '@/ui/CreditContext';
import { readApiErrorWithCreditCheck } from '@/lib/creditErrors';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';
import type { ChatAttachment } from '@/lib/chatSessions';

const MAX_MODAL_ATTACHMENTS = 3;
const MAX_MODAL_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.txt'];
const ALLOWED_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf', 'text/plain'];

export interface ChatMessage {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    attachments?: ChatAttachment[];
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
    const tSidebar = useTranslations('Sidebar');
    const params = useParams();
    const locale = (params?.locale as string) || 'vi';
    const { data: session } = useSession();
    const token =
        session?.accessToken ||
        (session as { token?: string } | null)?.token ||
        (session?.user as { accessToken?: string; token?: string } | undefined)?.accessToken ||
        (session?.user as { accessToken?: string; token?: string } | undefined)?.token;
    const { credits, refreshCredits, notifyInsufficientCredits } = useCredits();
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [input, setInput] = useState('');
    const [isTyping, setIsTyping] = useState(false);
    const [insufficientError, setInsufficientError] = useState<string | null>(null);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [isUploadingFile, setIsUploadingFile] = useState(false);
    const [pendingAttachments, setPendingAttachments] = useState<Array<{
        id: string;
        fileName: string;
        size: number;
        previewUrl?: string;
        isImage: boolean;
        status: 'uploading' | 'ready';
        uploaded?: ChatAttachment;
    }>>([]);
    const bottomRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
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

    const clearPendingAttachments = useCallback(() => {
        setPendingAttachments((prev) => {
            for (const item of prev) {
                if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
            }
            return [];
        });
        setUploadError(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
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

        const remaining = MAX_MODAL_ATTACHMENTS - pendingAttachments.length;
        if (remaining <= 0 || files.length > remaining) {
            setUploadError(t('uploadMaxCountError', { max: MAX_MODAL_ATTACHMENTS }));
            return;
        }

        const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
        setUploadError(null);
        setIsUploadingFile(true);
        try {
            for (const file of files) {
                const ext = file.name.includes('.') ? `.${file.name.split('.').pop()?.toLowerCase()}` : '';
                if (!ALLOWED_EXTS.includes(ext) || (file.type && file.type !== 'application/octet-stream' && !ALLOWED_MIMES.includes(file.type.toLowerCase()))) {
                    setUploadError(t('uploadTypeError'));
                    continue;
                }
                if (file.size > MAX_MODAL_UPLOAD_BYTES) {
                    setUploadError(t('uploadSizeError'));
                    continue;
                }

                const isImage = file.type.startsWith('image/') || ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext);
                const previewUrl = isImage ? URL.createObjectURL(file) : undefined;
                const tempId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

                setPendingAttachments((prev) => [
                    ...prev,
                    { id: tempId, fileName: file.name, size: file.size, previewUrl, isImage, status: 'uploading' },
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
                        setInsufficientError(errMsg);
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

    const sendMessage = useCallback(
        async (text: string, attachmentsToSend?: ChatAttachment[]) => {
            const trimmed = text.trim();
            const safeAttachments = Array.isArray(attachmentsToSend) ? attachmentsToSend.slice(0, MAX_MODAL_ATTACHMENTS) : [];
            if (!trimmed && safeAttachments.length === 0) return;
            if (credits === 0) {
                const msg =
                    locale === 'vi'
                        ? 'Bạn đã hết credit. Vui lòng nâng cấp để tiếp tục trò chuyện.'
                        : 'You are out of credits. Please upgrade to continue chatting.';
                setInsufficientError(msg);
                notifyInsufficientCredits(msg);
                return;
            }

            const userMsg: ChatMessage = {
                id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                role: 'user',
                content: trimmed,
                attachments: safeAttachments.length > 0 ? safeAttachments : undefined,
            };
            setMessages((prev) => [...prev, userMsg]);
            setIsTyping(true);
            setInsufficientError(null);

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
                        attachments:
                            safeAttachments.length > 0
                                ? safeAttachments.map((a) => ({
                                      fileId: a.fileId,
                                      url: a.url,
                                      mimeType: a.mimeType,
                                      fileName: a.fileName,
                                  }))
                                : undefined,
                    }),
                });

                if (!res.ok) {
                    const errText = await readApiErrorWithCreditCheck(res, t('error'), notifyInsufficientCredits);
                    if (res.status === 402 || /credit|hết lượt/i.test(errText)) {
                        setInsufficientError(errText);
                    }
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

                const data = await res.json().catch(() => null);
                if (!data?.reply) {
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
                void refreshCredits();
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
        [t, token, credits, locale, notifyInsufficientCredits, refreshCredits]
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

    const submitCurrent = () => {
        const ready = pendingAttachments.filter((a) => a.status === 'ready' && a.uploaded).map((a) => a.uploaded!);
        if ((!input.trim() && ready.length === 0) || isTyping || isUploadingFile) return;
        const msg = input;
        setInput('');
        clearPendingAttachments();
        void sendMessage(msg, ready);
    };

    const handleFormSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        submitCurrent();
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submitCurrent();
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
                                    <div className="space-y-2">
                                        {m.role === 'user' && m.attachments && m.attachments.length > 0 && (
                                            <div className="flex flex-wrap justify-end gap-1.5">
                                                {m.attachments.map((att, idx) => {
                                                    const isImg =
                                                        att.mimeType?.startsWith('image/') ||
                                                        /\.(png|jpe?g|webp|gif)(\?|$)/i.test(att.url);
                                                    return isImg ? (
                                                        <a
                                                            key={`${att.fileId || att.url}_${idx}`}
                                                            href={att.url}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="block rounded-lg overflow-hidden border border-white/25 max-w-[160px]"
                                                        >
                                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                                            <img
                                                                src={att.url}
                                                                alt={att.fileName || t('attachmentFallback')}
                                                                className="w-full h-auto max-h-32 object-cover"
                                                            />
                                                        </a>
                                                    ) : (
                                                        <a
                                                            key={`${att.fileId || att.url}_${idx}`}
                                                            href={att.url}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2 py-1 text-[11px] font-medium text-white hover:bg-white/25 transition"
                                                        >
                                                            <FileText className="size-3 shrink-0" />
                                                            <span className="truncate max-w-[140px]">
                                                                {att.fileName || t('attachmentFallback')}
                                                            </span>
                                                        </a>
                                                    );
                                                })}
                                            </div>
                                        )}
                                        {m.content && <div>{m.content}</div>}
                                    </div>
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
                {(credits === 0 || insufficientError) && (
                    <div className="mx-3 sm:mx-4 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                        <div className="flex items-center gap-2 min-w-0">
                            <AlertTriangle className="size-4 shrink-0" />
                            <span>
                                {insufficientError ||
                                    (locale === 'vi'
                                        ? 'Bạn đã hết credit. Vui lòng nâng cấp để tiếp tục trò chuyện.'
                                        : 'You are out of credits. Please upgrade to continue chatting.')}
                            </span>
                        </div>
                        <Link
                            href={`/${locale}/#pricing`}
                            onClick={onClose}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-pink-500 px-3 py-1 text-xs font-bold text-white shadow-xs hover:brightness-110 transition shrink-0"
                        >
                            <Crown className="size-3.5" />
                            <span>{tSidebar('upgrade')}</span>
                        </Link>
                    </div>
                )}
                {pendingAttachments.length > 0 && (
                    <div className="mx-3 sm:mx-4 mb-2 flex flex-wrap gap-2">
                        {pendingAttachments.map((att) => (
                            <div
                                key={att.id}
                                className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-2 py-1 max-w-[220px]"
                            >
                                {att.isImage && att.previewUrl ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                        src={att.previewUrl}
                                        alt={att.fileName}
                                        className="size-7 rounded-md object-cover border border-border shrink-0"
                                    />
                                ) : (
                                    <div className="flex size-7 items-center justify-center rounded-md bg-pink-500/10 text-pink-500 shrink-0">
                                        {att.status === 'uploading' ? (
                                            <Loader2 className="size-3.5 animate-spin" />
                                        ) : (
                                            <FileText className="size-3.5" />
                                        )}
                                    </div>
                                )}
                                <div className="min-w-0 flex-1">
                                    <p className="text-[11px] font-medium truncate">{att.fileName}</p>
                                    <p className="text-[10px] text-zinc-600 dark:text-zinc-400">
                                        {att.status === 'uploading' ? t('uploadingAttachment') : `${Math.max(1, Math.round(att.size / 1024))} KB`}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => removePendingAttachment(att.id)}
                                    aria-label={t('removeAttachmentAria')}
                                    className="rounded-full p-0.5 text-zinc-600 dark:text-zinc-400 hover:text-foreground hover:bg-muted cursor-pointer"
                                >
                                    <X className="size-3" />
                                </button>
                            </div>
                        ))}
                    </div>
                )}
                {uploadError && (
                    <p className="mx-3 sm:mx-4 mb-2 text-xs text-destructive">{uploadError}</p>
                )}
                <form
                    onSubmit={handleFormSubmit}
                    className="border-t border-border bg-background/70 p-3 sm:p-4 flex items-end gap-2"
                >
                    <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,.png,.jpg,.jpeg,.webp,.gif,.pdf,.txt"
                        onChange={(e) => void handleFileSelect(e)}
                        className="hidden"
                    />
                    <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isTyping || isUploadingFile || credits === 0 || Boolean(insufficientError)}
                        aria-label={t('attachFileAria')}
                        title={t('attachFileTooltip')}
                        className="inline-flex items-center justify-center size-10 rounded-xl text-zinc-600 dark:text-zinc-400 hover:text-foreground hover:bg-muted transition disabled:opacity-50 cursor-pointer shrink-0"
                    >
                        <Paperclip className="size-4" />
                    </button>
                    <textarea
                        ref={inputRef}
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder={t('placeholder')}
                        rows={1}
                        disabled={isTyping || credits === 0 || Boolean(insufficientError)}
                        className="flex-1 resize-none rounded-xl border border-input bg-background px-3.5 py-2.5 text-xs sm:text-sm outline-none focus:border-pink-500 max-h-28 disabled:opacity-60"
                    />
                    <button
                        type="submit"
                        disabled={
                            (!input.trim() && !pendingAttachments.some((a) => a.status === 'ready' && a.uploaded)) ||
                            isTyping ||
                            isUploadingFile ||
                            credits === 0 ||
                            Boolean(insufficientError)
                        }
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
