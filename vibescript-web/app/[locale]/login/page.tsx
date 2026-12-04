'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { signIn, getSession, useSession } from 'next-auth/react';
import Link from 'next/link';
import Image from 'next/image';
import { Mail, Lock, LogIn, Loader2, AlertCircle, WandSparkles, Clock } from 'lucide-react';

function GoogleIcon() {
    return (
        <svg className="size-4 shrink-0" viewBox="0 0 24 24">
            <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
            />
            <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
            />
            <path
                fill="#FBBC05"
                d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.97 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
            />
            <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
            />
        </svg>
    );
}

export default function LoginPage() {
    const router = useRouter();
    const params = useParams();
    const searchParams = useSearchParams();
    const { data: session, status } = useSession();
    const locale = (params?.locale as string) || 'vi';
    const explicitCallbackUrl = searchParams.get('callbackUrl');
    const authSuccess = searchParams.get('authSuccess') === '1';
    const isExpired = searchParams.get('expired') === 'true';
    const oauthError = searchParams.get('error');

    const getPostLoginPath = (role?: string | null) => {
        const isAdmin = String(role ?? '').toLowerCase() === 'admin';
        if (isAdmin) {
            return `/${locale}/admin`;
        }
        if (explicitCallbackUrl && explicitCallbackUrl.startsWith('/') && !explicitCallbackUrl.includes('/admin')) {
            return explicitCallbackUrl;
        }
        return `/${locale}/generator/radio`;
    };

    // Tự động điều hướng sau khi Google OAuth callback về hoặc khi đã có session hợp lệ
    useEffect(() => {
        if (status === 'authenticated' && session?.user) {
            const target = getPostLoginPath(session.user.role);
            router.replace(target);
            router.refresh();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [status, session?.user?.role]);

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [isGoogleLoading, setIsGoogleLoading] = useState(false);
    const [imageError, setImageError] = useState(false);
    const [errorMessage, setErrorMessage] = useState(
        oauthError ? 'Đăng nhập Google thất bại hoặc bị từ chối truy cập.' : ''
    );

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setErrorMessage('');

        if (!email.trim() || !password) {
            setErrorMessage('Vui lòng điền đầy đủ Email và Mật khẩu.');
            return;
        }

        setIsLoading(true);
        try {
            const res = await signIn('credentials', {
                email: email.trim(),
                password,
                redirect: false,
            });

            if (res?.error) {
                setErrorMessage(res.error || 'Email hoặc mật khẩu không chính xác.');
                setIsLoading(false);
                return;
            }

            // Lấy session mới nhất để phân luồng Admin (/admin) vs User (/generator/radio)
            const updatedSession = await getSession();
            const targetPath = getPostLoginPath(updatedSession?.user?.role);
            router.push(targetPath);
            router.refresh();
        } catch {
            setErrorMessage('Đã xảy ra lỗi kết nối. Vui lòng thử lại sau.');
            setIsLoading(false);
        }
    }

    async function handleGoogleSignIn() {
        setErrorMessage('');
        setIsGoogleLoading(true);
        try {
            await signIn('google', { callbackUrl: `/${locale}/login?authSuccess=1` });
        } catch {
            setErrorMessage('Đã có lỗi xảy ra khi kết nối với Google.');
            setIsGoogleLoading(false);
        }
    }

    if (authSuccess && (status === 'loading' || status === 'authenticated')) {
        return (
            <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center gap-3 bg-background text-foreground">
                <Loader2 className="size-7 animate-spin text-primary" />
                <p className="text-sm font-medium text-muted-foreground">Đang chuyển hướng...</p>
            </div>
        );
    }

    return (
        <div className="min-h-[100dvh] w-full grid grid-cols-1 lg:grid-cols-2 bg-background text-foreground">
            {/* Cột trái (Form) - Leonardo.ai style */}
            <div className="flex flex-col justify-center items-center px-4 py-10 sm:px-8 lg:px-12 xl:px-16 min-h-[100dvh] relative">
                <div className="w-full max-w-md space-y-6 rounded-3xl border border-border/80 bg-card/90 backdrop-blur-sm p-6 sm:p-8 shadow-2xl">
                    {/* Brand header */}
                    <div className="text-center space-y-2.5">
                        <Link href={`/${locale}`} className="inline-flex items-center gap-2 group mx-auto focus:outline-none">
                            <Image
                                src="/logo.png"
                                alt="FARNESE.AI Logo"
                                width={44}
                                height={44}
                                priority
                                className="size-11 rounded-2xl object-cover shadow-md ring-1 ring-border/50 group-hover:scale-105 transition-transform"
                            />
                        </Link>
                        <h1 className="text-[clamp(1.25rem,2.5vw+0.5rem,1.75rem)] font-bold tracking-tight text-foreground font-mono">
                            Đăng nhập FARNESE.AI
                        </h1>
                        <p className="text-xs text-zinc-600 dark:text-muted-foreground font-medium">
                            Khám phá kho tàng kịch bản podcast và âm thanh AI
                        </p>
                    </div>

                    {/* Expired session notification — tăng độ tương phản rõ nét trên Light Mode, giữ nguyên Dark Mode */}
                    {isExpired && !errorMessage && (
                        <div className="flex items-center gap-2.5 rounded-xl border border-red-300 bg-red-50/90 dark:border-red-900/40 dark:bg-red-950/30 p-3.5 text-xs text-red-800 dark:text-red-300 shadow-xs animate-in fade-in duration-200">
                            <Clock className="size-4 shrink-0 text-red-600 dark:text-red-400" />
                            <span className="font-semibold">Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.</span>
                        </div>
                    )}

                    {/* Error alert */}
                    {errorMessage && (
                        <div className="flex items-center gap-2.5 rounded-xl border border-red-300 bg-red-50/90 dark:border-destructive/30 dark:bg-destructive/10 p-3.5 text-xs text-red-800 dark:text-destructive shadow-xs animate-in fade-in duration-200">
                            <AlertCircle className="size-4 shrink-0 text-red-600 dark:text-destructive" />
                            <span className="font-semibold">{errorMessage}</span>
                        </div>
                    )}

                    {/* Google Sign In Button */}
                    <button
                        type="button"
                        onClick={handleGoogleSignIn}
                        disabled={isGoogleLoading || isLoading}
                        className="w-full flex items-center justify-center gap-3 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 dark:border-border dark:bg-secondary/60 dark:hover:bg-secondary py-2.5 px-4 text-sm font-semibold text-zinc-800 dark:text-foreground shadow-xs transition hover:border-primary/40 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 disabled:hover:translate-y-0"
                    >
                        {isGoogleLoading ? (
                            <>
                                <Loader2 className="size-4 animate-spin text-accent" />
                                <span>Đang kết nối Google...</span>
                            </>
                        ) : (
                            <>
                                <GoogleIcon />
                                <span>Đăng nhập bằng Google</span>
                            </>
                        )}
                    </button>

                    {/* Divider */}
                    <div className="relative my-4 flex items-center justify-center">
                        <div className="absolute inset-0 flex items-center">
                            <div className="w-full border-t border-border" />
                        </div>
                        <span className="relative bg-card px-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-muted-foreground">
                            hoặc tiếp tục với email
                        </span>
                    </div>

                    {/* Form */}
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-zinc-800 dark:text-foreground/90">Email</label>
                            <div className="relative">
                                <Mail className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-muted-foreground/60" />
                                <input
                                    type="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="name@example.com"
                                    required
                                    disabled={isLoading || isGoogleLoading}
                                    className="w-full rounded-xl border border-input bg-background/50 pl-10 pr-4 py-2.5 text-sm text-foreground outline-none transition placeholder:text-zinc-400 dark:placeholder:text-muted-foreground/50 focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:opacity-50"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <label className="text-xs font-semibold text-zinc-800 dark:text-foreground/90">Mật khẩu</label>
                            </div>
                            <div className="relative">
                                <Lock className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-muted-foreground/60" />
                                <input
                                    type="password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="••••••••"
                                    required
                                    disabled={isLoading || isGoogleLoading}
                                    className="w-full rounded-xl border border-input bg-background/50 pl-10 pr-4 py-2.5 text-sm text-foreground outline-none transition placeholder:text-zinc-400 dark:placeholder:text-muted-foreground/50 focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:opacity-50"
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={isLoading || isGoogleLoading}
                            className="w-full mt-2 flex items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-bold text-primary-foreground shadow-[0_0_20px_var(--glow)] transition-all hover:brightness-110 hover:shadow-[0_0_28px_var(--glow)] hover:-translate-y-0.5 active:scale-[0.98] disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:scale-100"
                        >
                            {isLoading ? (
                                <>
                                    <Loader2 className="size-4 animate-spin text-accent" />
                                    <span>Đang đăng nhập...</span>
                                </>
                            ) : (
                                <>
                                    <LogIn className="size-4" />
                                    <span>Đăng nhập</span>
                                </>
                            )}
                        </button>
                    </form>

                    {/* Footer link */}
                    <div className="text-center pt-2 space-y-4">
                        <p className="text-xs text-zinc-600 dark:text-muted-foreground font-medium">
                            Chưa có tài khoản?{' '}
                            <Link
                                href={`/${locale}/register`}
                                className="font-bold text-primary hover:text-accent transition underline-offset-4 hover:underline"
                            >
                                Đăng ký ngay
                            </Link>
                        </p>

                        {/* Terms & Privacy note */}
                        <p className="text-[11px] leading-relaxed text-zinc-600 dark:text-muted-foreground/80 px-2 font-medium">
                            Bằng việc tiếp tục, bạn đồng ý với{' '}
                            <Link
                                href={`/${locale}/terms`}
                                className="text-zinc-900 dark:text-foreground font-semibold underline underline-offset-2 hover:text-primary transition"
                            >
                                Điều khoản dịch vụ
                            </Link>{' '}
                            và{' '}
                            <Link
                                href={`/${locale}/privacy`}
                                className="text-zinc-900 dark:text-foreground font-semibold underline underline-offset-2 hover:text-primary transition"
                            >
                                Chính sách bảo mật
                            </Link>{' '}
                            của chúng tôi.
                        </p>
                    </div>
                </div>
            </div>

            {/* Cột phải (Ảnh studio - Leonardo.ai style) */}
            <div className="hidden lg:relative lg:block h-full min-h-[100dvh] w-full overflow-hidden bg-muted/20 border-l border-border/40">
                {!imageError ? (
                    <div className="relative h-full w-full">
                        <Image
                            src="/landing/studio.jpg"
                            alt="FARNESE.AI Studio"
                            fill
                            priority
                            sizes="50vw"
                            className="object-cover h-full w-full"
                            onError={() => setImageError(true)}
                        />
                        {/* Overlay gradient tinh tế ở đáy ảnh giúp khung thông tin nổi bật mà không làm bạc màu ảnh studio */}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-black/10 to-transparent pointer-events-none" />

                        {/* Khung thông tin overlay (Apple frosted glass style, hiển thị hoàn hảo trên cả Light Mode và Dark Mode) */}
                        <div className="absolute bottom-10 left-10 right-10 z-10 space-y-2.5 p-6 sm:p-7 rounded-2xl bg-white/90 dark:bg-black/65 backdrop-blur-md border border-black/10 ring-1 ring-black/5 dark:ring-0 dark:border-white/15 shadow-2xl shadow-black/10 dark:shadow-2xl dark:shadow-black/50 overflow-hidden">
                            {/* Đường viền ánh sáng phản chiếu cạnh trên */}
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-black/10 dark:via-white/20 to-transparent pointer-events-none" />

                            <h2
                                className="text-xl sm:text-2xl font-bold text-zinc-950 dark:text-white leading-snug font-serif"
                                style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif' }}
                            >
                                Biến ý tưởng thành kịch bản &amp; podcast đỉnh cao
                            </h2>
                            <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed font-sans">
                                Tự động phối thanh đa giọng đọc, sản xuất radio show chuyên nghiệp với âm thanh sống động chỉ trong vài giây.
                            </p>
                        </div>
                    </div>
                ) : (
                    /* Placeholder gradient fallback khi không tải được ảnh */
                    <div className="relative h-full w-full flex flex-col items-center justify-center bg-gradient-to-br from-primary/15 via-background to-secondary/30 p-12 text-center">
                        <div className="size-20 rounded-3xl bg-primary/20 border border-primary/30 flex items-center justify-center text-primary shadow-[0_0_30px_var(--glow)] mb-6">
                            <WandSparkles className="size-10" />
                        </div>
                        <h2
                            className="text-2xl font-bold text-foreground mb-2 font-serif"
                            style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif' }}
                        >
                            FARNESE.AI Studio
                        </h2>
                        <p className="text-sm text-muted-foreground max-w-sm">
                            Nền tảng kiến tạo kịch bản radio và giọng đọc AI thông minh.
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}
