'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useSession, signOut } from 'next-auth/react';
import { User, Globe, Share2, Check, ArrowRight, Loader2, AlertCircle, Sparkles, CheckCircle2 } from 'lucide-react';

const REFERRAL_SOURCES = [
    { id: 'TikTok', label: 'TikTok' },
    { id: 'Facebook', label: 'Facebook' },
    { id: 'Google', label: 'Google / Tìm kiếm' },
    { id: 'Người quen', label: 'Bạn bè / Người quen' },
    { id: 'Khác', label: 'Nguồn khác' },
];

const LANGUAGES = [
    { code: 'vi', label: 'Tiếng Việt (Mặc định)' },
    { code: 'en', label: 'English' },
    { code: 'zh', label: '中文 (Chinese)' },
    { code: 'ja', label: '日本語 (Japanese)' },
    { code: 'ko', label: '한국어 (Korean)' },
    { code: 'fr', label: 'Français' },
    { code: 'de', label: 'Deutsch' },
    { code: 'es', label: 'Español' },
    { code: 'pt', label: 'Português' },
    { code: 'ru', label: 'Русский' },
];

export default function OnboardingInfoPage() {
    const router = useRouter();
    const params = useParams();
    const locale = (params?.locale as string) || 'vi';
    const { data: session, update: updateSession } = useSession();

    const [fullName, setFullName] = useState('');
    const [preferredLanguage, setPreferredLanguage] = useState(locale || 'vi');
    const [referralSource, setReferralSource] = useState('TikTok');
    const [isAdult, setIsAdult] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const isFormComplete = Boolean(
        fullName.trim() && preferredLanguage && referralSource && isAdult
    );

    // Điền sẵn tên từ session nếu có
    useEffect(() => {
        if (session?.user?.name && !fullName) {
            setFullName(session.user.name);
        }
    }, [session, fullName]);

    const handleSaveInfo = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!fullName.trim() || !preferredLanguage || !referralSource || !isAdult) {
            setError(
                !fullName.trim()
                    ? 'Vui lòng nhập tên của bạn.'
                    : !preferredLanguage
                    ? 'Vui lòng chọn ngôn ngữ.'
                    : !referralSource
                    ? 'Vui lòng chọn nguồn bạn biết đến FARNESE.AI.'
                    : 'Vui lòng xác nhận bạn đã đủ 18 tuổi.'
            );
            return;
        }

        setIsLoading(true);
        setError(null);

        try {
            const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
            const token = session?.accessToken;

            const res = await fetch(`${backendUrl}/api/auth/survey-info`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                    fullName: fullName.trim(),
                    preferredLanguage,
                    referralSource,
                }),
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => null);
                throw new Error(errData?.message || 'Không thể lưu thông tin. Vui lòng thử lại.');
            }

            // Cập nhật session client
            if (session?.user) {
                session.user.surveyCompleted = true;
                if (fullName.trim()) session.user.name = fullName.trim();
                session.user.preferredLanguage = preferredLanguage;
                session.user.referralSource = referralSource;
                await updateSession();
            }

            // Hoàn thành bước 2 -> Chuyển sang bước 3: Nhu cầu sử dụng (UseCase)
            router.push(`/${locale}/onboarding/usecase`);
            router.refresh();
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Đã có lỗi xảy ra. Vui lòng thử lại.';
            setError(message);
            setIsLoading(false);
        }
    };

    return (
        <div className="min-h-[100dvh] flex items-center justify-center px-4 py-16 sm:py-20">
            <div className="w-full max-w-lg space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xl">
                {/* Step indicator */}
                <div className="flex items-center justify-between border-b border-border/60 pb-4">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-accent">
                        Bước 2 / 4 · Khảo sát thông tin
                    </span>
                    <div className="flex items-center gap-1.5">
                        <div className="h-1.5 w-6 rounded-full bg-primary" />
                        <div className="h-1.5 w-6 rounded-full bg-accent" />
                        <div className="h-1.5 w-6 rounded-full bg-muted" />
                        <div className="h-1.5 w-6 rounded-full bg-muted" />
                    </div>
                </div>

                {/* Header */}
                <div className="space-y-2 text-center">
                    <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-accent/10 text-accent border border-accent/20 shadow-[0_0_20px_var(--glow)]">
                        <Sparkles className="size-7" />
                    </div>
                    <h1 className="text-[clamp(1.25rem,2.5vw+0.5rem,1.75rem)] font-bold tracking-tight text-foreground font-mono">
                        Giúp chúng tôi hiểu bạn hơn
                    </h1>
                    <p className="text-xs sm:text-sm text-muted-foreground">
                        Chia sẻ một vài thông tin ngắn để FARNESE.AI tối ưu hóa phong cách tạo kịch bản và giọng đọc cho bạn.
                    </p>
                </div>

                {/* Form */}
                <form onSubmit={handleSaveInfo} className="space-y-5">
                    {/* 1. Tên của bạn */}
                    <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                            <User className="size-3.5 text-primary" />
                            <span>Tên của bạn</span>
                        </label>
                        <input
                            type="text"
                            value={fullName}
                            onChange={(e) => { setFullName(e.target.value); setError(null); }}
                            placeholder="Nhập họ và tên hoặc nghệ danh..."
                            className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/60 focus:border-accent focus:ring-2 focus:ring-accent/20"
                        />
                    </div>

                    {/* 2. Ngôn ngữ ưa thích */}
                    <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                            <Globe className="size-3.5 text-accent" />
                            <span>Ngôn ngữ ưa thích</span>
                        </label>
                        <select
                            value={preferredLanguage}
                            onChange={(e) => { setPreferredLanguage(e.target.value); setError(null); }}
                            className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
                        >
                            {LANGUAGES.map((lang) => (
                                <option key={lang.code} value={lang.code}>
                                    {lang.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    {/* 3. Bạn biết đến FARNESE.AI từ đâu? */}
                    <div className="space-y-2">
                        <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                            <Share2 className="size-3.5 text-primary" />
                            <span>Bạn biết đến FARNESE.AI từ đâu?</span>
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {REFERRAL_SOURCES.map((source) => {
                                const isSelected = referralSource === source.id;
                                return (
                                    <button
                                        key={source.id}
                                        type="button"
                                        onClick={() => { setReferralSource(source.id); setError(null); }}
                                        className={`flex items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-all ${
                                            isSelected
                                                ? 'border-accent bg-accent/15 text-accent shadow-xs ring-1 ring-accent/30 font-semibold'
                                                : 'border-border/80 bg-card/60 text-muted-foreground hover:border-accent/40 hover:bg-muted/40 hover:text-foreground'
                                        }`}
                                    >
                                        <span className="truncate">{source.label}</span>
                                        {isSelected && <CheckCircle2 className="size-3.5 shrink-0 text-accent" />}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Error Banner */}
                    {error && (
                        <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                            <AlertCircle className="size-4 shrink-0 mt-0.5" />
                            <p>{error}</p>
                        </div>
                    )}

                    {/* 4. Checkbox xác nhận đủ 18 tuổi */}
                    <label className="flex items-start gap-3 cursor-pointer select-none rounded-xl border border-border/80 bg-background/50 p-3.5 transition hover:bg-muted/30">
                        <input
                            type="checkbox"
                            checked={isAdult}
                            onChange={(e) => { setIsAdult(e.target.checked); setError(null); }}
                            className="mt-0.5 size-4 rounded-md border-border text-accent focus:ring-accent/20 accent-accent"
                        />
                        <span className="text-xs sm:text-sm text-foreground font-medium leading-snug">
                            Tôi xác nhận mình từ đủ 18 tuổi trở lên để sử dụng dịch vụ của FARNESE.AI.
                        </span>
                    </label>
                    {fullName.trim() && preferredLanguage && referralSource && !isAdult && (
                        <p className="-mt-3 text-xs text-destructive" role="status">
                            Vui lòng xác nhận đủ 18 tuổi để tiếp tục.
                        </p>
                    )}

                    {/* Action Button: Tiếp theo */}
                    <button
                        type="submit"
                        disabled={!isFormComplete || isLoading}
                        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-accent via-primary to-accent py-3.5 px-6 text-sm font-bold text-primary-foreground shadow-[0_0_20px_var(--glow)] transition-all hover:scale-[1.01] hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100 disabled:hover:brightness-100"
                    >
                        {isLoading ? (
                            <>
                                <Loader2 className="size-4 animate-spin" />
                                <span>Đang lưu thông tin...</span>
                            </>
                        ) : (
                            <>
                                <span>Tiếp theo</span>
                                <ArrowRight className="size-4" />
                            </>
                        )}
                    </button>

                    {/* Đăng xuất / Đổi tài khoản khác */}
                    <div className="text-center pt-2 border-t border-border/40">
                        <button
                            type="button"
                            onClick={() => signOut({ callbackUrl: `/${locale}/login` })}
                            className="text-xs text-muted-foreground hover:text-destructive font-medium transition cursor-pointer"
                        >
                            Đăng xuất hoặc đổi tài khoản khác
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

