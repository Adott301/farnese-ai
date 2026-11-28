'use client';

import { useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useSession, signOut } from 'next-auth/react';
import { 
    Sparkles, User, Video, Share2, Volume2, Film, 
    Megaphone, GraduationCap, MoreHorizontal, ArrowRight, 
    Loader2, AlertCircle, CheckCircle2 
} from 'lucide-react';

const USE_CASES = [
    { id: 'Sáng tạo cá nhân', label: 'Sáng tạo cá nhân', desc: 'Thử nghiệm podcast & audio cho sở thích riêng', icon: User },
    { id: 'Creator/KOL', label: 'Creator / KOL', desc: 'Sáng tạo nội dung trên mạng xã hội', icon: Video },
    { id: 'Phát triển kênh MXH', label: 'Phát triển kênh MXH', desc: 'Xây dựng kênh TikTok, Reels, YouTube Shorts', icon: Share2 },
    { id: 'Lồng tiếng', label: 'Lồng tiếng (Voice-Over)', desc: 'Thuyết minh radio, review phim, truyện ngắn', icon: Volume2 },
    { id: 'Biên tập video', label: 'Biên tập video', desc: 'Ghép nhạc nền, video b-roll và phụ đề tự động', icon: Film },
    { id: 'Marketing/Agency', label: 'Marketing / Agency', desc: 'Sản xuất podcast quảng bá cho thương hiệu', icon: Megaphone },
    { id: 'Giáo dục', label: 'Giáo dục & Đào tạo', desc: 'Bài giảng âm thanh, podcast học tập ngoại ngữ', icon: GraduationCap },
    { id: 'Khác', label: 'Khác', desc: 'Nhu cầu chuyên biệt hoặc đang tìm hiểu', icon: MoreHorizontal },
];

export default function OnboardingUseCasePage() {
    const router = useRouter();
    const params = useParams();
    const locale = (params?.locale as string) || 'vi';
    const { data: session } = useSession();

    const [selectedUseCase, setSelectedUseCase] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleContinue = async () => {
        if (!selectedUseCase) return;

        setIsLoading(true);
        setError(null);

        try {
            const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
            const token = session?.accessToken;

            const res = await fetch(`${backendUrl}/api/auth/survey-usecase`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                    useCase: selectedUseCase,
                }),
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => null);
                throw new Error(errData?.message || 'Không thể lưu nhu cầu sử dụng.');
            }

            // Chuyển sang bước 4: Mục đích sử dụng (Purposes)
            router.push(`/${locale}/onboarding/purposes`);
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Đã có lỗi xảy ra. Vui lòng thử lại.';
            setError(message);
            setIsLoading(false);
        }
    };

    const handleSkip = () => {
        // Bỏ qua và chuyển sang bước 4
        router.push(`/${locale}/onboarding/purposes`);
    };

    return (
        <div className="min-h-[100dvh] flex items-center justify-center px-4 py-16 sm:py-20">
            <div className="w-full max-w-xl space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xl">
                {/* Step indicator */}
                <div className="flex items-center justify-between border-b border-border/60 pb-4">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                        Bước 3 / 4 · Nhu cầu sử dụng
                    </span>
                    <div className="flex items-center gap-1.5">
                        <div className="h-1.5 w-6 rounded-full bg-primary" />
                        <div className="h-1.5 w-6 rounded-full bg-primary" />
                        <div className="h-1.5 w-6 rounded-full bg-accent" />
                        <div className="h-1.5 w-6 rounded-full bg-muted" />
                    </div>
                </div>

                {/* Header */}
                <div className="space-y-2 text-center">
                    <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary border border-primary/20 shadow-[0_0_20px_var(--glow)]">
                        <Sparkles className="size-7" />
                    </div>
                    <h1 className="text-[clamp(1.25rem,2.5vw+0.5rem,1.75rem)] font-bold tracking-tight text-foreground font-mono">
                        Nhu cầu sử dụng của bạn
                    </h1>
                    <p className="text-xs sm:text-sm text-muted-foreground">
                        Chọn vai trò hoặc mục đích chính phù hợp nhất với bạn để chúng tôi cá nhân hóa studio.
                    </p>
                </div>

                {/* Error Banner */}
                {error && (
                    <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                        <AlertCircle className="size-4 shrink-0 mt-0.5" />
                        <p>{error}</p>
                    </div>
                )}

                {/* Grid 2 cột với 8 lựa chọn */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {USE_CASES.map((item) => {
                        const Icon = item.icon;
                        const isSelected = selectedUseCase === item.id;

                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => setSelectedUseCase(item.id)}
                                className={`group relative flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all duration-200 ${
                                    isSelected
                                        ? 'border-primary bg-primary/15 shadow-sm ring-1 ring-primary/40'
                                        : 'border-border/80 bg-card/60 hover:border-primary/40 hover:bg-muted/40'
                                }`}
                            >
                                <div className={`flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                                    isSelected
                                        ? 'bg-primary text-primary-foreground shadow-xs'
                                        : 'bg-muted/80 text-muted-foreground group-hover:text-primary group-hover:bg-primary/10'
                                }`}>
                                    <Icon className="size-4.5" />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-1">
                                        <p className={`text-xs sm:text-sm font-semibold truncate ${
                                            isSelected ? 'text-primary' : 'text-foreground'
                                        }`}>
                                            {item.label}
                                        </p>
                                        {isSelected && <CheckCircle2 className="size-4 shrink-0 text-primary" />}
                                    </div>
                                    <p className="text-[11px] text-muted-foreground leading-snug line-clamp-2 mt-0.5">
                                        {item.desc}
                                    </p>
                                </div>
                            </button>
                        );
                    })}
                </div>

                {/* Actions: Tiếp tục (disabled nếu chưa chọn) & Bỏ qua */}
                <div className="flex items-center justify-between gap-3 pt-2">
                    <button
                        type="button"
                        onClick={handleSkip}
                        className="rounded-xl px-4 py-2.5 text-xs sm:text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition"
                    >
                        Bỏ qua bước này
                    </button>

                    <button
                        type="button"
                        onClick={handleContinue}
                        disabled={!selectedUseCase || isLoading}
                        className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-primary to-accent py-3 px-6 text-xs sm:text-sm font-bold text-primary-foreground shadow-[0_0_20px_var(--glow)] transition-all hover:scale-[1.01] hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100 disabled:hover:brightness-100"
                    >
                        {isLoading ? (
                            <>
                                <Loader2 className="size-4 animate-spin" />
                                <span>Đang lưu...</span>
                            </>
                        ) : (
                            <>
                                <span>Tiếp tục</span>
                                <ArrowRight className="size-4" />
                            </>
                        )}
                    </button>
                </div>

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
            </div>
        </div>
    );
}

