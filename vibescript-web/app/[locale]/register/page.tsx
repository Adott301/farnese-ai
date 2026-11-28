'use client';

import { useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { signIn } from 'next-auth/react';
import Link from 'next/link';
import Image from 'next/image';
import { User, Mail, Lock, UserPlus, Loader2, AlertCircle, WandSparkles } from 'lucide-react';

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

export default function RegisterPage() {
    const router = useRouter();
    const params = useParams();
    const locale = (params?.locale as string) || 'vi';

    const [fullName, setFullName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [isGoogleLoading, setIsGoogleLoading] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setErrorMessage('');

        if (!fullName.trim() || !email.trim() || !password) {
            setErrorMessage('Vui lòng điền đầy đủ các thông tin bắt buộc.');
            return;
        }

        if (password.length < 6) {
            setErrorMessage('Mật khẩu phải có độ dài ít nhất 6 ký tự.');
            return;
        }

        if (password !== confirmPassword) {
            setErrorMessage('Mật khẩu xác nhận không khớp.');
            return;
        }

        setIsLoading(true);

        try {
            const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
            const res = await fetch(`${backendUrl}/api/auth/register`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    email: email.trim(),
                    password,
                    fullName: fullName.trim(),
                }),
            });

            if (!res.ok) {
                const data = await res.json().catch(() => null);
                throw new Error(data?.message || 'Đăng ký không thành công. Email có thể đã được sử dụng.');
            }

            // Đăng ký thành công -> Tự động đăng nhập qua NextAuth
            const signInRes = await signIn('credentials', {
                email: email.trim(),
                password,
                redirect: false,
            });

            if (signInRes?.error) {
                router.push(`/${locale}/login`);
                return;
            }

            // Đăng ký thành công -> Chuyển hướng về Landing Page (trang chủ)
            router.push(`/${locale}`);
            router.refresh();
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : 'Đã có lỗi xảy ra trong quá trình đăng ký.';
            setErrorMessage(msg);
            setIsLoading(false);
        }
    }

    async function handleGoogleSignIn() {
        setErrorMessage('');
        setIsGoogleLoading(true);
        try {
            await signIn('google', { callbackUrl: `/${locale}` });
        } catch {
            setErrorMessage('Đã có lỗi xảy ra khi kết nối với Google.');
            setIsGoogleLoading(false);
        }
    }

    return (
        <div className="min-h-[100dvh] flex items-center justify-center px-4 py-16 sm:py-20">
            <div className="w-full max-w-md space-y-6 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-xl">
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
                        Đăng ký FARNESE.AI
                    </h1>
                    <p className="text-xs text-muted-foreground">
                        Bắt đầu tạo kịch bản radio và giọng đọc chuyên nghiệp miễn phí
                    </p>
                </div>

                {/* Error alert */}
                {errorMessage && (
                    <div className="flex items-center gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive animate-in fade-in duration-200">
                        <AlertCircle className="size-4 shrink-0" />
                        <span>{errorMessage}</span>
                    </div>
                )}

                {/* Google Sign In Button */}
                <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={isGoogleLoading || isLoading}
                    className="w-full flex items-center justify-center gap-3 rounded-xl border border-border bg-secondary/60 py-2.5 px-4 text-sm font-medium text-foreground transition hover:bg-secondary hover:border-primary/30 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 disabled:hover:translate-y-0"
                >
                    {isGoogleLoading ? (
                        <>
                            <Loader2 className="size-4 animate-spin text-accent" />
                            <span>Đang kết nối Google...</span>
                        </>
                    ) : (
                        <>
                            <GoogleIcon />
                            <span>Đăng ký nhanh bằng Google</span>
                        </>
                    )}
                </button>

                {/* Divider */}
                <div className="relative my-4 flex items-center justify-center">
                    <div className="absolute inset-0 flex items-center">
                        <div className="w-full border-t border-border" />
                    </div>
                    <span className="relative bg-card px-3 text-[11px] uppercase tracking-wider text-muted-foreground">
                        hoặc đăng ký bằng email
                    </span>
                </div>

                {/* Form */}
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                        <label className="text-xs font-medium text-foreground/80">Họ và tên</label>
                        <div className="relative">
                            <User className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
                            <input
                                type="text"
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                                placeholder="Nguyễn Văn A"
                                required
                                disabled={isLoading || isGoogleLoading}
                                className="w-full rounded-xl border border-input bg-background/50 pl-10 pr-4 py-2.5 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:opacity-50"
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-xs font-medium text-foreground/80">Email</label>
                        <div className="relative">
                            <Mail className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
                            <input
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="name@example.com"
                                required
                                disabled={isLoading || isGoogleLoading}
                                className="w-full rounded-xl border border-input bg-background/50 pl-10 pr-4 py-2.5 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:opacity-50"
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-xs font-medium text-foreground/80">Mật khẩu (ít nhất 6 ký tự)</label>
                        <div className="relative">
                            <Lock className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
                            <input
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="••••••••"
                                required
                                minLength={6}
                                disabled={isLoading || isGoogleLoading}
                                className="w-full rounded-xl border border-input bg-background/50 pl-10 pr-4 py-2.5 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:opacity-50"
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-xs font-medium text-foreground/80">Xác nhận mật khẩu</label>
                        <div className="relative">
                            <Lock className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
                            <input
                                type="password"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                placeholder="••••••••"
                                required
                                minLength={6}
                                disabled={isLoading || isGoogleLoading}
                                className="w-full rounded-xl border border-input bg-background/50 pl-10 pr-4 py-2.5 text-sm text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 disabled:opacity-50"
                            />
                        </div>
                    </div>

                    <button
                        type="submit"
                        disabled={isLoading || isGoogleLoading}
                        className="w-full mt-2 flex items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground shadow-[0_0_20px_var(--glow)] transition hover:-translate-y-0.5 disabled:opacity-60 disabled:hover:translate-y-0"
                    >
                        {isLoading ? (
                            <>
                                <Loader2 className="size-4 animate-spin text-accent" />
                                <span>Đang đăng ký...</span>
                            </>
                        ) : (
                            <>
                                <UserPlus className="size-4" />
                                <span>Tạo tài khoản</span>
                            </>
                        )}
                    </button>
                </form>

                {/* Footer link */}
                <div className="text-center pt-2 space-y-4">
                    <p className="text-xs text-muted-foreground">
                        Đã có tài khoản?{' '}
                        <Link
                            href={`/${locale}/login`}
                            className="font-medium text-primary hover:text-accent transition underline-offset-4 hover:underline"
                        >
                            Đăng nhập
                        </Link>
                    </p>

                    {/* Terms & Privacy note */}
                    <p className="text-[11px] leading-relaxed text-muted-foreground/80 px-2">
                        Bằng việc tiếp tục, bạn đồng ý với{' '}
                        <Link
                            href={`/${locale}/terms`}
                            className="text-foreground underline underline-offset-2 hover:text-primary transition"
                        >
                            Điều khoản dịch vụ
                        </Link>{' '}
                        và{' '}
                        <Link
                            href={`/${locale}/privacy`}
                            className="text-foreground underline underline-offset-2 hover:text-primary transition"
                        >
                            Chính sách bảo mật
                        </Link>{' '}
                        của chúng tôi.
                    </p>
                </div>
            </div>
        </div>
    );
}
