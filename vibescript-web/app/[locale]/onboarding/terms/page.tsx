'use client';

import { useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useSession, signOut } from 'next-auth/react';
import Link from 'next/link';
import { ShieldCheck, Check, ArrowRight, Loader2, AlertCircle, FileText, Lock } from 'lucide-react';

export default function OnboardingTermsPage() {
    const router = useRouter();
    const params = useParams();
    const locale = (params?.locale as string) || 'vi';
    const { data: session, status, update: updateSession } = useSession();

    const [isChecked, setIsChecked] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleAcceptTerms = async () => {
        if (!isChecked || isLoading || status === 'loading') return;

        setIsLoading(true);
        setError(null);

        try {
            console.log('[OnboardingTerms] Auth status:', status);
            console.log('[OnboardingTerms] Current session state:', session);

            const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
            let activeSession = session;
            let token =
                activeSession?.accessToken ||
                (activeSession as { token?: string } | null)?.token ||
                (activeSession?.user as { accessToken?: string; token?: string } | undefined)?.accessToken ||
                (activeSession?.user as { accessToken?: string; token?: string } | undefined)?.token;

            if (!token) {
                activeSession = await updateSession();
                token =
                    activeSession?.accessToken ||
                    (activeSession as { token?: string } | null)?.token ||
                    (activeSession?.user as { accessToken?: string; token?: string } | undefined)?.accessToken ||
                    (activeSession?.user as { accessToken?: string; token?: string } | undefined)?.token;
            }

            if (!token) {
                console.warn('[OnboardingTerms] Token is missing from session. Redirecting to login for refresh...');
                setError('Phiên làm việc đã hết hạn hoặc thiếu mã xác thực. Đang tự động chuyển hướng về trang đăng nhập...');
                setTimeout(async () => {
                    await signOut({ redirect: false });
                    router.push(`/${locale}/login?reason=token_missing`);
                }, 1200);
                return;
            }

            const res = await fetch(`${backendUrl}/api/auth/accept-terms`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json',
                },
            });

            if (!res.ok) {
                if (res.status === 401) {
                    console.warn('[OnboardingTerms] Backend returned 401 Unauthorized. Signing out...');
                    setError('Phiên đăng nhập đã hết hạn. Đang chuyển hướng về trang đăng nhập...');
                    setTimeout(async () => {
                        await signOut({ redirect: false });
                        router.push(`/${locale}/login?reason=session_expired`);
                    }, 1200);
                    return;
                }
                const errData = await res.json().catch(() => null);
                throw new Error(errData?.message || `Lỗi máy chủ (${res.status}). Không thể cập nhật điều khoản.`);
            }

            // Cập nhật session client
            if (session?.user) {
                session.user.hasAcceptedTerms = true;
                await updateSession({
                    ...session,
                    user: {
                        ...session.user,
                        hasAcceptedTerms: true,
                    },
                });
            }

            // Chuyển hướng sang bước 2: Thông tin khảo sát
            router.push(`/${locale}/onboarding/info`);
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
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                        Bước 1 / 4 · Điều khoản dịch vụ
                    </span>
                    <div className="flex items-center gap-1.5">
                        <div className="h-1.5 w-6 rounded-full bg-primary" />
                        <div className="h-1.5 w-6 rounded-full bg-muted" />
                        <div className="h-1.5 w-6 rounded-full bg-muted" />
                        <div className="h-1.5 w-6 rounded-full bg-muted" />
                    </div>
                </div>

                {/* Header */}
                <div className="space-y-2 text-center">
                    <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary border border-primary/20 shadow-[0_0_20px_var(--glow)]">
                        <ShieldCheck className="size-7" />
                    </div>
                    <h1 className="text-[clamp(1.25rem,2.5vw+0.5rem,1.75rem)] font-bold tracking-tight text-foreground font-mono">
                        Trước khi bắt đầu
                    </h1>
                    <p className="text-xs sm:text-sm text-muted-foreground">
                        Chào mừng bạn đến với FARNESE.AI! Vui lòng đọc và chấp nhận các điều khoản sử dụng để tiếp tục.
                    </p>
                </div>

                {/* Terms Summary (3-4 dòng) */}
                <div className="rounded-2xl border border-border/80 bg-background/60 p-4 sm:p-5 space-y-3 text-xs sm:text-sm text-foreground/90 leading-relaxed">
                    <div className="flex items-start gap-2.5">
                        <Check className="size-4 text-primary shrink-0 mt-0.5" />
                        <p>
                            <strong>Tôn trọng bản quyền:</strong> Bạn cam kết chỉ sử dụng âm nhạc và nội dung có quyền sở hữu hoặc giấy phép hợp pháp khi tạo podcast.
                        </p>
                    </div>
                    <div className="flex items-start gap-2.5">
                        <Check className="size-4 text-primary shrink-0 mt-0.5" />
                        <p>
                            <strong>Sử dụng AI có trách nhiệm:</strong> Không sử dụng FARNESE.AI để tạo nội dung giả mạo, thù hận, xuyên tạc hoặc vi phạm pháp luật.
                        </p>
                    </div>
                    <div className="flex items-start gap-2.5">
                        <Check className="size-4 text-primary shrink-0 mt-0.5" />
                        <p>
                            <strong>Bảo vệ dữ liệu cá nhân:</strong> Dữ liệu tài khoản của bạn được bảo mật tuyệt đối theo các tiêu chuẩn mã hóa hiện đại.
                        </p>
                    </div>

                    <div className="pt-2 border-t border-border/50 text-[11px] text-muted-foreground">
                        Xem chi tiết:{' '}
                        <Link href={`/${locale}/terms`} target="_blank" className="text-primary underline hover:text-primary/80">
                            Điều khoản dịch vụ
                        </Link>{' '}
                        và{' '}
                        <Link href={`/${locale}/privacy`} target="_blank" className="text-primary underline hover:text-primary/80">
                            Chính sách bảo mật
                        </Link>
                        .
                    </div>
                </div>

                {/* Error Banner */}
                {error && (
                    <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                        <AlertCircle className="size-4 shrink-0 mt-0.5" />
                        <p>{error}</p>
                    </div>
                )}

                {/* Checkbox Container */}
                <div
                    onClick={() => setIsChecked(prev => !prev)}
                    className={`flex items-start gap-3.5 cursor-pointer select-none rounded-2xl border p-4 transition-all duration-150 ${isChecked
                            ? 'border-primary/50 bg-primary/10 shadow-sm shadow-primary/10'
                            : 'border-border/80 bg-card/60 hover:bg-muted/40'
                        }`}
                >
                    <input
                        id="terms-checkbox"
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => setIsChecked(e.target.checked)}
                        onClick={(e) => e.stopPropagation()}
                        className="mt-0.5 size-4.5 rounded-md border-border text-primary focus:ring-primary/20 accent-primary cursor-pointer shrink-0"
                    />
                    <label
                        htmlFor="terms-checkbox"
                        className="text-xs sm:text-sm text-foreground font-medium leading-snug cursor-pointer select-none flex-1"
                        onClick={(e) => e.stopPropagation()}
                    >
                        Tôi đồng ý với{' '}
                        <Link
                            href={`/${locale}/terms`}
                            target="_blank"
                            onClick={(e) => e.stopPropagation()}
                            className="text-primary underline hover:text-primary/80 font-semibold inline-block"
                        >
                            Điều khoản dịch vụ
                        </Link>{' '}
                        và{' '}
                        <Link
                            href={`/${locale}/privacy`}
                            target="_blank"
                            onClick={(e) => e.stopPropagation()}
                            className="text-primary underline hover:text-primary/80 font-semibold inline-block"
                        >
                            Chính sách bảo mật
                        </Link>{' '}
                        của FARNESE.AI.
                    </label>
                </div>

                {/* Action Button: Đồng ý và tiếp tục */}
                <button
                    type="button"
                    onClick={handleAcceptTerms}
                    disabled={!isChecked || isLoading || status === 'loading'}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-primary to-accent py-3.5 px-6 text-sm font-bold text-primary-foreground shadow-[0_0_20px_var(--glow)] transition-all hover:scale-[1.01] hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100 disabled:hover:brightness-100"
                >
                    {isLoading ? (
                        <>
                            <Loader2 className="size-4 animate-spin" />
                            <span>Đang lưu xác nhận...</span>
                        </>
                    ) : (
                        <>
                            <span>Đồng ý và tiếp tục</span>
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
            </div>
        </div>
    );
}

