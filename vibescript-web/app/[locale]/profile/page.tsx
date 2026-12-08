'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useSession, signOut } from 'next-auth/react';
import {
    User,
    Mail,
    Shield,
    Crown,
    Sparkles,
    Camera,
    Loader2,
    Save,
    Sliders,
    Lock,
    Eye,
    EyeOff,
    CheckCircle2,
    AlertCircle,
    ArrowLeft,
    LogOut,
    Radio,
    Volume2,
    X,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { radioScriptOptions } from '@/hooks/useRadioScript';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';

interface VoiceOption {
    voiceId: string;
    name: string;
    isPremium: boolean;
}

interface ToastState {
    type: 'success' | 'error';
    message: string;
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';

export default function ProfileSettingsPage() {
    const { data: session, status, update: updateSession } = useSession();
    const params = useParams();
    const router = useRouter();
    const locale = (params?.locale as string) || 'vi';
    const isVi = locale === 'vi';

    const fileInputRef = useRef<HTMLInputElement | null>(null);

    // Loading state
    const [isProfileLoading, setIsProfileLoading] = useState(true);
    const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
    const [isSavingBasic, setIsSavingBasic] = useState(false);
    const [isSavingAI, setIsSavingAI] = useState(false);
    const [isChangingPassword, setIsChangingPassword] = useState(false);

    // Basic info state
    const [displayName, setDisplayName] = useState('');
    const [email, setEmail] = useState('');
    const [bio, setBio] = useState('');
    const [avatarUrl, setAvatarUrl] = useState('');
    const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
    const [avatarError, setAvatarError] = useState(false);

    // AI Default Preferences state
    const [voices, setVoices] = useState<VoiceOption[]>([]);
    const [voicesLoading, setVoicesLoading] = useState(true);
    const [defaultVoiceId, setDefaultVoiceId] = useState('');
    const [defaultMood, setDefaultMood] = useState('Dreamy');

    // Security / Change Password state
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showCurrentPw, setShowCurrentPw] = useState(false);
    const [showNewPw, setShowNewPw] = useState(false);
    const [showConfirmPw, setShowConfirmPw] = useState(false);
    const [passwordError, setPasswordError] = useState<string | null>(null);

    // Toast feedback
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
        if (res.status === 404) {
            return isVi ? 'API máy chủ chưa khả dụng (404).' : 'Endpoint not found (404).';
        }
        return `${fallback} (${res.status})`;
    };

    const token = session?.accessToken || (session as unknown as { token?: string })?.token;

    // Fetch voice presets
    useEffect(() => {
        if (!token) {
            setVoicesLoading(false);
            return;
        }
        const controller = new AbortController();
        setVoicesLoading(true);
        fetch(`${API_BASE}/api/Voice/voices`, {
            signal: controller.signal,
            headers: { Authorization: `Bearer ${token}` },
        })
            .then((res) => {
                if (handleUnauthorized401(res.status)) return [];
                return res.ok ? res.json() : [];
            })
            .then((data: VoiceOption[]) => {
                if (Array.isArray(data)) {
                    setVoices(data);
                }
            })
            .catch(() => {
                // ignore abort/offline
            })
            .finally(() => setVoicesLoading(false));

        return () => controller.abort();
    }, [token]);

    // Fetch current user profile & AI preferences
    useEffect(() => {
        if (status === 'loading') return;
        if (!session?.user) {
            setIsProfileLoading(false);
            return;
        }

        // Seed from session immediately
        setDisplayName(session.user.name || '');
        setEmail(session.user.email || '');
        setAvatarUrl(session.user.avatarUrl || session.user.image || '');
        setBio(session.user.bio || '');
        setDefaultVoiceId(session.user.defaultVoiceId || '');
        setDefaultMood(session.user.defaultMood || 'Dreamy');

        if (!token) {
            setIsProfileLoading(false);
            return;
        }

        const controller = new AbortController();
        setIsProfileLoading(true);

        fetch(`${API_BASE}/api/users/profile`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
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
                setDefaultVoiceId(data.defaultVoiceId ?? data.DefaultVoiceId ?? '');
                setDefaultMood(data.defaultMood ?? data.DefaultMood ?? 'Dreamy');
            })
            .catch(() => {
                // fallback to session values
            })
            .finally(() => setIsProfileLoading(false));

        return () => controller.abort();
    }, [status, session?.user?.id, token]);

    // Cleanup local preview blob URL
    useEffect(() => {
        return () => {
            if (avatarPreview?.startsWith('blob:')) {
                URL.revokeObjectURL(avatarPreview);
            }
        };
    }, [avatarPreview]);

    if (status === 'loading' || (status === 'authenticated' && isProfileLoading)) {
        return (
            <div className="min-h-full bg-zinc-100 dark:bg-zinc-950">
                <div className="max-w-4xl mx-auto p-4 md:p-8 space-y-6">
                    <div className="h-9 w-56 rounded-xl bg-zinc-200 dark:bg-zinc-800 animate-pulse" />
                    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 space-y-5 shadow-md">
                        <div className="flex items-center gap-4">
                            <div className="size-20 rounded-full bg-zinc-200 dark:bg-zinc-800 animate-pulse" />
                            <div className="space-y-2.5 flex-1">
                                <div className="h-4 w-40 rounded bg-zinc-200 dark:bg-zinc-800 animate-pulse" />
                                <div className="h-3 w-64 rounded bg-zinc-200 dark:bg-zinc-800 animate-pulse" />
                            </div>
                        </div>
                        <div className="h-10 w-full rounded-xl bg-zinc-200 dark:bg-zinc-800 animate-pulse" />
                        <div className="h-24 w-full rounded-xl bg-zinc-200 dark:bg-zinc-800 animate-pulse" />
                    </div>
                    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 h-48 animate-pulse shadow-md" />
                </div>
            </div>
        );
    }

    if (status === 'unauthenticated' || !session?.user) {
        return (
            <div className="min-h-full bg-zinc-100 dark:bg-zinc-950 flex items-center justify-center p-4">
                <Card className="w-full max-w-md p-8 text-center space-y-4">
                    <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                        <User className="size-6" />
                    </div>
                    <h1 className="text-lg font-bold text-foreground">
                        {isVi ? 'Chưa đăng nhập' : 'Not signed in'}
                    </h1>
                    <p className="text-xs text-muted-foreground">
                        {isVi
                            ? 'Vui lòng đăng nhập để cài đặt hồ sơ cá nhân và tùy chọn AI.'
                            : 'Please sign in to manage your profile and AI preferences.'}
                    </p>
                    <Link
                        href={`/${locale}/login`}
                        className="inline-flex items-center justify-center rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground hover:brightness-110 transition"
                    >
                        {isVi ? 'Đăng nhập ngay' : 'Sign in'}
                    </Link>
                </Card>
            </div>
        );
    }

    const role = session.user.role || 'Free';
    const isFreePlan = role.toLowerCase() === 'free';
    const effectiveAvatar = avatarPreview || avatarUrl;
    const initial = (displayName.trim().charAt(0) || email.trim().charAt(0) || 'U').toUpperCase();

    const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!token) {
            showToast('error', isVi ? 'Thiếu phiên xác thực. Vui lòng đăng nhập lại.' : 'Missing authentication token.');
            return;
        }

        // Instant preview
        const localBlobUrl = URL.createObjectURL(file);
        setAvatarPreview(localBlobUrl);
        setAvatarError(false);
        setIsUploadingAvatar(true);

        try {
            const formData = new FormData();
            formData.append('file', file);

            const res = await fetch(`${API_BASE}/api/users/avatar`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                },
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
            showToast('error', isVi ? 'Tên hiển thị không được để trống.' : 'Display name is required.');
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

    const handleSaveAIPreferences = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!token) {
            showToast('error', isVi ? 'Phiên đăng nhập đã hết hạn.' : 'Session expired.');
            return;
        }

        setIsSavingAI(true);
        try {
            const res = await fetch(`${API_BASE}/api/users/profile`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    defaultVoiceId,
                    defaultMood,
                }),
            });

            const data = await res.json().catch(() => null);
            if (!res.ok) {
                throw new Error(extractApiError(res, data, isVi ? 'Không thể lưu cấu hình AI' : 'Failed to save AI preferences'));
            }

            await updateSession({
                ...session,
                user: {
                    ...session.user,
                    defaultVoiceId: defaultVoiceId || null,
                    defaultMood: defaultMood || null,
                },
            });

            showToast('success', isVi ? 'Đã lưu cấu hình AI mặc định.' : 'AI preferences saved successfully.');
        } catch (err) {
            const msg = err instanceof Error ? err.message : (isVi ? 'Lưu cấu hình AI thất bại.' : 'Save failed.');
            showToast('error', msg);
        } finally {
            setIsSavingAI(false);
        }
    };

    const handleChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setPasswordError(null);

        if (!currentPassword || !newPassword || !confirmPassword) {
            const msg = isVi ? 'Vui lòng điền đầy đủ 3 ô mật khẩu.' : 'Please fill in all password fields.';
            setPasswordError(msg);
            showToast('error', msg);
            return;
        }

        if (newPassword.length < 6) {
            const msg = isVi ? 'Mật khẩu mới phải có ít nhất 6 ký tự.' : 'New password must be at least 6 characters.';
            setPasswordError(msg);
            showToast('error', msg);
            return;
        }

        if (newPassword !== confirmPassword) {
            const msg = isVi ? 'Xác nhận mật khẩu mới không khớp.' : 'New password confirmation does not match.';
            setPasswordError(msg);
            showToast('error', msg);
            return;
        }

        if (!token) {
            showToast('error', isVi ? 'Phiên đăng nhập đã hết hạn.' : 'Session expired.');
            return;
        }

        setIsChangingPassword(true);
        try {
            const res = await fetch(`${API_BASE}/api/auth/change-password`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    currentPassword,
                    newPassword,
                }),
            });

            const data = await res.json().catch(() => null);
            if (!res.ok) {
                const msg = extractApiError(res, data, isVi ? 'Không thể đổi mật khẩu' : 'Failed to change password');
                setPasswordError(msg);
                showToast('error', msg);
                return;
            }

            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
            setPasswordError(null);
            showToast('success', data?.message || (isVi ? 'Cập nhật mật khẩu thành công.' : 'Password updated successfully.'));
        } catch (err) {
            const msg = err instanceof Error ? err.message : (isVi ? 'Lỗi kết nối máy chủ.' : 'Server connection error.');
            setPasswordError(msg);
            showToast('error', msg);
        } finally {
            setIsChangingPassword(false);
        }
    };

    const handleLogout = async () => {
        await signOut({ redirect: false });
        router.push(`/${locale}`);
        router.refresh();
    };

    return (
        <div className="min-h-full bg-zinc-100 dark:bg-zinc-950 min-w-0">
            {/* Floating Toast Notification */}
            {toast && (
                <div className="fixed top-6 right-6 z-50 max-w-sm animate-in fade-in slide-in-from-top-3 duration-200">
                    <div
                        className={`flex items-center gap-3 rounded-2xl border px-4 py-3 shadow-xl backdrop-blur-md ${
                            toast.type === 'success'
                                ? 'border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-300'
                                : 'border-red-200 dark:border-red-900/70 bg-white dark:bg-zinc-900 text-red-700 dark:text-red-300'
                        }`}
                    >
                        {toast.type === 'success' ? (
                            <CheckCircle2 className="size-5 shrink-0 text-emerald-500" />
                        ) : (
                            <AlertCircle className="size-5 shrink-0 text-red-500" />
                        )}
                        <p className="text-xs font-semibold flex-1">{toast.message}</p>
                        <button
                            type="button"
                            onClick={() => setToast(null)}
                            className="rounded-lg p-1 opacity-70 hover:opacity-100 transition cursor-pointer"
                            aria-label="Close notification"
                        >
                            <X className="size-3.5" />
                        </button>
                    </div>
                </div>
            )}

            <div className="max-w-4xl mx-auto p-4 md:p-8 pb-16 space-y-6">
                {/* Page Header */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-zinc-200/80 dark:border-zinc-800 pb-5">
                    <div className="space-y-1">
                        <Link
                            href={`/${locale}`}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition mb-1"
                        >
                            <ArrowLeft className="size-3.5" />
                            <span>{isVi ? 'Về trang chủ' : 'Back to home'}</span>
                        </Link>
                        <div className="flex flex-wrap items-center gap-2.5">
                            <h1 className="text-2xl font-bold tracking-tight text-foreground">
                                {isVi ? 'Cài đặt Hồ sơ & AI' : 'Profile & AI Settings'}
                            </h1>
                            <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                                    role === 'Admin'
                                        ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/25'
                                        : role === 'Premium'
                                        ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
                                        : 'bg-white dark:bg-zinc-900 text-muted-foreground border-zinc-200 dark:border-zinc-700'
                                }`}
                            >
                                {role === 'Premium' ? (
                                    <Crown className="size-3" />
                                ) : role === 'Admin' ? (
                                    <Shield className="size-3" />
                                ) : (
                                    <Sparkles className="size-3" />
                                )}
                                {role}
                            </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            {isVi
                                ? 'Quản lý thông tin tài khoản, tùy chọn giọng đọc/phong cách AI mặc định cho Studio và bảo mật.'
                                : 'Manage your personal profile, default Studio AI preferences, and password security.'}
                        </p>
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-auto">
                        <Link
                            href={`/${locale}/generator/radio`}
                            className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-foreground shadow-xs hover:border-primary/40 hover:text-primary transition"
                        >
                            <Radio className="size-3.5 text-primary" />
                            <span>Studio</span>
                        </Link>
                        <button
                            type="button"
                            onClick={handleLogout}
                            className="inline-flex items-center gap-2 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 px-3.5 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 transition cursor-pointer"
                        >
                            <LogOut className="size-3.5" />
                            <span>{isVi ? 'Đăng xuất' : 'Sign Out'}</span>
                        </button>
                    </div>
                </div>

                {/* ── CARD 1: THÔNG TIN CƠ BẢN (BASIC INFO) ── */}
                <Card>
                    <form onSubmit={handleSaveBasicInfo}>
                        <CardHeader className="border-b border-zinc-100 dark:border-zinc-800/80 pb-4 mb-5">
                            <div className="flex items-center gap-2.5">
                                <div className="flex size-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                    <User className="size-4" />
                                </div>
                                <div>
                                    <CardTitle>{isVi ? 'Thông tin cơ bản' : 'Basic Information'}</CardTitle>
                                    <CardDescription>
                                        {isVi
                                            ? 'Cập nhật ảnh đại diện, tên hiển thị và tiểu sử cá nhân của bạn.'
                                            : 'Update your avatar, display name, and short bio.'}
                                    </CardDescription>
                                </div>
                            </div>
                        </CardHeader>

                        <CardContent className="space-y-6">
                            {/* Avatar Upload Row */}
                            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                                <div className="relative size-20 shrink-0">
                                    <div
                                        className={`size-full rounded-full transition-all duration-300 ${
                                            isFreePlan
                                                ? ''
                                                : role.toLowerCase() === 'admin'
                                                ? 'p-[3px] bg-gradient-to-tr from-purple-500 via-pink-500 to-indigo-500 shadow-md shadow-purple-500/20'
                                                : 'p-[3px] bg-gradient-to-tr from-amber-400 via-pink-500 to-rose-500 shadow-md shadow-amber-500/25'
                                        }`}
                                    >
                                        <div
                                            className={`relative size-full rounded-full overflow-hidden flex items-center justify-center text-2xl font-bold ${
                                                effectiveAvatar && !avatarError
                                                    ? 'bg-zinc-100 dark:bg-zinc-800 text-foreground'
                                                    : 'bg-gradient-to-br from-pink-500 to-rose-600 text-white'
                                            } ${isFreePlan ? '' : 'ring-2 ring-white dark:ring-zinc-900'}`}
                                        >
                                            {effectiveAvatar && !avatarError ? (
                                                // eslint-disable-next-line @next/next/no-img-element
                                                <img
                                                    src={effectiveAvatar}
                                                    alt={displayName}
                                                    className="size-full object-cover"
                                                    onError={() => setAvatarError(true)}
                                                />
                                            ) : (
                                                <span>{initial}</span>
                                            )}

                                            {isUploadingAvatar && (
                                                <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                                                    <Loader2 className="size-6 animate-spin text-white" />
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {!isFreePlan && (
                                        <span
                                            title={role}
                                            className={`absolute -bottom-0.5 -right-0.5 flex size-6 items-center justify-center rounded-full border-2 border-white dark:border-zinc-900 shadow-xs ${
                                                role.toLowerCase() === 'admin'
                                                    ? 'bg-purple-600 text-white'
                                                    : 'bg-amber-400 text-zinc-950'
                                            }`}
                                        >
                                            {role.toLowerCase() === 'admin' ? (
                                                <Shield className="size-3" />
                                            ) : (
                                                <Crown className="size-3" />
                                            )}
                                        </span>
                                    )}
                                </div>

                                <div className="space-y-2">
                                    <div className="flex flex-wrap items-center gap-2.5">
                                        <input
                                            ref={fileInputRef}
                                            type="file"
                                            accept="image/png,image/jpeg,image/webp,image/gif"
                                            onChange={handleAvatarFileChange}
                                            className="hidden"
                                        />
                                        <button
                                            type="button"
                                            disabled={isUploadingAvatar}
                                            onClick={() => fileInputRef.current?.click()}
                                            className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-4 py-2 text-xs font-semibold text-foreground hover:border-primary/50 hover:bg-primary/5 transition cursor-pointer disabled:opacity-60"
                                        >
                                            {isUploadingAvatar ? (
                                                <>
                                                    <Loader2 className="size-3.5 animate-spin text-primary" />
                                                    <span>{isVi ? 'Đang tải ảnh lên...' : 'Uploading...'}</span>
                                                </>
                                            ) : (
                                                <>
                                                    <Camera className="size-3.5 text-primary" />
                                                    <span>{isVi ? 'Tải ảnh đại diện mới' : 'Upload new avatar'}</span>
                                                </>
                                            )}
                                        </button>
                                    </div>
                                    <p className="text-[11px] text-muted-foreground">
                                        {isVi
                                            ? 'Hỗ trợ JPG, PNG, WEBP hoặc GIF (tối đa 5MB). Ảnh sẽ được xem trước ngay lập tức.'
                                            : 'Supports JPG, PNG, WEBP, or GIF up to 5MB.'}
                                    </p>
                                </div>
                            </div>

                            {/* Form Fields */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-foreground">
                                        {isVi ? 'Tên hiển thị' : 'Display Name'}
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        maxLength={256}
                                        value={displayName}
                                        onChange={(e) => setDisplayName(e.target.value)}
                                        placeholder={isVi ? 'Nhập tên của bạn...' : 'Your display name...'}
                                        className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/70 px-3.5 py-2.5 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-foreground">Email</label>
                                    <div className="relative">
                                        <Mail className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                        <input
                                            type="email"
                                            disabled
                                            value={email}
                                            className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-800/40 pl-10 pr-3.5 py-2.5 text-sm text-muted-foreground cursor-not-allowed"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-foreground">
                                    {isVi ? 'Tiểu sử ngắn (Bio)' : 'Short Bio'}
                                </label>
                                <textarea
                                    rows={3}
                                    maxLength={1000}
                                    value={bio}
                                    onChange={(e) => setBio(e.target.value)}
                                    placeholder={
                                        isVi
                                            ? 'Giới thiệu đôi nét về phong cách sáng tạo podcast của bạn...'
                                            : 'Tell us briefly about your podcasting style...'
                                    }
                                    className="w-full resize-none rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/70 px-3.5 py-2.5 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                                />
                                <p className="text-[11px] text-right font-mono text-muted-foreground">
                                    {bio.length}/1000
                                </p>
                            </div>
                        </CardContent>

                        <CardFooter className="justify-end border-t border-zinc-100 dark:border-zinc-800/80 pt-4">
                            <button
                                type="submit"
                                disabled={isSavingBasic || isUploadingAvatar}
                                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs sm:text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-60 cursor-pointer"
                            >
                                {isSavingBasic ? (
                                    <>
                                        <Loader2 className="size-4 animate-spin" />
                                        <span>{isVi ? 'Đang lưu...' : 'Saving...'}</span>
                                    </>
                                ) : (
                                    <>
                                        <Save className="size-4" />
                                        <span>{isVi ? 'Lưu thay đổi' : 'Save changes'}</span>
                                    </>
                                )}
                            </button>
                        </CardFooter>
                    </form>
                </Card>

                {/* ── CARD 2: CẤU HÌNH AI MẶC ĐỊNH (AI PREFERENCES) ── */}
                <Card>
                    <form onSubmit={handleSaveAIPreferences}>
                        <CardHeader className="border-b border-zinc-100 dark:border-zinc-800/80 pb-4 mb-5">
                            <div className="flex items-center gap-2.5">
                                <div className="flex size-8 items-center justify-center rounded-xl bg-pink-500/10 text-pink-600 dark:text-pink-400">
                                    <Sliders className="size-4" />
                                </div>
                                <div>
                                    <CardTitle>{isVi ? 'Cấu hình AI Mặc định' : 'AI Default Preferences'}</CardTitle>
                                    <CardDescription>
                                        {isVi
                                            ? 'Podcast Studio sẽ tự động điền sẵn giọng đọc và tâm trạng mặc định mỗi khi bạn tạo mới.'
                                            : 'Podcast Studio automatically pre-selects these defaults when you create a new script.'}
                                    </CardDescription>
                                </div>
                            </div>
                        </CardHeader>

                        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                                    <Volume2 className="size-3.5 text-primary" />
                                    <span>{isVi ? 'Giọng đọc mặc định' : 'Default Voice'}</span>
                                </label>
                                {voicesLoading ? (
                                    <div className="h-10 w-full rounded-xl bg-zinc-200 dark:bg-zinc-800 animate-pulse" />
                                ) : (
                                    <select
                                        value={defaultVoiceId}
                                        onChange={(e) => setDefaultVoiceId(e.target.value)}
                                        className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/70 px-3.5 py-2.5 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                                    >
                                        <option value="">
                                            {isVi ? '-- Tự động chọn giọng đầu tiên --' : '-- Auto select first voice --'}
                                        </option>
                                        {voices.map((v) => (
                                            <option key={v.voiceId} value={v.voiceId}>
                                                {v.name}
                                            </option>
                                        ))}
                                    </select>
                                )}
                            </div>

                            <div className="space-y-1.5">
                                <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                                    <Sparkles className="size-3.5 text-primary" />
                                    <span>{isVi ? 'Tâm trạng / Phong cách mặc định' : 'Default Mood / Style'}</span>
                                </label>
                                <select
                                    value={defaultMood}
                                    onChange={(e) => setDefaultMood(e.target.value)}
                                    className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/70 px-3.5 py-2.5 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                                >
                                    {radioScriptOptions.mood.map((m) => (
                                        <option key={m} value={m}>
                                            {m}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </CardContent>

                        <CardFooter className="justify-end border-t border-zinc-100 dark:border-zinc-800/80 pt-4">
                            <button
                                type="submit"
                                disabled={isSavingAI}
                                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs sm:text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-60 cursor-pointer"
                            >
                                {isSavingAI ? (
                                    <>
                                        <Loader2 className="size-4 animate-spin" />
                                        <span>{isVi ? 'Đang lưu...' : 'Saving...'}</span>
                                    </>
                                ) : (
                                    <>
                                        <Save className="size-4" />
                                        <span>{isVi ? 'Lưu cấu hình' : 'Save preferences'}</span>
                                    </>
                                )}
                            </button>
                        </CardFooter>
                    </form>
                </Card>

                {/* ── CARD 3: BẢO MẬT (SECURITY - ĐỔI MẬT KHẨU) ── */}
                <Card>
                    <form onSubmit={handleChangePassword}>
                        <CardHeader className="border-b border-zinc-100 dark:border-zinc-800/80 pb-4 mb-5">
                            <div className="flex items-center gap-2.5">
                                <div className="flex size-8 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                                    <Lock className="size-4" />
                                </div>
                                <div>
                                    <CardTitle>{isVi ? 'Bảo mật & Mật khẩu' : 'Security & Password'}</CardTitle>
                                    <CardDescription>
                                        {isVi
                                            ? 'Thay đổi mật khẩu đăng nhập định kỳ để bảo vệ tài khoản của bạn.'
                                            : 'Update your account password to keep your account secure.'}
                                    </CardDescription>
                                </div>
                            </div>
                        </CardHeader>

                        <CardContent className="space-y-4">
                            {passwordError && (
                                <div className="flex items-center gap-2.5 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-3 text-xs font-medium text-red-700 dark:text-red-300">
                                    <AlertCircle className="size-4 shrink-0 text-red-500" />
                                    <span>{passwordError}</span>
                                </div>
                            )}

                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-foreground">
                                    {isVi ? 'Mật khẩu hiện tại' : 'Current Password'}
                                </label>
                                <div className="relative">
                                    <input
                                        type={showCurrentPw ? 'text' : 'password'}
                                        value={currentPassword}
                                        onChange={(e) => setCurrentPassword(e.target.value)}
                                        placeholder="••••••••"
                                        className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/70 px-3.5 py-2.5 pr-10 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowCurrentPw((v) => !v)}
                                        aria-label="Toggle current password visibility"
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                                    >
                                        {showCurrentPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                                    </button>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-foreground">
                                        {isVi ? 'Mật khẩu mới' : 'New Password'}
                                    </label>
                                    <div className="relative">
                                        <input
                                            type={showNewPw ? 'text' : 'password'}
                                            value={newPassword}
                                            onChange={(e) => setNewPassword(e.target.value)}
                                            placeholder="••••••••"
                                            className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/70 px-3.5 py-2.5 pr-10 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowNewPw((v) => !v)}
                                            aria-label="Toggle new password visibility"
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                                        >
                                            {showNewPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                                        </button>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-foreground">
                                        {isVi ? 'Xác nhận mật khẩu mới' : 'Confirm New Password'}
                                    </label>
                                    <div className="relative">
                                        <input
                                            type={showConfirmPw ? 'text' : 'password'}
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            placeholder="••••••••"
                                            className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/70 px-3.5 py-2.5 pr-10 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowConfirmPw((v) => !v)}
                                            aria-label="Toggle confirm password visibility"
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                                        >
                                            {showConfirmPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </CardContent>

                        <CardFooter className="justify-end border-t border-zinc-100 dark:border-zinc-800/80 pt-4">
                            <button
                                type="submit"
                                disabled={isChangingPassword}
                                className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white dark:text-zinc-900 shadow-sm transition hover:opacity-90 disabled:opacity-60 cursor-pointer"
                            >
                                {isChangingPassword ? (
                                    <>
                                        <Loader2 className="size-4 animate-spin" />
                                        <span>{isVi ? 'Đang cập nhật...' : 'Updating...'}</span>
                                    </>
                                ) : (
                                    <>
                                        <Lock className="size-4" />
                                        <span>{isVi ? 'Cập nhật mật khẩu' : 'Update password'}</span>
                                    </>
                                )}
                            </button>
                        </CardFooter>
                    </form>
                </Card>
            </div>
        </div>
    );
}
