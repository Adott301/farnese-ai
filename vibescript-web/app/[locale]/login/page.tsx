'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { signIn, getSession, useSession } from 'next-auth/react';
import Link from 'next/link';
import Image from 'next/image';
import { AppLogo } from '@/components/ui/app-logo';
import { Mail, Lock, LogIn, Loader2, AlertCircle, WandSparkles, Clock, Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';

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
    const t = useTranslations('Login');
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
    const [showPassword, setShowPassword] = useState(false);
    const [imageError, setImageError] = useState(false);
    const [errorMessage, setErrorMessage] = useState(oauthError ? t('oauthError') : '');
    const [emailError, setEmailError] = useState('');
    const [passwordError, setPasswordError] = useState('');
    const submitLockRef = useRef(false);

    const validateEmail = (value: string) => {
        if (!value.trim()) return t('emailRequired');
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? '' : t('emailInvalid');
    };

    const validatePassword = (value: string) => {
        if (!value) return t('passwordRequired');
        return value.length < 8 ? t('passwordTooShort') : '';
    };

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (submitLockRef.current || isGoogleLoading) return;
        setErrorMessage('');

        const nextEmailError = validateEmail(email);
        const nextPasswordError = validatePassword(password);
        setEmailError(nextEmailError);
        setPasswordError(nextPasswordError);
        if (nextEmailError || nextPasswordError) {
            return;
        }

        submitLockRef.current = true;
        setIsLoading(true);
        try {
            const res = await signIn('credentials', {
                email: email.trim(),
                password,
                redirect: false,
            });

            if (res?.error) {
                setErrorMessage(t('invalidCredentials'));
                return;
            }

            // Lấy session mới nhất để phân luồng Admin (/admin) vs User (/generator/radio)
            const updatedSession = await getSession();
            const targetPath = getPostLoginPath(updatedSession?.user?.role);
            router.push(targetPath);
            router.refresh();
        } catch {
            setErrorMessage(t('connectionError'));
        } finally {
            submitLockRef.current = false;
            setIsLoading(false);
        }
    }

    async function handleGoogleSignIn() {
        setErrorMessage('');
        setIsGoogleLoading(true);
        try {
            await signIn('google', { callbackUrl: `/${locale}/login?authSuccess=1` });
        } catch {
            setErrorMessage(t('googleError'));
            setIsGoogleLoading(false);
        }
    }

    if (authSuccess && (status === 'loading' || status === 'authenticated')) {
        return (
            <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center gap-3 bg-background text-foreground">
                <Loader2 className="size-7 animate-spin text-primary" />
                <p className="text-sm font-medium text-muted-foreground">{t('redirecting')}</p>
            </div>
        );
    }

    return (
        <div className="min-h-[100dvh] w-full grid grid-cols-1 lg:grid-cols-2 bg-background text-foreground">
            {/* Cột trái (Form) - Leonardo.ai style */}
            <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-muted/20 px-4 py-12 pb-[max(3rem,env(safe-area-inset-bottom))] sm:px-8 lg:px-12 xl:px-16">
                <div className="w-full max-w-md space-y-6 rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-sm">
                    {/* Brand header */}
                    <div className="text-center space-y-2.5">
                        <Link href={`/${locale}`} className="inline-flex items-center gap-2 group mx-auto focus:outline-none">
                            <AppLogo
                                alt="FARNESE.AI Logo"
                                width={44}
                                height={44}
                                className="size-11 shadow-md ring-1 ring-border/50 group-hover:scale-105 transition-transform"
                            />
                        </Link>
                        <h1 className="text-[clamp(1.25rem,2.5vw+0.5rem,1.75rem)] font-semibold tracking-tight text-foreground">{t('title')}</h1>
                        <p className="text-xs text-zinc-600 dark:text-muted-foreground font-medium">
                            {t('subtitle')}
                        </p>
                    </div>

                    {/* Expired session notification — tăng độ tương phản rõ nét trên Light Mode, giữ nguyên Dark Mode */}
                    {isExpired && !errorMessage && (
                        <div className="flex items-center gap-2.5 rounded-xl border border-red-300 bg-red-50/90 dark:border-red-900/40 dark:bg-red-950/30 p-3.5 text-xs text-red-800 dark:text-red-300 shadow-xs animate-in fade-in duration-200">
                            <Clock className="size-4 shrink-0 text-red-600 dark:text-red-400" />
                            <span className="font-semibold">{t('expiredMessage')}</span>
                        </div>
                    )}

                    {/* Error alert */}
                    {errorMessage && (
                        <div role="alert" className="flex items-center gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 text-xs text-destructive animate-in fade-in duration-200">
                            <AlertCircle className="size-4 shrink-0 text-red-600 dark:text-destructive" />
                            <span className="font-semibold">{errorMessage}</span>
                        </div>
                    )}

                    {/* Google Sign In Button */}
                    <button
                        type="button"
                        onClick={handleGoogleSignIn}
                        disabled={isGoogleLoading || isLoading}
                        className="w-full flex items-center justify-center gap-3 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 dark:border-white/10 dark:bg-transparent dark:text-white dark:hover:bg-white/5 disabled:opacity-60"
                    >
                        {isGoogleLoading ? (
                            <>
                                <Loader2 className="size-4 animate-spin text-accent" />
                                <span>{t('googleLoading')}</span>
                            </>
                        ) : (
                            <>
                                <GoogleIcon />
                                <span>{t('googleSignIn')}</span>
                            </>
                        )}
                    </button>

                    {/* Divider */}
                    <div className="relative my-4 flex items-center justify-center">
                        <div className="absolute inset-0 flex items-center">
                            <div className="w-full border-t border-border" />
                        </div>
                        <span className="relative bg-card px-3 text-xs font-medium text-muted-foreground">
                            {t('divider')}
                        </span>
                    </div>

                    {/* Form */}
                    <form noValidate onSubmit={handleSubmit} className="space-y-4">
                        <div className="space-y-1.5">
                            <label htmlFor="login-email" className="text-sm font-medium text-foreground">{t('emailLabel')}</label>
                            <div className="relative">
                                <Mail className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-muted-foreground/60" />
                                <input
                                    type="email"
                                    id="login-email"
                                    value={email}
                                    onChange={(e) => { setEmail(e.target.value); setEmailError(''); setErrorMessage(''); }}
                                    onBlur={() => setEmailError(validateEmail(email))}
                                    placeholder="name@example.com"
                                    disabled={isLoading || isGoogleLoading}
                                    aria-invalid={Boolean(emailError)}
                                    aria-describedby={emailError ? 'login-email-error' : undefined}
                                    className={`w-full rounded-xl border bg-background py-2.5 pl-10 pr-4 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/60 focus-visible:ring-2 disabled:opacity-50 ${emailError ? 'border-destructive focus-visible:border-destructive focus-visible:ring-destructive/30' : 'border-input focus-visible:border-primary focus-visible:ring-primary/30'}`}
                                />
                            </div>
                            <p id="login-email-error" aria-live="polite" className="min-h-4 text-xs text-destructive">{emailError || '\u00a0'}</p>
                        </div>

                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <label htmlFor="login-password" className="text-sm font-medium text-foreground">{t('passwordLabel')}</label>
                                <Link href={`/${locale}/forgot-password`} className="text-xs text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">{t('forgotPassword')}</Link>
                            </div>
                            <div className="relative">
                                <Lock className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-muted-foreground/60" />
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    id="login-password"
                                    value={password}
                                    onChange={(e) => { setPassword(e.target.value); setPasswordError(''); setErrorMessage(''); }}
                                    onBlur={() => setPasswordError(validatePassword(password))}
                                    placeholder="••••••••"
                                    disabled={isLoading || isGoogleLoading}
                                    aria-invalid={Boolean(passwordError)}
                                    aria-describedby={passwordError ? 'login-password-error' : undefined}
                                    className={`w-full rounded-xl border bg-background py-2.5 pl-10 pr-11 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/60 focus-visible:ring-2 disabled:opacity-50 ${passwordError ? 'border-destructive focus-visible:border-destructive focus-visible:ring-destructive/30' : 'border-input focus-visible:border-primary focus-visible:ring-primary/30'}`}
                                />
                                <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? t('hidePassword') : t('showPassword')} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                                </button>
                            </div>
                            <p id="login-password-error" aria-live="polite" className="min-h-4 text-xs text-destructive">{passwordError || '\u00a0'}</p>
                        </div>

                        <button
                            type="submit"
                            disabled={isLoading || isGoogleLoading}
                            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {isLoading ? (
                                <>
                                    <Loader2 className="size-4 animate-spin text-accent" />
                                    <span>{t('submitLoading')}</span>
                                </>
                            ) : (
                                <>
                                    <LogIn className="size-4" />
                                    <span>{t('signIn')}</span>
                                </>
                            )}
                        </button>
                    </form>

                    {/* Footer link */}
                    <div className="text-center pt-2 space-y-4">
                        <p className="text-xs text-muted-foreground">
                            {t('noAccount')}{' '}
                            <Link
                                href={`/${locale}/register`}
                                className="font-bold text-primary hover:text-accent transition underline-offset-4 hover:underline"
                            >
                                {t('register')}
                            </Link>
                        </p>

                        {/* Terms & Privacy note */}
                        <p className="px-2 text-[11px] leading-relaxed text-muted-foreground">
                            {t('termsLead')}{' '}
                            <Link
                                href={`/${locale}/terms`}
                                className="text-zinc-900 dark:text-foreground font-semibold underline underline-offset-2 hover:text-primary transition"
                            >
                                {t('terms')}
                            </Link>{' '}
                            {t('and')}{' '}
                            <Link
                                href={`/${locale}/privacy`}
                                className="text-zinc-900 dark:text-foreground font-semibold underline underline-offset-2 hover:text-primary transition"
                            >
                                {t('privacy')}
                            </Link>{' '}
                            {t('termsTail')}
                        </p>
                    </div>
                </div>
            </div>

            {/* Cột phải (Ảnh studio - Leonardo.ai style) */}
            <div className="hidden lg:relative lg:block h-full min-h-[100dvh] w-full overflow-hidden bg-black">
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
                        <div className="absolute bottom-8 left-8 right-8 z-10 space-y-2 rounded-xl border border-white/10 bg-black/55 p-5 text-white backdrop-blur-md sm:p-6">
                            {/* Đường viền ánh sáng phản chiếu cạnh trên */}
                            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-black/10 dark:via-white/20 to-transparent pointer-events-none" />

                            <h2
                                className="text-xl font-semibold leading-snug text-white sm:text-2xl"
                                style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif' }}
                            >
                                {t('captionTitle')}
                            </h2>
                            <p className="text-xs leading-relaxed text-white/70 sm:text-sm">
                                {t('captionDescription')}
                            </p>
                        </div>
                    </div>
                ) : (
                    /* Placeholder gradient fallback khi không tải được ảnh */
                    <div className="relative flex h-full w-full flex-col items-center justify-center bg-zinc-950 p-12 text-center text-white">
                        <div className="mb-6 flex size-16 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-white/80">
                            <WandSparkles className="size-10" />
                        </div>
                        <h2
                            className="text-2xl font-bold text-foreground mb-2 font-serif"
                            style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif' }}
                        >
                            {t('studioTitle')}
                        </h2>
                        <p className="text-sm text-muted-foreground max-w-sm">
                            {t('studioDescription')}
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}
