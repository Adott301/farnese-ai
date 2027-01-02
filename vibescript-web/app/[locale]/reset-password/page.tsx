'use client';

import { Suspense, useState, useEffect, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Lock, Eye, EyeOff, Loader2, CheckCircle2, AlertCircle, ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { AppLogo } from '@/components/ui/app-logo';
import { AuthStudioPanel } from '@/components/auth/AuthStudioPanel';

function ResetPasswordInner() {
  const t = useTranslations('resetPassword');
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const locale = (params?.locale as string) || 'vi';

  const token = searchParams.get('token') ?? '';
  const email = searchParams.get('email') ?? '';
  const hasParams = Boolean(token && email);

  const [verifyState, setVerifyState] = useState<'verifying' | 'valid' | 'invalid'>(() =>
    hasParams ? 'verifying' : 'invalid'
  );
  const [verifyError, setVerifyError] = useState(() => (hasParams ? '' : t('invalidMessage')));

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [passwordError, setPasswordError] = useState('');
  const [confirmError, setConfirmError] = useState('');
  const [serverError, setServerError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (!hasParams) return;
    let cancelled = false;

    const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
    (async () => {
      try {
        const res = await fetch(
          `${apiBase}/api/auth/verify-reset-token?token=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`
        );
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || !data?.valid) {
          setVerifyState('invalid');
          setVerifyError(data?.message || t('invalidMessage'));
          return;
        }
        setVerifyState('valid');
      } catch {
        if (cancelled) return;
        setVerifyState('invalid');
        setVerifyError(t('connectionError'));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [hasParams, token, email, t]);

  useEffect(() => {
    if (!isSuccess) return;
    const timer = setTimeout(() => {
      router.replace(`/${locale}/login`);
    }, 3000);
    return () => clearTimeout(timer);
  }, [isSuccess, locale, router]);

  const validatePassword = (value: string) => {
    if (!value) return t('passwordRequired');
    if (value.length < 8) return t('passwordTooShort');
    if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return t('passwordWeak');
    return '';
  };

  const validateConfirm = (value: string, target: string) => {
    if (!value) return t('confirmRequired');
    if (value !== target) return t('passwordMismatch');
    return '';
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitLockRef.current) return;
    setServerError('');

    const nextPwError = validatePassword(newPassword);
    const nextConfirmError = validateConfirm(confirmPassword, newPassword);
    setPasswordError(nextPwError);
    setConfirmError(nextConfirmError);
    if (nextPwError || nextConfirmError) return;

    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
      const res = await fetch(`${apiBase}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, token, newPassword }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setServerError(data?.message || t('invalidMessage'));
        return;
      }

      setIsSuccess(true);
    } catch {
      setServerError(t('connectionError'));
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-[100dvh] w-full grid grid-cols-1 lg:grid-cols-2 bg-background text-foreground">
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-muted/20 px-4 py-12 pb-[max(3rem,env(safe-area-inset-bottom))] sm:px-8 lg:px-12 xl:px-16">
        <div className="w-full max-w-md space-y-6 rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-sm">
          {/* Header */}
          <div className="text-center space-y-2">
            <Link
              href={`/${locale}`}
              className="inline-flex items-center justify-center mx-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-2xl"
            >
              <AppLogo
                alt="FARNESE.AI Logo"
                width={44}
                height={44}
                className="size-11 ring-1 ring-border/50"
              />
            </Link>
            <h1 className="text-[clamp(1.25rem,2.5vw+0.5rem,1.75rem)] font-semibold tracking-tight text-foreground">
              {t('title')}
            </h1>
            <p className="text-xs text-muted-foreground font-medium">
              {t('subtitle')}
            </p>
          </div>

          {verifyState === 'verifying' ? (
            <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
              <Loader2 className="size-6 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">{t('verifying')}</p>
            </div>
          ) : verifyState === 'invalid' ? (
            <div className="space-y-4">
              <div
                role="alert"
                className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 space-y-2"
              >
                <div className="flex items-center gap-2 text-destructive">
                  <AlertCircle className="size-4 shrink-0" />
                  <h2 className="text-sm font-semibold">{t('invalidTitle')}</h2>
                </div>
                <p className="text-xs leading-relaxed text-destructive/90">
                  {verifyError || t('invalidMessage')}
                </p>
              </div>

              <Link
                href={`/${locale}/forgot-password`}
                className="flex w-full items-center justify-center rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {t('requestNewLink')}
              </Link>
            </div>
          ) : isSuccess ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-2">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="size-4 shrink-0" />
                  <h2 className="text-sm font-semibold">{t('successTitle')}</h2>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t('successMessage')}
                </p>
              </div>

              <Link
                href={`/${locale}/login`}
                className="flex w-full items-center justify-center rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {t('goToLoginNow')}
              </Link>
            </div>
          ) : (
            <>
              {serverError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-xs text-destructive"
                >
                  <AlertCircle className="size-4 shrink-0" />
                  <span className="font-medium">{serverError}</span>
                </div>
              )}

              <form noValidate onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <label htmlFor="reset-password" className="text-sm font-medium text-foreground">
                    {t('newPasswordLabel')}
                  </label>
                  <div className="relative">
                    <Lock className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <input
                      id="reset-password"
                      type={showNewPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewPassword(val);
                        setPasswordError('');
                        setServerError('');
                        if (confirmPassword) {
                          setConfirmError(validateConfirm(confirmPassword, val));
                        }
                      }}
                      onBlur={() => setPasswordError(validatePassword(newPassword))}
                      placeholder="••••••••"
                      disabled={isSubmitting}
                      aria-invalid={Boolean(passwordError)}
                      aria-describedby={passwordError ? 'reset-password-error' : undefined}
                      className={`w-full rounded-xl border bg-background py-2.5 pl-10 pr-11 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/60 focus-visible:ring-2 disabled:opacity-50 ${
                        passwordError
                          ? 'border-destructive focus-visible:border-destructive focus-visible:ring-destructive/30'
                          : 'border-input focus-visible:border-primary focus-visible:ring-primary/30'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      aria-label={showNewPassword ? t('hidePassword') : t('showPassword')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      {showNewPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  <p id="reset-password-error" aria-live="polite" className="min-h-4 text-xs text-destructive">
                    {passwordError || '\u00a0'}
                  </p>
                </div>

                <div className="space-y-2">
                  <label htmlFor="reset-confirm-password" className="text-sm font-medium text-foreground">
                    {t('confirmPasswordLabel')}
                  </label>
                  <div className="relative">
                    <Lock className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <input
                      id="reset-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        setConfirmError('');
                        setServerError('');
                      }}
                      onBlur={() => setConfirmError(validateConfirm(confirmPassword, newPassword))}
                      placeholder="••••••••"
                      disabled={isSubmitting}
                      aria-invalid={Boolean(confirmError)}
                      aria-describedby={confirmError ? 'reset-confirm-error' : undefined}
                      className={`w-full rounded-xl border bg-background py-2.5 pl-10 pr-11 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/60 focus-visible:ring-2 disabled:opacity-50 ${
                        confirmError
                          ? 'border-destructive focus-visible:border-destructive focus-visible:ring-destructive/30'
                          : 'border-input focus-visible:border-primary focus-visible:ring-primary/30'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      aria-label={showConfirmPassword ? t('hidePassword') : t('showPassword')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      {showConfirmPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  <p id="reset-confirm-error" aria-live="polite" className="min-h-4 text-xs text-destructive">
                    {confirmError || '\u00a0'}
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      <span>{t('submitting')}</span>
                    </>
                  ) : (
                    <span>{t('submitButton')}</span>
                  )}
                </button>
              </form>
            </>
          )}

          <div className="pt-2 text-center">
            <Link
              href={`/${locale}/login`}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <ArrowLeft className="size-3.5" />
              <span>{t('backToLogin')}</span>
            </Link>
          </div>
        </div>
      </div>

      <AuthStudioPanel />
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] w-full flex items-center justify-center bg-background text-sm text-muted-foreground">
          Loading…
        </div>
      }
    >
      <ResetPasswordInner />
    </Suspense>
  );
}
