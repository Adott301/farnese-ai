'use client';

import { useState, useRef } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Mail, ArrowLeft, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { AppLogo } from '@/components/ui/app-logo';
import { AuthStudioPanel } from '@/components/auth/AuthStudioPanel';

export default function ForgotPasswordPage() {
  const t = useTranslations('forgotPassword');
  const params = useParams();
  const locale = (params?.locale as string) || 'vi';

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [serverError, setServerError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const submitLockRef = useRef(false);

  const validateEmail = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return t('emailRequired');
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? '' : t('emailInvalid');
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitLockRef.current) return;
    setServerError('');

    const nextError = validateEmail(email);
    setEmailError(nextError);
    if (nextError) return;

    submitLockRef.current = true;
    setIsLoading(true);
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
      const res = await fetch(`${apiBase}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), locale }),
      });

      if (res.status === 429) {
        setServerError(t('rateLimited'));
        return;
      }

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setServerError(data?.message || t('connectionError'));
        return;
      }

      setIsSubmitted(true);
    } catch {
      setServerError(t('connectionError'));
    } finally {
      submitLockRef.current = false;
      setIsLoading(false);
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

          {serverError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-xs text-destructive"
            >
              <AlertCircle className="size-4 shrink-0" />
              <span className="font-medium">{serverError}</span>
            </div>
          )}

          {isSubmitted ? (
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

              <button
                type="button"
                onClick={() => {
                  setIsSubmitted(false);
                  setServerError('');
                }}
                className="w-full rounded-xl border border-border bg-background py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer"
              >
                {t('sendAnother')}
              </button>
            </div>
          ) : (
            <form noValidate onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="forgot-email" className="text-sm font-medium text-foreground">
                  {t('emailLabel')}
                </label>
                <div className="relative">
                  <Mail className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    id="forgot-email"
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setEmailError('');
                      setServerError('');
                    }}
                    onBlur={() => setEmailError(validateEmail(email))}
                    placeholder={t('emailPlaceholder')}
                    disabled={isLoading}
                    aria-invalid={Boolean(emailError)}
                    aria-describedby={emailError ? 'forgot-email-error' : undefined}
                    className={`w-full rounded-xl border bg-background py-2.5 pl-10 pr-4 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/60 focus-visible:ring-2 disabled:opacity-50 ${
                      emailError
                        ? 'border-destructive focus-visible:border-destructive focus-visible:ring-destructive/30'
                        : 'border-input focus-visible:border-primary focus-visible:ring-primary/30'
                    }`}
                  />
                </div>
                <p id="forgot-email-error" aria-live="polite" className="min-h-4 text-xs text-destructive">
                  {emailError || '\u00a0'}
                </p>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    <span>{t('submitting')}</span>
                  </>
                ) : (
                  <span>{t('submitButton')}</span>
                )}
              </button>
            </form>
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
