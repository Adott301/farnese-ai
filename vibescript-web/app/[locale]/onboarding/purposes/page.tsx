'use client';

import { useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useSession, signOut } from 'next-auth/react';
import { 
    Mic2, Copy, TrendingDown, Code2, BookOpen, 
    Languages, MoreHorizontal, ArrowRight, Loader2, 
    AlertCircle, Check, CheckSquare, Square
} from 'lucide-react';

const PURPOSES = [
    { id: 'TTS', label: 'TTS (Text-to-Speech)', desc: 'Chuyển đổi kịch bản văn bản thành giọng đọc tự nhiên', icon: Mic2 },
    { id: 'Sao chép giọng nói', label: 'Sao chép giọng nói', desc: 'Tạo bản sao giọng đọc cá nhân hóa (Voice Cloning)', icon: Copy },
    { id: 'Giảm chi phí', label: 'Giảm chi phí sản xuất', desc: 'Tiết kiệm thời gian & chi phí thuê phòng thu và voice talent', icon: TrendingDown },
    { id: 'Tích hợp API', label: 'Tích hợp API', desc: 'Kết nối hệ thống sáng tạo tự động hóa qua REST API', icon: Code2 },
    { id: 'Nghe sách nói', label: 'Nghe sách nói & Podcast', desc: 'Chuyển tài liệu, bài viết dài thành podcast nghe mọi lúc', icon: BookOpen },
    { id: 'Dịch thuật', label: 'Dịch thuật & Đa ngôn ngữ', desc: 'Phát hành nội dung tiếp cận khán giả quốc tế', icon: Languages },
    { id: 'Khác', label: 'Khác', desc: 'Khám phá thêm các tính năng công nghệ mới', icon: MoreHorizontal },
];

export default function OnboardingPurposesPage() {
    const router = useRouter();
    const params = useParams();
    const locale = (params?.locale as string) || 'vi';
    const { data: session, update: updateSession } = useSession();

    const [selectedPurposes, setSelectedPurposes] = useState<string[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const togglePurpose = (id: string) => {
        setSelectedPurposes(prev => 
            prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
        );
    };

    const handleComplete = async (purposesToSend: string[]) => {
        setIsLoading(true);
        setError(null);

        try {
            const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
            const token = session?.accessToken;

            const res = await fetch(`${backendUrl}/api/auth/survey-purposes`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                    purposes: purposesToSend,
                }),
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => null);
                throw new Error(errData?.message || 'Không thể lưu mục đích sử dụng.');
            }

            // Cập nhật session client
            if (session?.user) {
                session.user.onboardingCompleted = true;
                await updateSession();
            }

            // Hoàn tất Onboarding -> chuyển sang màn hình Success
            router.push(`/${locale}/onboarding/success`);
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Đã có lỗi xảy ra. Vui lòng thử lại.';
            setError(message);
            setIsLoading(false);
        }
    };

    return (
        <div className="min-h-[100dvh] flex items-center justify-center px-4 py-16 sm:py-20">
            <div className="w-full max-w-xl space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xl">
                {/* Step indicator */}
                <div className="flex items-center justify-between border-b border-border/60 pb-4">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-accent">
                        Bước 4 / 4 · Mục đích sử dụng
                    </span>
                    <div className="flex items-center gap-1.5">
                        <div className="h-1.5 w-6 rounded-full bg-primary" />
                        <div className="h-1.5 w-6 rounded-full bg-primary" />
                        <div className="h-1.5 w-6 rounded-full bg-primary" />
                        <div className="h-1.5 w-6 rounded-full bg-accent" />
                    </div>
                </div>

                {/* Header */}
                <div className="space-y-2 text-center">
                    <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-accent/10 text-accent border border-accent/20 shadow-[0_0_20px_var(--glow)]">
                        <Mic2 className="size-7" />
                    </div>
                    <h1 className="text-[clamp(1.25rem,2.5vw+0.5rem,1.75rem)] font-bold tracking-tight text-foreground font-mono">
                        Bạn dự định dùng FARNESE.AI để làm gì?
                    </h1>
                    <p className="text-xs sm:text-sm text-muted-foreground">
                        Bạn có thể chọn nhiều mục đích sử dụng để chúng tôi đề xuất các công cụ phù hợp.
                    </p>
                </div>

                {/* Error Banner */}
                {error && (
                    <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                        <AlertCircle className="size-4 shrink-0 mt-0.5" />
                        <p>{error}</p>
                    </div>
                )}

                {/* Grid 2 cột với 7 lựa chọn (hỗ trợ chọn nhiều - checkbox) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {PURPOSES.map((item) => {
                        const Icon = item.icon;
                        const isChecked = selectedPurposes.includes(item.id);

                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => togglePurpose(item.id)}
                                className={`group relative flex items-start gap-3 rounded-2xl border p-3.5 text-left transition-all duration-200 ${
                                    isChecked
                                        ? 'border-accent bg-accent/15 shadow-sm ring-1 ring-accent/40'
                                        : 'border-border/80 bg-card/60 hover:border-accent/40 hover:bg-muted/40'
                                }`}
                            >
                                <div className={`flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                                    isChecked
                                        ? 'bg-accent text-accent-foreground shadow-xs'
                                        : 'bg-muted/80 text-muted-foreground group-hover:text-accent group-hover:bg-accent/10'
                                }`}>
                                    <Icon className="size-4.5" />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-1">
                                        <p className={`text-xs sm:text-sm font-semibold truncate ${
                                            isChecked ? 'text-accent' : 'text-foreground'
                                        }`}>
                                            {item.label}
                                        </p>
                                        <div className={`flex size-4.5 shrink-0 items-center justify-center rounded-md border transition-all ${
                                            isChecked
                                                ? 'bg-accent border-accent text-accent-foreground'
                                                : 'border-muted-foreground/40 bg-background'
                                        }`}>
                                            {isChecked && <Check className="size-3 stroke-[3]" />}
                                        </div>
                                    </div>
                                    <p className="text-[11px] text-muted-foreground leading-snug line-clamp-2 mt-0.5">
                                        {item.desc}
                                    </p>
                                </div>
                            </button>
                        );
                    })}
                </div>

                {/* Actions: Hoàn tất (disabled nếu chưa chọn ít nhất 1) & Bỏ qua */}
                <div className="flex items-center justify-between gap-3 pt-2">
                    <button
                        type="button"
                        onClick={() => handleComplete([])}
                        disabled={isLoading}
                        className="rounded-xl px-4 py-2.5 text-xs sm:text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition disabled:opacity-40"
                    >
                        Bỏ qua bước này
                    </button>

                    <button
                        type="button"
                        onClick={() => handleComplete(selectedPurposes)}
                        disabled={selectedPurposes.length === 0 || isLoading}
                        className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-accent via-primary to-accent py-3 px-6 text-xs sm:text-sm font-bold text-primary-foreground shadow-[0_0_20px_var(--glow)] transition-all hover:scale-[1.01] hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100 disabled:hover:brightness-100"
                    >
                        {isLoading ? (
                            <>
                                <Loader2 className="size-4 animate-spin" />
                                <span>Đang hoàn tất...</span>
                            </>
                        ) : (
                            <>
                                <span>Hoàn tất ({selectedPurposes.length})</span>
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

