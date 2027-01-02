'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import {
    User,
    Mail,
    Crown,
    Camera,
    Loader2,
    Save,
    CheckCircle2,
    AlertCircle,
    CreditCard,
    Zap,
    AlertTriangle,
    Trash2,
    X,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { useCredits } from '@/ui/CreditContext';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';

interface ToastState {
    type: 'success' | 'error';
    message: string;
}

type SettingsTab = 'profile' | 'subscription' | 'tokens';
type PrimaryUseId = 'personal' | 'work' | 'content' | 'explore';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
const PRIMARY_USE_STORAGE_KEY = 'farnese_primary_use_v1';

export default function ProfileSettingsPage() {
    const t = useTranslations('Settings');
    const { data: session, status, update: updateSession } = useSession();
    const { credits, isLoadingCredits } = useCredits();
    const params = useParams();
    const locale = (params?.locale as string) || 'vi';
    const isVi = locale === 'vi';

    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [activeTab, setActiveTab] = useState<SettingsTab>('profile');
    const [isProfileLoading, setIsProfileLoading] = useState(true);
    const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
    const [isSavingBasic, setIsSavingBasic] = useState(false);
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

    const [displayName, setDisplayName] = useState('');
    const [email, setEmail] = useState('');
    const [bio, setBio] = useState('');
    const [avatarUrl, setAvatarUrl] = useState('');
    const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
    const [avatarError, setAvatarError] = useState(false);
    const [primaryUse, setPrimaryUse] = useState<PrimaryUseId>('personal');

    const [toast, setToast] = useState<ToastState | null>(null);
    const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const showToast = (type: 'success' | 'error', message: string) => {
        setToast({ type, message });
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => setToast(null), 4000);
    };

    const extractApiError = (res: Response, data: Record<string, unknown> | null, fallback: string) => {
        if (data && typeof data.message === 'string' && data.message) return data.message;
        if (data && typeof data.title === 'string' && data.title) return data.title;
        if (data && data.errors && typeof data.errors === 'object') {
            const firstErr = Object.values(data.errors as Record<string, unknown[]>).flat()[0];
            if (typeof firstErr === 'string' && firstErr) return firstErr;
        }
        if (res.status === 401) {
            return isVi ? 'Phiên đăng nhập đã hết hạn (401). Vui lòng đăng nhập lại.' : 'Unauthorized (401). Please sign in again.';
        }
        return `${fallback} (${res.status})`;
    };

    const token = session?.accessToken || (session as unknown as { token?: string })?.token;

    useEffect(() => {
        const timer = setTimeout(() => {
            try {
                const saved = localStorage.getItem(PRIMARY_USE_STORAGE_KEY) as PrimaryUseId | null;
                if (saved && ['personal', 'work', 'content', 'explore'].includes(saved)) {
                    setPrimaryUse(saved);
                }
            } catch {
                // ignore
            }
        }, 0);
        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        if (status === 'loading') return;
        const timer = setTimeout(() => {
            if (!session?.user) {
                setIsProfileLoading(false);
                return;
            }

            setDisplayName(session.user.name || '');
            setEmail(session.user.email || '');
            setAvatarUrl(session.user.avatarUrl || session.user.image || '');
            setBio(session.user.bio || '');

            if (!token) {
                setIsProfileLoading(false);
                return;
            }

            setIsProfileLoading(true);
            fetch(`${API_BASE}/api/users/profile`, {
                headers: { Authorization: `Bearer ${token}` },
            })
                .then(async (res) => {
                    if (handleUnauthorized401(res.status)) return null;
                    if (!res.ok) return null;
                    return res.json();
                })
                .then((data) => {
                    if (!data) return;
                    setDisplayName(data.fullName ?? data.FullName ?? session.user?.name ?? '');
                    setEmail(data.email ?? data.Email ?? session.user?.email ?? '');
                    setBio(data.bio ?? data.Bio ?? '');
                    setAvatarUrl(data.avatarUrl ?? data.AvatarUrl ?? session.user?.image ?? '');
                })
                .catch(() => {
                    // fallback to session values
                })
                .finally(() => setIsProfileLoading(false));
        }, 0);

        return () => clearTimeout(timer);
    }, [status, session?.user, token]);

    useEffect(() => {
        return () => {
            if (avatarPreview?.startsWith('blob:')) {
                URL.revokeObjectURL(avatarPreview);
            }
        };
    }, [avatarPreview]);

    if (status === 'loading' || (status === 'authenticated' && isProfileLoading)) {
        return (
            <div className="min-h-full bg-background p-4 md:p-8">
                <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-4 gap-6">
                    <div className="h-80 rounded-3xl bg-muted/50 animate-pulse" />
                    <div className="lg:col-span-3 space-y-5">
                        <div className="h-10 w-48 rounded-xl bg-muted/50 animate-pulse" />
                        <div className="h-56 rounded-2xl bg-muted/50 animate-pulse" />
                        <div className="h-40 rounded-2xl bg-muted/50 animate-pulse" />
                    </div>
                </div>
            </div>
        );
    }

    if (status === 'unauthenticated' || !session?.user) {
        return (
            <div className="min-h-full bg-background flex items-center justify-center p-4">
                <Card className="w-full max-w-md p-8 text-center space-y-4">
                    <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-pink-500/10 text-pink-500">
                        <User className="size-6" />
                    </div>
                    <h1 className="text-lg font-bold text-foreground">
                        {isVi ? 'Chưa đăng nhập' : 'Not signed in'}
                    </h1>
                    <p className="text-xs text-muted-foreground">
                        {isVi
                            ? 'Vui lòng đăng nhập để cài đặt hồ sơ cá nhân.'
                            : 'Please sign in to manage your profile settings.'}
                    </p>
                    <Link
                        href={`/${locale}/login`}
                        className="inline-flex items-center justify-center rounded-xl bg-pink-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-pink-500 transition"
                    >
                        {isVi ? 'Đăng nhập ngay' : 'Sign in'}
                    </Link>
                </Card>
            </div>
        );
    }

    const role = session.user.role || 'Personal';
    const accountTier = role.toLowerCase() === 'free' ? 'Personal' : role;
    const effectiveAvatar = avatarPreview || avatarUrl;
    const initial = (displayName.trim().charAt(0) || email.trim().charAt(0) || 'U').toUpperCase();

    const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!token) {
            showToast('error', isVi ? 'Thiếu phiên xác thực. Vui lòng đăng nhập lại.' : 'Missing authentication token.');
            return;
        }

        const localBlobUrl = URL.createObjectURL(file);
        setAvatarPreview(localBlobUrl);
        setAvatarError(false);
        setIsUploadingAvatar(true);

        try {
            const formData = new FormData();
            formData.append('file', file);

            const res = await fetch(`${API_BASE}/api/users/avatar`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
                body: formData,
            });

            const data = await res.json().catch(() => null);
            if (!res.ok) {
                if (handleUnauthorized401(res.status)) return;
                throw new Error(data?.message || (isVi ? 'Không thể tải ảnh lên.' : 'Failed to upload avatar.'));
            }

            const uploadedUrl = data?.avatarUrl ?? data?.AvatarUrl;
            if (uploadedUrl) {
                setAvatarUrl(uploadedUrl);
                setAvatarPreview(null);
                setAvatarError(false);
                await updateSession({
                    ...session,
                    user: {
                        ...session.user,
                        avatarUrl: uploadedUrl,
                        image: uploadedUrl,
                    },
                });
            }
            showToast('success', data?.message || (isVi ? 'Đã cập nhật ảnh đại diện mới.' : 'Avatar updated successfully.'));
        } catch (err) {
            setAvatarPreview(null);
            const msg = err instanceof Error ? err.message : (isVi ? 'Lỗi khi tải ảnh lên.' : 'Avatar upload failed.');
            showToast('error', msg);
        } finally {
            setIsUploadingAvatar(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleSaveBasicInfo = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!displayName.trim()) {
            showToast('error', isVi ? 'Tên hiển thị không được để trống.' : 'Username is required.');
            return;
        }
        if (!token) {
            showToast('error', isVi ? 'Phiên đăng nhập đã hết hạn.' : 'Session expired.');
            return;
        }

        setIsSavingBasic(true);
        try {
            const res = await fetch(`${API_BASE}/api/users/profile`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    fullName: displayName.trim(),
                    bio: bio.trim(),
                    avatarUrl: avatarUrl || null,
                }),
            });

            const data = await res.json().catch(() => null);
            if (!res.ok) {
                throw new Error(extractApiError(res, data, isVi ? 'Không thể lưu thông tin hồ sơ' : 'Failed to update profile'));
            }

            await updateSession({
                ...session,
                user: {
                    ...session.user,
                    name: displayName.trim(),
                    bio: bio.trim(),
                    avatarUrl: avatarUrl || null,
                    image: avatarUrl || session.user.image,
                },
            });

            showToast('success', data?.message || (isVi ? 'Đã lưu thông tin cá nhân.' : 'Profile saved successfully.'));
        } catch (err) {
            const msg = err instanceof Error ? err.message : (isVi ? 'Lưu thông tin thất bại.' : 'Update failed.');
            showToast('error', msg);
        } finally {
            setIsSavingBasic(false);
        }
    };

    const handleSelectPrimaryUse = (useId: PrimaryUseId) => {
        setPrimaryUse(useId);
        try {
            localStorage.setItem(PRIMARY_USE_STORAGE_KEY, useId);
        } catch {
            // ignore
        }
    };

    const primaryUseOptions: { id: PrimaryUseId; label: string }[] = [
        { id: 'personal', label: t('usePersonal') },
        { id: 'work', label: t('useWork') },
        { id: 'content', label: t('useContent') },
        { id: 'explore', label: t('useExplore') },
    ];

    const settingsNav: { id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
        { id: 'profile', label: t('yourProfile'), icon: User },
        { id: 'subscription', label: t('subscription'), icon: CreditCard },
        { id: 'tokens', label: t('tokenHistory'), icon: Zap },
    ];

    return (
        <div className="min-h-full bg-background text-foreground">
            {/* Toast */}
            {toast && (
                <div
                    role="status"
                    className={`fixed top-5 right-5 z-50 flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-medium shadow-xl border backdrop-blur-xl animate-in fade-in slide-in-from-top-3 duration-200 ${
                        toast.type === 'success'
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-500'
                            : 'bg-destructive/15 border-destructive/30 text-destructive'
                    }`}
                >
                    {toast.type === 'success' ? <CheckCircle2 className="size-4 shrink-0" /> : <AlertCircle className="size-4 shrink-0" />}
                    <span>{toast.message}</span>
                    <button type="button" onClick={() => setToast(null)} className="ml-1 opacity-70 hover:opacity-100 cursor-pointer">
                        <X className="size-3.5" />
                    </button>
                </div>
            )}

            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
                    {/* ── Cột trái: Floating Settings Sidebar ── */}
                    <aside className="lg:col-span-1 rounded-3xl border border-black/10 dark:border-white/10 bg-white/85 dark:bg-zinc-900/50 backdrop-blur-xl p-5 shadow-xl space-y-6 lg:sticky lg:top-8">
                        {/* User Summary */}
                        <div className="flex flex-col items-center text-center gap-3 pb-5 border-b border-black/10 dark:border-white/10">
                            <div className="relative group">
                                <div className="size-20 rounded-full overflow-hidden ring-2 ring-pink-500/40 bg-gradient-to-br from-pink-500 to-fuchsia-600 flex items-center justify-center text-white text-xl font-bold shadow-md">
                                    {effectiveAvatar && !avatarError ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                            src={effectiveAvatar}
                                            alt={displayName || 'Avatar'}
                                            onError={() => setAvatarError(true)}
                                            className="size-full object-cover"
                                        />
                                    ) : (
                                        <span>{initial}</span>
                                    )}
                                </div>
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp"
                                    onChange={handleAvatarFileChange}
                                    className="hidden"
                                />
                                <button
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={isUploadingAvatar}
                                    aria-label="Upload avatar"
                                    className="absolute -bottom-1 -right-1 flex size-7 items-center justify-center rounded-full bg-pink-600 hover:bg-pink-500 text-white shadow-md ring-2 ring-background transition cursor-pointer disabled:opacity-60"
                                >
                                    {isUploadingAvatar ? <Loader2 className="size-3.5 animate-spin" /> : <Camera className="size-3.5" />}
                                </button>
                            </div>

                            <div className="min-w-0 w-full space-y-1">
                                <p className="text-sm font-bold text-foreground truncate">
                                    {displayName || email.split('@')[0]}
                                </p>
                                <span className="inline-flex items-center gap-1 rounded-full bg-pink-500/15 border border-pink-500/30 px-2.5 py-0.5 text-[10px] font-semibold text-pink-500">
                                    <Crown className="size-3" />
                                    <span>{accountTier}</span>
                                </span>
                            </div>
                        </div>

                        {/* Settings Nav Tabs */}
                        <nav className="flex flex-col gap-1.5">
                            {settingsNav.map(({ id, label, icon: Icon }) => {
                                const active = activeTab === id;
                                return (
                                    <button
                                        key={id}
                                        type="button"
                                        onClick={() => setActiveTab(id)}
                                        className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium transition cursor-pointer text-left ${
                                            active
                                                ? 'bg-pink-500/15 text-pink-600 dark:text-pink-400 font-semibold ring-1 ring-pink-500/30'
                                                : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground'
                                        }`}
                                    >
                                        <Icon className="size-4 shrink-0" />
                                        <span className="truncate">{label}</span>
                                    </button>
                                );
                            })}
                        </nav>
                    </aside>

                    {/* ── Cột phải: Nội dung chính ── */}
                    <main className="lg:col-span-3 space-y-6 min-w-0">
                        {activeTab === 'profile' && (
                            <>
                                <div>
                                    <h1 className="text-2xl font-bold tracking-tight">{t('yourProfile')}</h1>
                                    <p className="text-xs text-muted-foreground mt-1">
                                        {isVi
                                            ? 'Quản lý thông tin tài khoản và tùy chọn sử dụng Farnese.AI'
                                            : 'Manage your account details and preferences'}
                                    </p>
                                </div>

                                {/* Card 1: Email (read-only) & Username */}
                                <form onSubmit={handleSaveBasicInfo}>
                                    <Card className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/85 dark:bg-zinc-900/50 shadow-sm">
                                        <CardHeader>
                                            <CardTitle className="text-base">{t('yourProfile')}</CardTitle>
                                            <CardDescription>
                                                {isVi ? 'Thông tin định danh tài khoản của bạn' : 'Your account identity details'}
                                            </CardDescription>
                                        </CardHeader>
                                        <CardContent className="space-y-4">
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                                                    <Mail className="size-3.5" />
                                                    <span>{t('emailLabel')}</span>
                                                </label>
                                                <input
                                                    type="email"
                                                    value={email}
                                                    readOnly
                                                    disabled
                                                    className="w-full rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 text-sm text-muted-foreground cursor-not-allowed"
                                                />
                                            </div>

                                            <div className="space-y-1.5">
                                                <label className="text-xs font-medium text-foreground flex items-center gap-1.5">
                                                    <User className="size-3.5 text-pink-500" />
                                                    <span>{t('usernameLabel')}</span>
                                                </label>
                                                <input
                                                    type="text"
                                                    value={displayName}
                                                    onChange={(e) => setDisplayName(e.target.value)}
                                                    placeholder={isVi ? 'Nhập tên hiển thị...' : 'Enter username...'}
                                                    className="w-full rounded-xl border border-input bg-background/80 px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-500/20 transition"
                                                />
                                            </div>
                                        </CardContent>
                                        <CardFooter className="justify-end border-t border-black/5 dark:border-white/5 pt-4">
                                            <button
                                                type="submit"
                                                disabled={isSavingBasic}
                                                className="inline-flex items-center gap-2 rounded-xl bg-pink-600 hover:bg-pink-500 px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm shadow-pink-600/25 transition disabled:opacity-50 cursor-pointer"
                                            >
                                                {isSavingBasic ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                                                <span>{t('save')}</span>
                                            </button>
                                        </CardFooter>
                                    </Card>
                                </form>

                                {/* Card 2: What are you primarily using Farnese.AI for? */}
                                <Card className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/85 dark:bg-zinc-900/50 shadow-sm">
                                    <CardHeader>
                                        <CardTitle className="text-base">{t('primaryUseTitle')}</CardTitle>
                                        <CardDescription>
                                            {isVi
                                                ? 'Giúp Farnese cá nhân hóa trải nghiệm phù hợp nhất với bạn'
                                                : 'Helps Farnese personalize your studio experience'}
                                        </CardDescription>
                                    </CardHeader>
                                    <CardContent>
                                        <div className="flex flex-wrap gap-2.5">
                                            {primaryUseOptions.map((opt) => {
                                                const active = primaryUse === opt.id;
                                                return (
                                                    <button
                                                        key={opt.id}
                                                        type="button"
                                                        onClick={() => handleSelectPrimaryUse(opt.id)}
                                                        className={`rounded-full px-4 py-2 text-xs sm:text-sm font-medium border transition cursor-pointer ${
                                                            active
                                                                ? 'bg-pink-600 text-white border-pink-500 shadow-sm shadow-pink-600/25'
                                                                : 'bg-background/60 text-foreground/80 border-border hover:bg-muted hover:text-foreground'
                                                        }`}
                                                    >
                                                        {opt.label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </CardContent>
                                </Card>

                                {/* Card 3: Danger Zone */}
                                <Card className="rounded-2xl border border-rose-500/30 bg-rose-500/5 dark:bg-zinc-900/50 shadow-sm">
                                    <CardHeader>
                                        <CardTitle className="text-base text-rose-500 flex items-center gap-2">
                                            <AlertTriangle className="size-4" />
                                            <span>{t('dangerZone')}</span>
                                        </CardTitle>
                                        <CardDescription>{t('dangerDesc')}</CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-3">
                                        {!deleteConfirmOpen ? (
                                            <button
                                                type="button"
                                                onClick={() => setDeleteConfirmOpen(true)}
                                                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-xs sm:text-sm font-semibold text-white transition cursor-pointer"
                                            >
                                                <Trash2 className="size-4" />
                                                <span>{t('deleteAccount')}</span>
                                            </button>
                                        ) : (
                                            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
                                                <p className="text-xs text-rose-500 font-medium">
                                                    {isVi
                                                        ? 'Tính năng tự xóa tài khoản đang được bảo vệ trong bản Beta. Vui lòng liên hệ quản trị viên nếu cần hỗ trợ.'
                                                        : 'Self-serve account deletion is protected during Beta. Please contact support for assistance.'}
                                                </p>
                                                <button
                                                    type="button"
                                                    onClick={() => setDeleteConfirmOpen(false)}
                                                    className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition cursor-pointer"
                                                >
                                                    {isVi ? 'Đóng' : 'Close'}
                                                </button>
                                            </div>
                                        )}
                                    </CardContent>
                                </Card>
                            </>
                        )}

                        {activeTab === 'subscription' && (
                            <Card className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/85 dark:bg-zinc-900/50 shadow-sm">
                                <CardHeader>
                                    <CardTitle className="text-lg">{t('subscription')}</CardTitle>
                                    <CardDescription>
                                        {isVi ? 'Thông tin gói dịch vụ hiện tại của bạn' : 'Your current plan and billing overview'}
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-background/60 p-4">
                                        <div>
                                            <p className="text-xs text-muted-foreground">{isVi ? 'Gói hiện tại' : 'Current Plan'}</p>
                                            <p className="text-lg font-bold text-foreground mt-0.5">{accountTier}</p>
                                        </div>
                                        <Link
                                            href={`/${locale}/#pricing`}
                                            className="inline-flex items-center gap-2 rounded-xl bg-pink-600 hover:bg-pink-500 px-4 py-2 text-xs font-semibold text-white transition"
                                        >
                                            <Crown className="size-4" />
                                            <span>{isVi ? 'Xem bảng giá' : 'View Plans'}</span>
                                        </Link>
                                    </div>
                                </CardContent>
                            </Card>
                        )}

                        {activeTab === 'tokens' && (
                            <Card className="rounded-2xl border border-black/10 dark:border-white/10 bg-white/85 dark:bg-zinc-900/50 shadow-sm">
                                <CardHeader>
                                    <CardTitle className="text-lg">{t('tokenHistory')}</CardTitle>
                                    <CardDescription>
                                        {isVi ? 'Số dư Credit hiện có trong tài khoản' : 'Available credit balance in your workspace'}
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                    <div className="flex items-center justify-between rounded-xl border border-border bg-background/60 p-4">
                                        <div className="flex items-center gap-3">
                                            <div className="flex size-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500">
                                                <Zap className="size-5 fill-amber-500/30" />
                                            </div>
                                            <div>
                                                <p className="text-xs text-muted-foreground">Credits</p>
                                                <p className="text-xl font-bold font-mono">
                                                    {credits !== null ? credits : (isLoadingCredits ? '...' : (session.user.credits ?? 0))}
                                                </p>
                                            </div>
                                        </div>
                                        <Link
                                            href={`/${locale}/library`}
                                            className="rounded-xl border border-border px-3.5 py-2 text-xs font-medium hover:bg-muted transition"
                                        >
                                            {isVi ? 'Mở thư viện' : 'Open Library'}
                                        </Link>
                                    </div>
                                </CardContent>
                            </Card>
                        )}
                    </main>
                </div>
            </div>
        </div>
    );
}
