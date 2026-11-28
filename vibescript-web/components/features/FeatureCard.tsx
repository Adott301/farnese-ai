'use client';

import { useState, useRef } from 'react';
import Link from 'next/link';
import { ArrowRight, AudioWaveform, Bell, Check, Loader2 } from 'lucide-react';
import { useParams } from 'next/navigation';
import type { Feature } from '@/data/features';

const tagColorMap = {
    primary:   'text-primary bg-primary shadow-[0_0_8px_currentColor]',
    secondary: 'text-tag-violet bg-tag-violet shadow-[0_0_8px_currentColor]',
    tertiary:  'text-tertiary bg-tertiary shadow-[0_0_8px_currentColor]',
};

/* ── Notify me localStorage helper ─────────────────────────── */
const NOTIFY_KEY = (id: string) => `vibescript_notify_${id}`;

function getNotifyEmails(featureId: string): string[] {
    try {
        return JSON.parse(localStorage.getItem(NOTIFY_KEY(featureId)) ?? '[]');
    } catch {
        return [];
    }
}

function saveNotifyEmail(featureId: string, email: string) {
    // TODO: Kết nối email service khi có backend endpoint cho việc này
    const emails = getNotifyEmails(featureId);
    if (!emails.includes(email)) emails.push(email);
    localStorage.setItem(NOTIFY_KEY(featureId), JSON.stringify(emails));
}

function isAlreadyRegistered(featureId: string): boolean {
    return getNotifyEmails(featureId).length > 0;
}

/* ── Notify Me inline form component ───────────────────────── */
function NotifyMeForm({ featureId }: { featureId: string }) {
    const [open,      setOpen]      = useState(false);
    const [email,     setEmail]     = useState('');
    const [submitted, setSubmitted] = useState(() => isAlreadyRegistered(featureId));
    const [loading,   setLoading]   = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    function handleToggle() {
        if (submitted) return;
        setOpen(o => {
            if (!o) setTimeout(() => inputRef.current?.focus(), 50);
            return !o;
        });
    }

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;

        setLoading(true);
        // Giả lập delay nhỏ để UX tự nhiên
        await new Promise(r => setTimeout(r, 400));
        saveNotifyEmail(featureId, email.trim());
        setSubmitted(true);
        setLoading(false);
        setOpen(false);
    }

    if (submitted) {
        return (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full
                bg-primary/15 border border-primary/30 text-primary text-label-badge tracking-tight">
                <Check className="size-3" />
                Đã đăng ký!
            </span>
        );
    }

    return (
        <div className="flex flex-col gap-2">
            {/* Trigger button */}
            {!open && (
                <button
                    type="button"
                    onClick={handleToggle}
                    className="text-body-sm text-on-surface-variant/70 hover:text-on-surface
                        flex items-center gap-1 transition-colors cursor-pointer select-text"
                >
                    <Bell className="size-3.5" />
                    Notify me <ArrowRight size={14} />
                </button>
            )}

            {/* Inline email form — animates in */}
            {open && (
                <form
                    onSubmit={handleSubmit}
                    className="flex gap-1.5"
                    onBlur={e => {
                        // Đóng form nếu blur ra ngoài form
                        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                            if (!email) setOpen(false);
                        }
                    }}
                >
                    <input
                        ref={inputRef}
                        type="email"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        placeholder="email@bạn.com"
                        required
                        className="flex-1 min-w-0 rounded-lg border border-outline-variant/50 bg-surface-container
                            px-2.5 py-1.5 text-xs text-on-surface placeholder:text-on-surface-variant/50
                            outline-none focus:border-primary/60 focus:ring-1 focus:ring-primary/30 transition"
                    />
                    <button
                        type="submit"
                        disabled={loading}
                        className="shrink-0 rounded-lg bg-primary/90 px-2.5 py-1.5 text-[11px] font-medium
                            text-primary-foreground hover:bg-primary transition disabled:opacity-60"
                    >
                        {loading ? <Loader2 className="size-3 animate-spin" /> : 'OK'}
                    </button>
                </form>
            )}
        </div>
    );
}

