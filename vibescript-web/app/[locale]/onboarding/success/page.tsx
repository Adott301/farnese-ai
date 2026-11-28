'use client';

import { useRouter, useParams } from 'next/navigation';
import { CheckCircle, ArrowRight } from 'lucide-react';

export default function OnboardingSuccessPage() {
    const router = useRouter();
    const params = useParams();
    const locale = (params?.locale as string) || 'vi';

    const handleStart = () => {
        router.push(`/${locale}/generator/radio`);
        router.refresh();
    };

    return (
        <div className="min-h-[100dvh] flex items-center justify-center px-4 py-16 sm:py-20">
            <div className="w-full max-w-md space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-2xl text-center">
                {/* Icon CheckCircle lớn màu xanh */}
                <div className="mx-auto flex size-20 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 shadow-[0_0_35px_rgba(16,185,129,0.25)] animate-in zoom-in-90 duration-300">
                    <CheckCircle className="size-12 stroke-[2.2]" />
                </div>

                {/* Tiêu đề & Phụ đề */}
                <div className="space-y-2">
                    <h1 className="text-[clamp(1.5rem,3vw+0.5rem,1.875rem)] font-bold tracking-tight text-foreground font-mono">
                        Tất cả đã sẵn sàng!
                    </h1>
                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed max-w-sm mx-auto">
                        Chào mừng bạn đến với FARNESE.AI! Hãy bắt đầu tạo nội dung đầu tiên của bạn.
                    </p>
                </div>

                {/* Nút: Sử dụng FARNESE.AI ngay */}
                <button
                    type="button"
                    onClick={handleStart}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-primary via-primary/95 to-accent py-4 px-6 text-sm sm:text-base font-bold text-primary-foreground shadow-[0_0_25px_var(--glow)] transition-all hover:scale-[1.01] hover:brightness-110 active:scale-[0.99]"
                >
                    <span>Sử dụng FARNESE.AI ngay</span>
                    <ArrowRight className="size-4.5" />
                </button>
            </div>
        </div>
    );
}