/* ── Main FeatureCard ───────────────────────────────────────── */
export function FeatureCard({ feature }: { feature: Feature }) {
    const isLive   = feature.status === 'live';
    const params   = useParams();
    const locale   = (params?.locale as string) || 'vi';
    // Per-feature href from data/features.ts — lyric-to-story → /generator, radio-script → /generator/radio
    const dynamicHref = feature.href ? `/${locale}${feature.href}` : '#';

    return (
        <div
            className={`
        group flex flex-col justify-between bg-card p-8 rounded-xl
        shadow-lg border border-border relative overflow-hidden
        transition-all duration-200 ease-out
        ${isLive
                    ? 'cursor-pointer hover:-translate-y-1 hover:bg-surface-container hover:border-[#ec4899]/40 hover:shadow-[0_16px_32px_-8px_rgba(236,72,153,0.25),0_0_24px_rgba(139,92,246,0.2)]'
                    : 'opacity-75'}
      `}
        >
            <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full blur-2xl pointer-events-none group-hover:bg-primary/10 transition-all" />

            <div>
                <div className="flex items-center gap-space-xs flex-wrap">
                    {feature.tags.map((tag) => (
                        <span
                            key={tag.label}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-highest
                text-label-badge uppercase tracking-wider"
                        >
                            <span className={`w-1.5 h-1.5 rounded-full ${tagColorMap[tag.color]}`} />
                            <span className={tagColorMap[tag.color].split(' ')[0]}>{tag.label}</span>
                        </span>
                    ))}
                    {isLive && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/20 text-primary border border-primary/40 text-label-badge uppercase tracking-wider">
                            <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                            LIVE NOW
                        </span>
                    )}
                </div>

                <h3 className="text-headline-md text-on-surface tracking-tight mt-5 mb-2.5 group-hover:text-primary transition-colors">
                    {feature.title}
                </h3>
                <p className="text-body-md text-on-surface-variant leading-relaxed mb-6">
                    {feature.description}
                </p>

                {isLive && (
                    <div className="p-3.5 bg-surface-container-lowest rounded-lg mb-6 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <AudioWaveform className="text-primary" size={18} />
                            <span className="text-code-meta text-on-surface">Verse 01: Minor Chord Strum</span>
                        </div>
                        <span className="text-code-meta text-tertiary">01:42</span>
                    </div>
                )}
            </div>

            <div className="flex items-center justify-between pt-4 mt-auto">
                {isLive ? (
                    <>
                        <Link
                            href={dynamicHref}
                            aria-label={`Try ${feature.title}`}
                            className="inline-flex items-center justify-center px-5 py-1.5 rounded-full
    bg-gradient-to-r from-primary to-secondary text-on-primary text-label-badge
    font-semibold tracking-tight shadow-[0_0_16px_rgba(236,72,153,0.4)]
    hover:scale-[1.03] hover:brightness-110 hover:shadow-[0_0_24px_rgba(236,72,153,0.7)]
    transition-all duration-200"
                        >
                            Try it now
                        </Link>
                        <Link
                            href={dynamicHref}
                            aria-label={`Learn more about ${feature.title}`}
                            className="text-body-sm text-on-surface-variant hover:text-on-surface flex items-center gap-1 transition-colors"
                        >
                            Learn more <ArrowRight size={14} />
                        </Link>
                    </>
                ) : (
                    <>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container-highest/60
              border border-outline-variant/40 text-on-surface-variant/70 text-label-badge tracking-tight
              cursor-not-allowed select-none">
                            <span className="w-1.5 h-1.5 rounded-full bg-outline-variant" />
                            Coming Soon
                        </span>

                        {/* ── Notify Me — inline email form ── */}
                        <NotifyMeForm featureId={feature.id} />
                    </>
                )}
            </div>
        </div>
    );
}