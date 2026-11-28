'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter, useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
    Users, UserPlus, Crown, Shield, Search, RefreshCw, CheckCircle2,
    Clock, AlertTriangle, Globe, Share2, Eye, Lock, Unlock, X,
    FileText, Mic, Music, Video, Upload, Activity, Calendar, Mail, User as UserIcon
} from 'lucide-react';

interface AdminStats {
    totalUsers: number;
    newUsersToday: number;
    premiumUsers: number;
    adminUsers: number;
    freeUsers: number;
    lockedUsers: number;
    totalActivities: number;
}

interface AdminUser {
    id: string;
    email: string;
    fullName: string;
    role: string;
    isLocked?: boolean;
    dailyLoginCount: number;
    lastLoginDate?: string | null;
    createdAt: string;
    preferredLanguage?: string | null;
    referralSource?: string | null;
    useCase?: string | null;
    purposes?: string | null;
    hasAcceptedTerms: boolean;
    surveyCompleted: boolean;
    onboardingCompleted: boolean;
}

interface UserActivityItem {
    id: string;
    userId: string;
    actionType: string;
    details?: string | null;
    createdAt: string;
}

interface UserDetail extends AdminUser {
    recentActivities?: UserActivityItem[];
}

export default function AdminDashboardPage() {
    const t = useTranslations('Admin');
    const { data: session, status } = useSession();
    const router = useRouter();
    const params = useParams();
    const locale = (params?.locale as string) || 'vi';

    const [users, setUsers] = useState<AdminUser[]>([]);
    const [stats, setStats] = useState<AdminStats | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [statsLoading, setStatsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [filterRole, setFilterRole] = useState<string>('all');
    const [filterStatus, setFilterStatus] = useState<string>('all');
    const [filterOnboarding, setFilterOnboarding] = useState<string>('all');
    const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
    const [lockingUserId, setLockingUserId] = useState<string | null>(null);

    // Modal state
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [selectedUserDetail, setSelectedUserDetail] = useState<UserDetail | null>(null);
    const [isDetailLoading, setIsDetailLoading] = useState(false);
    const [detailError, setDetailError] = useState<string | null>(null);

    const isAdmin = session?.user?.role === 'Admin';
    const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
    const token = session?.accessToken || (session as unknown as { token?: string })?.token;

    const fetchStats = useCallback(async () => {
        setStatsLoading(true);
        try {
            const res = await fetch(`${backendUrl}/api/admin/stats`, {
                headers: {
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
            });
            if (res.ok) {
                const data = await res.json();
                setStats({
                    totalUsers: data.totalUsers ?? data.TotalUsers ?? 0,
                    newUsersToday: data.newUsersToday ?? data.NewUsersToday ?? 0,
                    premiumUsers: data.premiumUsers ?? data.PremiumUsers ?? 0,
                    adminUsers: data.adminUsers ?? data.AdminUsers ?? 0,
                    freeUsers: data.freeUsers ?? data.FreeUsers ?? 0,
                    lockedUsers: data.lockedUsers ?? data.LockedUsers ?? 0,
                    totalActivities: data.totalActivities ?? data.TotalActivities ?? 0,
                });
            }
        } catch (err) {
            console.error('Failed to load admin stats:', err);
        } finally {
            setStatsLoading(false);
        }
    }, [backendUrl, token]);

    const fetchUsers = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        try {
            const res = await fetch(`${backendUrl}/api/admin/users`, {
                headers: {
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
            });

            if (!res.ok) {
                if (res.status === 403 || res.status === 401) {
                    throw new Error(t('accessDeniedDesc'));
                }
                throw new Error(`Server error (${res.status})`);
            }

            const data = await res.json();
            if (Array.isArray(data)) {
                // Normalize isLocked property
                const normalized: AdminUser[] = data.map((u: Record<string, unknown>) => ({
                    id: String(u.id ?? u.Id ?? ''),
                    email: String(u.email ?? u.Email ?? ''),
                    fullName: String(u.fullName ?? u.FullName ?? ''),
                    role: String(u.role ?? u.Role ?? 'Free'),
                    isLocked: Boolean(u.isLocked ?? u.IsLocked ?? false),
                    dailyLoginCount: Number(u.dailyLoginCount ?? u.DailyLoginCount ?? 0),
                    lastLoginDate: (u.lastLoginDate ?? u.LastLoginDate) as string | null,
                    createdAt: String(u.createdAt ?? u.CreatedAt ?? new Date().toISOString()),
                    preferredLanguage: (u.preferredLanguage ?? u.PreferredLanguage) as string | null,
                    referralSource: (u.referralSource ?? u.ReferralSource) as string | null,
                    useCase: (u.useCase ?? u.UseCase) as string | null,
                    purposes: (u.purposes ?? u.Purposes) as string | null,
                    hasAcceptedTerms: Boolean(u.hasAcceptedTerms ?? u.HasAcceptedTerms ?? false),
                    surveyCompleted: Boolean(u.surveyCompleted ?? u.SurveyCompleted ?? false),
                    onboardingCompleted: Boolean(u.onboardingCompleted ?? u.OnboardingCompleted ?? false),
                }));
                setUsers(normalized);
            } else {
                setUsers([]);
            }
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : t('actions.actionError');
            setError(msg);
        } finally {
            setIsLoading(false);
        }
    }, [backendUrl, token, t]);

    const handleRefresh = useCallback(() => {
        fetchStats();
        fetchUsers();
    }, [fetchStats, fetchUsers]);

    useEffect(() => {
        if (status === 'authenticated') {
            if (isAdmin) {
                handleRefresh();
            } else {
                setIsLoading(false);
                setStatsLoading(false);
            }
        } else if (status === 'unauthenticated') {
            setIsLoading(false);
            setStatsLoading(false);
        }
    }, [status, isAdmin, handleRefresh]);

    const handleRoleChange = async (userId: string, newRole: string) => {
        setUpdatingUserId(userId);
        try {
            const res = await fetch(`${backendUrl}/api/admin/users/${userId}/role`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({ role: newRole }),
            });

            if (res.ok) {
                setUsers(prev => prev.map(u => u.id === userId ? { ...u, role: newRole } : u));
                if (selectedUserDetail && selectedUserDetail.id === userId) {
                    setSelectedUserDetail(prev => prev ? { ...prev, role: newRole } : null);
                }
                fetchStats();
            } else {
                alert(t('actions.roleUpdateError'));
            }
        } catch (e) {
            console.error('Error updating role:', e);
            alert(t('actions.actionError'));
        } finally {
            setUpdatingUserId(null);
        }
    };

    const handleToggleLock = async (user: AdminUser | UserDetail) => {
        const willLock = !user.isLocked;
        const confirmMsg = willLock ? t('actions.lockConfirm') : t('actions.unlockConfirm');
        if (!window.confirm(confirmMsg)) return;

        setLockingUserId(user.id);
        const endpoint = willLock ? 'lock' : 'unlock';
        try {
            const res = await fetch(`${backendUrl}/api/admin/users/${user.id}/${endpoint}`, {
                method: 'POST',
                headers: {
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
            });

            if (res.ok) {
                // Update table state
                setUsers(prev => prev.map(u => u.id === user.id ? { ...u, isLocked: willLock } : u));
                // Update modal state if open
                if (selectedUserDetail && selectedUserDetail.id === user.id) {
                    setSelectedUserDetail(prev => prev ? { ...prev, isLocked: willLock } : null);
                }
                // Update stats counter
                setStats(prev => prev ? {
                    ...prev,
                    lockedUsers: Math.max(0, prev.lockedUsers + (willLock ? 1 : -1))
                } : null);
            } else {
                alert(t('actions.actionError'));
            }
        } catch (e) {
            console.error('Error toggling lock status:', e);
            alert(t('actions.actionError'));
        } finally {
            setLockingUserId(null);
        }
    };

    const handleViewDetails = async (userId: string) => {
        setIsModalOpen(true);
        setIsDetailLoading(true);
        setDetailError(null);
        setSelectedUserDetail(null);

        try {
            const res = await fetch(`${backendUrl}/api/admin/users/${userId}`, {
                headers: {
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
            });

            if (!res.ok) {
                throw new Error(`Failed to load details (${res.status})`);
            }

            const data = await res.json();
            const rawActivities = (data.recentActivities ?? data.RecentActivities ?? []) as Record<string, unknown>[];
            const recentActivities: UserActivityItem[] = rawActivities.map(a => ({
                id: String(a.id ?? a.Id ?? ''),
                userId: String(a.userId ?? a.UserId ?? ''),
                actionType: String(a.actionType ?? a.ActionType ?? 'unknown'),
                details: (a.details ?? a.Details) as string | null,
                createdAt: String(a.createdAt ?? a.CreatedAt ?? new Date().toISOString()),
            }));

            setSelectedUserDetail({
                id: String(data.id ?? data.Id ?? ''),
                email: String(data.email ?? data.Email ?? ''),
                fullName: String(data.fullName ?? data.FullName ?? ''),
                role: String(data.role ?? data.Role ?? 'Free'),
                isLocked: Boolean(data.isLocked ?? data.IsLocked ?? false),
                dailyLoginCount: Number(data.dailyLoginCount ?? data.DailyLoginCount ?? 0),
                lastLoginDate: (data.lastLoginDate ?? data.LastLoginDate) as string | null,
                createdAt: String(data.createdAt ?? data.CreatedAt ?? new Date().toISOString()),
                preferredLanguage: (data.preferredLanguage ?? data.PreferredLanguage) as string | null,
                referralSource: (data.referralSource ?? data.ReferralSource) as string | null,
                useCase: (data.useCase ?? data.UseCase) as string | null,
                purposes: (data.purposes ?? data.Purposes) as string | null,
                hasAcceptedTerms: Boolean(data.hasAcceptedTerms ?? data.HasAcceptedTerms ?? false),
                surveyCompleted: Boolean(data.surveyCompleted ?? data.SurveyCompleted ?? false),
                onboardingCompleted: Boolean(data.onboardingCompleted ?? data.OnboardingCompleted ?? false),
                recentActivities,
            });
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : t('actions.actionError');
            setDetailError(msg);
        } finally {
            setIsDetailLoading(false);
        }
    };

    // Filter users
    const filteredUsers = useMemo(() => {
        return users.filter(user => {
            const matchesSearch =
                user.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
                (user.fullName && user.fullName.toLowerCase().includes(searchQuery.toLowerCase())) ||
                (user.useCase && user.useCase.toLowerCase().includes(searchQuery.toLowerCase()));

            const matchesRole = filterRole === 'all' || user.role === filterRole;

            const matchesStatus =
                filterStatus === 'all' ||
                (filterStatus === 'active' && !user.isLocked) ||
                (filterStatus === 'locked' && user.isLocked);

            const matchesOnboarding =
                filterOnboarding === 'all' ||
                (filterOnboarding === 'completed' && user.onboardingCompleted) ||
                (filterOnboarding === 'pending' && !user.onboardingCompleted);

            return matchesSearch && matchesRole && matchesStatus && matchesOnboarding;
        });
    }, [users, searchQuery, filterRole, filterStatus, filterOnboarding]);

    // Format dates according to current locale
    const formatDate = (dateStr?: string | null) => {
        if (!dateStr) return '—';
        try {
            const d = new Date(dateStr);
            return d.toLocaleDateString(locale === 'vi' ? 'vi-VN' : locale === 'de' ? 'de-DE' : 'en-US', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
            });
        } catch {
            return dateStr;
        }
    };

    const formatDateTime = (dateStr?: string | null) => {
        if (!dateStr) return '—';
        try {
            const d = new Date(dateStr);
            return d.toLocaleString(locale === 'vi' ? 'vi-VN' : locale === 'de' ? 'de-DE' : 'en-US', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
            });
        } catch {
            return dateStr;
        }
    };

    // Helper for Activity icons
    const getActivityIcon = (actionType: string) => {
        switch (actionType) {
            case 'generate_script':
                return <FileText className="size-4 text-primary" />;
            case 'create_voiceover':
                return <Mic className="size-4 text-amber-500" />;
            case 'mix_audio':
                return <Music className="size-4 text-purple-500" />;
            case 'render_video':
                return <Video className="size-4 text-blue-500" />;
            case 'upload_file':
                return <Upload className="size-4 text-emerald-500" />;
            default:
                return <Activity className="size-4 text-muted-foreground" />;
        }
    };

    const getActivityLabel = (actionType: string) => {
        switch (actionType) {
            case 'generate_script':
                return t('activityTypes.generate_script');
            case 'create_voiceover':
                return t('activityTypes.create_voiceover');
            case 'mix_audio':
                return t('activityTypes.mix_audio');
            case 'render_video':
                return t('activityTypes.render_video');
            case 'upload_file':
                return t('activityTypes.upload_file');
            default:
                return t('activityTypes.unknown');
        }
    };

    const renderActivityDetails = (details?: string | null) => {
        if (!details) return null;
        try {
            const parsed = JSON.parse(details);
            if (typeof parsed === 'object' && parsed !== null) {
                return (
                    <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground mt-1.5">
                        {Object.entries(parsed).map(([key, val]) => (
                            <span key={key} className="rounded-md bg-muted/60 px-2 py-0.5 border border-border/50 font-mono">
                                <span className="font-semibold text-foreground/80">{key}:</span> {String(val)}
                            </span>
                        ))}
                    </div>
                );
            }
        } catch {
            // plain text
        }
        return <p className="text-[11px] text-muted-foreground mt-1">{details}</p>;
    };

    if (status === 'loading' || (isLoading && !users.length)) {
        return (
            <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
                <RefreshCw className="size-6 animate-spin text-primary" />
                <p className="text-sm text-muted-foreground">{t('loading')}</p>
            </div>
        );
    }

    if (!isAdmin) {
        return (
            <div className="max-w-md mx-auto my-16 p-6 sm:p-8 rounded-3xl border border-destructive/40 bg-destructive/10 text-center space-y-3 shadow-lg">
                <AlertTriangle className="size-10 text-destructive mx-auto" />
                <h2 className="text-lg font-bold text-destructive">{t('accessDenied')}</h2>
                <p className="text-xs text-destructive/80 leading-relaxed">
                    {t('accessDeniedDesc')}
                </p>
                <button
                    onClick={() => router.push(`/${locale}`)}
                    className="rounded-xl bg-destructive text-destructive-foreground px-5 py-2.5 text-xs font-semibold hover:brightness-110 transition shadow-xs"
                >
                    {t('backHome')}
                </button>
            </div>
        );
    }

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                    <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary border border-primary/20 shadow-xs">
                        <Shield className="size-6" />
                    </div>
                    <div>
                        <h1 className="text-[clamp(1.125rem,2vw+0.5rem,1.5rem)] font-bold tracking-tight text-foreground flex items-center gap-2">
                            <span>{t('title')}</span>
                        </h1>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            {t('subtitle')}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto">
                    {stats && stats.lockedUsers > 0 && (
                        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-xs font-medium">
                            <Lock className="size-3.5" />
                            <span>{stats.lockedUsers} {t('stats.locked')}</span>
                        </div>
                    )}
                    <button
                        onClick={handleRefresh}
                        disabled={isLoading || statsLoading}
                        className="flex items-center gap-2 rounded-xl border border-border/80 bg-card/80 px-3.5 py-2 text-xs font-medium text-foreground hover:bg-muted transition shadow-xs shrink-0"
                    >
                        <RefreshCw className={`size-3.5 ${(isLoading || statsLoading) ? 'animate-spin' : ''}`} />
                        <span>{t('refresh')}</span>
                    </button>
                </div>
            </div>

            {/* 4 Dashboard Stats Cards (Shadcn UI style) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* 1. Total Users */}
                <div className="group relative overflow-hidden rounded-2xl border border-border/80 bg-card/70 backdrop-blur-xl p-5 shadow-xs transition-all duration-200 hover:shadow-md hover:border-primary/40">
                    <div className="flex items-center justify-between">
                        <p className="text-xs font-medium text-muted-foreground">{t('stats.totalUsers')}</p>
                        <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20 shadow-2xs">
                            <Users className="size-4" />
                        </div>
                    </div>
                    <div className="mt-3">
                        <div className="text-2xl sm:text-3xl font-bold font-mono tracking-tight text-foreground">
                            {statsLoading ? '...' : (stats?.totalUsers ?? users.length)}
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-1">{t('stats.totalUsersDesc')}</p>
                    </div>
                </div>

                {/* 2. New Users Today */}
                <div className="group relative overflow-hidden rounded-2xl border border-emerald-500/30 bg-card/70 backdrop-blur-xl p-5 shadow-xs transition-all duration-200 hover:shadow-md hover:border-emerald-500/50">
                    <div className="flex items-center justify-between">
                        <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">{t('stats.newToday')}</p>
                        <div className="flex size-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shadow-2xs">
                            <UserPlus className="size-4" />
                        </div>
                    </div>
                    <div className="mt-3">
                        <div className="text-2xl sm:text-3xl font-bold font-mono tracking-tight text-emerald-600 dark:text-emerald-400">
                            {statsLoading ? '...' : (stats?.newUsersToday ?? 0)}
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-1">{t('stats.newTodayDesc')}</p>
                    </div>
                </div>

                {/* 3. Premium Users */}
                <div className="group relative overflow-hidden rounded-2xl border border-amber-500/30 bg-card/70 backdrop-blur-xl p-5 shadow-xs transition-all duration-200 hover:shadow-md hover:border-amber-500/50">
                    <div className="flex items-center justify-between">
                        <p className="text-xs font-medium text-amber-600 dark:text-amber-400">{t('stats.premium')}</p>
                        <div className="flex size-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 shadow-2xs">
                            <Crown className="size-4" />
                        </div>
                    </div>
                    <div className="mt-3">
                        <div className="text-2xl sm:text-3xl font-bold font-mono tracking-tight text-amber-600 dark:text-amber-400">
                            {statsLoading ? '...' : (stats?.premiumUsers ?? users.filter(u => u.role === 'Premium').length)}
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-1">{t('stats.premiumDesc')}</p>
                    </div>
                </div>

                {/* 4. Admin Users */}
                <div className="group relative overflow-hidden rounded-2xl border border-purple-500/30 bg-card/70 backdrop-blur-xl p-5 shadow-xs transition-all duration-200 hover:shadow-md hover:border-purple-500/50">
                    <div className="flex items-center justify-between">
                        <p className="text-xs font-medium text-purple-600 dark:text-purple-400">{t('stats.admin')}</p>
                        <div className="flex size-9 items-center justify-center rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 shadow-2xs">
                            <Shield className="size-4" />
                        </div>
                    </div>
                    <div className="mt-3">
                        <div className="text-2xl sm:text-3xl font-bold font-mono tracking-tight text-purple-600 dark:text-purple-400">
                            {statsLoading ? '...' : (stats?.adminUsers ?? users.filter(u => u.role === 'Admin').length)}
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-1">{t('stats.adminDesc')}</p>
                    </div>
                </div>
            </div>

            {/* Filters & Search */}
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={t('filters.searchPlaceholder')}
                        className="w-full rounded-xl border border-input bg-card/80 pl-10 pr-4 py-2 text-xs sm:text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition"
                    />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <select
                        value={filterRole}
                        onChange={(e) => setFilterRole(e.target.value)}
                        className="rounded-xl border border-input bg-card/80 px-3 py-2 text-xs font-medium outline-none focus:border-primary transition"
                    >
                        <option value="all">{t('filters.allRoles')}</option>
                        <option value="Free">Free</option>
                        <option value="Premium">Premium</option>
                        <option value="Admin">Admin</option>
                    </select>

                    <select
                        value={filterStatus}
                        onChange={(e) => setFilterStatus(e.target.value)}
                        className="rounded-xl border border-input bg-card/80 px-3 py-2 text-xs font-medium outline-none focus:border-primary transition"
                    >
                        <option value="all">{t('filters.allStatus')}</option>
                        <option value="active">{t('filters.statusActive')}</option>
                        <option value="locked">{t('filters.statusLocked')}</option>
                    </select>

                    <select
                        value={filterOnboarding}
                        onChange={(e) => setFilterOnboarding(e.target.value)}
                        className="rounded-xl border border-input bg-card/80 px-3 py-2 text-xs font-medium outline-none focus:border-primary transition"
                    >
                        <option value="all">{t('filters.allOnboarding')}</option>
                        <option value="completed">{t('filters.onboardingCompleted')}</option>
                        <option value="pending">{t('filters.onboardingPending')}</option>
                    </select>
                </div>
            </div>

            {/* Error Message */}
            {error && (
                <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive flex items-center gap-2">
                    <AlertTriangle className="size-4 shrink-0" />
                    <p>{error}</p>
                </div>
            )}

            {/* Users Table */}
            <div className="rounded-3xl border border-border/80 bg-card shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                        <thead>
                            <tr className="border-b border-border/80 bg-muted/40 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                                <th className="py-3 px-4">{t('table.user')}</th>
                                <th className="py-3 px-3">{t('table.role')}</th>
                                <th className="py-3 px-3">{t('table.status')}</th>
                                <th className="py-3 px-3">{t('table.language')}</th>
                                <th className="py-3 px-3">{t('table.source')}</th>
                                <th className="py-3 px-3">{t('table.useCase')}</th>
                                <th className="py-3 px-3">{t('table.purposes')}</th>
                                <th className="py-3 px-3">{t('table.onboarding')}</th>
                                <th className="py-3 px-4">{t('table.registeredDate')}</th>
                                <th className="py-3 px-4 text-right">{t('table.actions')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                            {filteredUsers.length === 0 ? (
                                <tr>
                                    <td colSpan={10} className="py-12 text-center text-muted-foreground">
                                        {t('filters.noUsersFound')}
                                    </td>
                                </tr>
                            ) : (
                                filteredUsers.map((user) => {
                                    let parsedPurposes: string[] = [];
                                    if (user.purposes) {
                                        try {
                                            parsedPurposes = JSON.parse(user.purposes);
                                        } catch {
                                            parsedPurposes = [user.purposes];
                                        }
                                    }

                                    const isSelf = session?.user?.id === user.id;
                                    const isLocking = lockingUserId === user.id;

                                    return (
                                        <tr key={user.id} className="hover:bg-muted/30 transition-colors">
                                            {/* 1. User (Name & Email) */}
                                            <td className="py-3 px-4">
                                                <div className="font-semibold text-foreground">
                                                    {user.fullName || t('table.unnamed')}
                                                </div>
                                                <div className="text-[11px] text-muted-foreground font-mono">
                                                    {user.email}
                                                </div>
                                            </td>

                                            {/* 2. Role */}
                                            <td className="py-3 px-3">
                                                <select
                                                    value={user.role}
                                                    disabled={updatingUserId === user.id}
                                                    onChange={(e) => handleRoleChange(user.id, e.target.value)}
                                                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold border transition outline-none cursor-pointer ${user.role === 'Admin'
                                                            ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30'
                                                            : user.role === 'Premium'
                                                                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                                                : 'bg-muted/60 text-foreground border-border/80'
                                                        }`}
                                                >
                                                    <option value="Free">Free</option>
                                                    <option value="Premium">Premium</option>
                                                    <option value="Admin">Admin</option>
                                                </select>
                                            </td>

                                            {/* 3. Status Badge */}
                                            <td className="py-3 px-3 whitespace-nowrap">
                                                {user.isLocked ? (
                                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive/10 border border-destructive/25 px-2.5 py-0.5 text-[11px] font-semibold text-destructive">
                                                        <span className="size-1.5 rounded-full bg-destructive" />
                                                        {t('filters.statusLocked')}
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                                        <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                                        {t('filters.statusActive')}
                                                    </span>
                                                )}
                                            </td>

                                            {/* 4. Language */}
                                            <td className="py-3 px-3">
                                                {user.preferredLanguage ? (
                                                    <span className="inline-flex items-center gap-1 rounded-md bg-secondary/80 px-2 py-0.5 text-[10px] font-mono font-medium text-foreground uppercase border border-border/60">
                                                        <Globe className="size-2.5" />
                                                        {user.preferredLanguage}
                                                    </span>
                                                ) : (
                                                    <span className="text-muted-foreground/60">—</span>
                                                )}
                                            </td>

                                            {/* 5. Referral Source */}
                                            <td className="py-3 px-3">
                                                {user.referralSource ? (
                                                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 border border-primary/20 px-2 py-0.5 text-[10px] font-medium text-primary">
                                                        <Share2 className="size-2.5" />
                                                        {user.referralSource}
                                                    </span>
                                                ) : (
                                                    <span className="text-muted-foreground/60">—</span>
                                                )}
                                            </td>

                                            {/* 6. UseCase */}
                                            <td className="py-3 px-3 max-w-[10rem]">
                                                {user.useCase ? (
                                                    <span className="font-medium text-foreground block truncate" title={user.useCase}>
                                                        {user.useCase}
                                                    </span>
                                                ) : (
                                                    <span className="text-muted-foreground/60">—</span>
                                                )}
                                            </td>

                                            {/* 7. Purposes */}
                                            <td className="py-3 px-3 max-w-[11rem]">
                                                {parsedPurposes.length > 0 ? (
                                                    <div className="flex flex-wrap gap-1">
                                                        {parsedPurposes.slice(0, 2).map((p, idx) => (
                                                            <span
                                                                key={idx}
                                                                className="rounded-md bg-accent/10 border border-accent/20 px-1.5 py-0.5 text-[9px] font-medium text-accent truncate max-w-[5.5rem]"
                                                                title={p}
                                                            >
                                                                {p}
                                                            </span>
                                                        ))}
                                                        {parsedPurposes.length > 2 && (
                                                            <span className="text-[9px] font-mono text-muted-foreground self-center">
                                                                +{parsedPurposes.length - 2}
                                                            </span>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <span className="text-muted-foreground/60">—</span>
                                                )}
                                            </td>

                                            {/* 8. Onboarding */}
                                            <td className="py-3 px-3 whitespace-nowrap">
                                                {user.onboardingCompleted ? (
                                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                                        <CheckCircle2 className="size-3.5" />
                                                        {t('filters.onboardingCompleted')}
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-500">
                                                        <Clock className="size-3" />
                                                        {user.surveyCompleted
                                                            ? t('table.step', { step: '3-4' })
                                                            : user.hasAcceptedTerms
                                                                ? t('table.step', { step: '2' })
                                                                : t('table.step', { step: '1' })}
                                                    </span>
                                                )}
                                            </td>

                                            {/* 9. Registered Date */}
                                            <td className="py-3 px-4 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                                                {formatDate(user.createdAt)}
                                            </td>

                                            {/* 10. Actions (View details & Lock/Unlock) */}
                                            <td className="py-3 px-4 text-right whitespace-nowrap">
                                                <div className="inline-flex items-center gap-1.5 justify-end">
                                                    <button
                                                        onClick={() => handleViewDetails(user.id)}
                                                        title={t('actions.viewDetails')}
                                                        className="p-1.5 rounded-lg border border-border/80 bg-card hover:bg-muted text-foreground transition shadow-2xs hover:border-primary/40"
                                                    >
                                                        <Eye className="size-3.5 text-primary" />
                                                    </button>

                                                    <button
                                                        onClick={() => handleToggleLock(user)}
                                                        disabled={isSelf || isLocking}
                                                        title={isSelf ? 'Cannot lock own account' : user.isLocked ? t('actions.unlock') : t('actions.lock')}
                                                        className={`p-1.5 rounded-lg border transition shadow-2xs ${isSelf
                                                                ? 'opacity-40 cursor-not-allowed border-border/60 bg-muted/40'
                                                                : user.isLocked
                                                                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20'
                                                                    : 'border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/20'
                                                            }`}
                                                    >
                                                        {isLocking ? (
                                                            <RefreshCw className="size-3.5 animate-spin" />
                                                        ) : user.isLocked ? (
                                                            <Unlock className="size-3.5" />
                                                        ) : (
                                                            <Lock className="size-3.5" />
                                                        )}
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* User Detail Modal */}
            {isModalOpen && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) setIsModalOpen(false);
                    }}
                >
                    <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-border/80 bg-card/95 backdrop-blur-2xl shadow-2xl p-6 sm:p-8 space-y-6 text-foreground">
                        {/* Modal Header */}
                        <div className="flex items-start justify-between gap-4 border-b border-border/60 pb-4">
                            <div>
                                <h3 className="text-lg font-bold tracking-tight text-foreground flex items-center gap-2">
                                    <UserIcon className="size-5 text-primary" />
                                    <span>{t('modal.title')}</span>
                                </h3>
                                {selectedUserDetail && (
                                    <p className="text-xs text-muted-foreground font-mono mt-0.5">
                                        {selectedUserDetail.email}
                                    </p>
                                )}
                            </div>

                            <button
                                onClick={() => setIsModalOpen(false)}
                                className="p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition"
                            >
                                <X className="size-4" />
                            </button>
                        </div>

                        {/* Modal Content */}
                        {isDetailLoading ? (
                            <div className="py-12 flex flex-col items-center justify-center gap-3">
                                <RefreshCw className="size-6 animate-spin text-primary" />
                                <p className="text-xs text-muted-foreground">{t('modal.loading')}</p>
                            </div>
                        ) : detailError ? (
                            <div className="p-4 rounded-2xl border border-destructive/30 bg-destructive/10 text-xs text-destructive">
                                {detailError}
                            </div>
                        ) : selectedUserDetail ? (
                            <div className="space-y-6">
                                {/* Basic Info Section */}
                                <div>
                                    <h4 className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-3 font-semibold">
                                        {t('modal.basicInfo')}
                                    </h4>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                        {/* Full Name */}
                                        <div className="p-3 rounded-xl border border-border/60 bg-muted/20">
                                            <p className="text-[11px] text-muted-foreground">{t('modal.fullName')}</p>
                                            <p className="font-semibold text-foreground mt-0.5">
                                                {selectedUserDetail.fullName || t('table.unnamed')}
                                            </p>
                                        </div>

                                        {/* Email */}
                                        <div className="p-3 rounded-xl border border-border/60 bg-muted/20">
                                            <p className="text-[11px] text-muted-foreground">{t('modal.email')}</p>
                                            <p className="font-mono text-foreground mt-0.5 truncate">
                                                {selectedUserDetail.email}
                                            </p>
                                        </div>

                                        {/* Role */}
                                        <div className="p-3 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between">
                                            <div>
                                                <p className="text-[11px] text-muted-foreground">{t('modal.role')}</p>
                                                <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-md text-[11px] font-semibold ${selectedUserDetail.role === 'Admin'
                                                        ? 'bg-purple-500/10 text-purple-600 border border-purple-500/25'
                                                        : selectedUserDetail.role === 'Premium'
                                                            ? 'bg-amber-500/10 text-amber-600 border border-amber-500/25'
                                                            : 'bg-muted text-foreground border border-border/60'
                                                    }`}>
                                                    {selectedUserDetail.role}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Status */}
                                        <div className="p-3 rounded-xl border border-border/60 bg-muted/20 flex items-center justify-between">
                                            <div>
                                                <p className="text-[11px] text-muted-foreground">{t('modal.status')}</p>
                                                <span className={`inline-flex items-center gap-1.5 mt-0.5 px-2 py-0.5 rounded-md text-[11px] font-semibold ${selectedUserDetail.isLocked
                                                        ? 'bg-destructive/10 text-destructive border border-destructive/25'
                                                        : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25'
                                                    }`}>
                                                    <span className={`size-1.5 rounded-full ${selectedUserDetail.isLocked ? 'bg-destructive' : 'bg-emerald-500'}`} />
                                                    {selectedUserDetail.isLocked ? t('filters.statusLocked') : t('filters.statusActive')}
                                                </span>
                                            </div>

                                            {session?.user?.id !== selectedUserDetail.id && (
                                                <button
                                                    onClick={() => handleToggleLock(selectedUserDetail)}
                                                    disabled={lockingUserId === selectedUserDetail.id}
                                                    className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition ${selectedUserDetail.isLocked
                                                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20'
                                                            : 'border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20'
                                                        }`}
                                                >
                                                    {lockingUserId === selectedUserDetail.id ? (
                                                        <RefreshCw className="size-3 animate-spin" />
                                                    ) : selectedUserDetail.isLocked ? (
                                                        t('actions.unlock')
                                                    ) : (
                                                        t('actions.lock')
                                                    )}
                                                </button>
                                            )}
                                        </div>

                                        {/* Registered Date */}
                                        <div className="p-3 rounded-xl border border-border/60 bg-muted/20">
                                            <p className="text-[11px] text-muted-foreground">{t('modal.registeredDate')}</p>
                                            <p className="font-mono text-foreground mt-0.5">
                                                {formatDateTime(selectedUserDetail.createdAt)}
                                            </p>
                                        </div>

                                        {/* Last Login & Count */}
                                        <div className="p-3 rounded-xl border border-border/60 bg-muted/20">
                                            <p className="text-[11px] text-muted-foreground">{t('modal.lastLogin')}</p>
                                            <p className="font-mono text-foreground mt-0.5">
                                                {selectedUserDetail.lastLoginDate ? formatDateTime(selectedUserDetail.lastLoginDate) : '—'}
                                            </p>
                                            <p className="text-[10px] text-muted-foreground/80 mt-1">
                                                {t('modal.dailyLogins')}: <span className="font-mono font-semibold">{selectedUserDetail.dailyLoginCount}</span>
                                            </p>
                                        </div>

                                        {/* Language & Referral */}
                                        <div className="p-3 rounded-xl border border-border/60 bg-muted/20">
                                            <p className="text-[11px] text-muted-foreground">{t('modal.language')} & {t('modal.referralSource')}</p>
                                            <div className="flex items-center gap-2 mt-1">
                                                <span className="uppercase font-mono font-semibold bg-secondary/80 px-2 py-0.5 rounded text-[10px] border border-border/50">
                                                    {selectedUserDetail.preferredLanguage || 'vi'}
                                                </span>
                                                {selectedUserDetail.referralSource && (
                                                    <span className="bg-primary/10 text-primary px-2 py-0.5 rounded text-[10px] border border-primary/20">
                                                        {selectedUserDetail.referralSource}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        {/* Onboarding Progress */}
                                        <div className="p-3 rounded-xl border border-border/60 bg-muted/20">
                                            <p className="text-[11px] text-muted-foreground">{t('modal.onboardingStatus')}</p>
                                            <div className="flex flex-col gap-1 mt-1 text-[11px]">
                                                <span className={selectedUserDetail.hasAcceptedTerms ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-muted-foreground'}>
                                                    ✓ {t('modal.termsAccepted')}
                                                </span>
                                                <span className={selectedUserDetail.surveyCompleted ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-muted-foreground'}>
                                                    ✓ {t('modal.surveyCompleted')}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Use Case & Purposes */}
                                    {(selectedUserDetail.useCase || selectedUserDetail.purposes) && (
                                        <div className="mt-3 p-3.5 rounded-xl border border-border/60 bg-muted/20 space-y-2 text-xs">
                                            {selectedUserDetail.useCase && (
                                                <div>
                                                    <span className="text-[11px] text-muted-foreground font-semibold">{t('modal.useCase')}: </span>
                                                    <span className="font-medium text-foreground">{selectedUserDetail.useCase}</span>
                                                </div>
                                            )}
                                            {selectedUserDetail.purposes && (
                                                <div>
                                                    <span className="text-[11px] text-muted-foreground font-semibold block mb-1">{t('modal.purposes')}: </span>
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {(() => {
                                                            let list: string[] = [];
                                                            try {
                                                                list = JSON.parse(selectedUserDetail.purposes);
                                                            } catch {
                                                                list = [selectedUserDetail.purposes];
                                                            }
                                                            return list.map((p, idx) => (
                                                                <span key={idx} className="rounded-md bg-accent/15 border border-accent/25 px-2 py-0.5 text-[10px] font-medium text-accent">
                                                                    {p}
                                                                </span>
                                                            ));
                                                        })()}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {/* Recent Activities Section */}
                                <div>
                                    <h4 className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-3 font-semibold flex items-center justify-between">
                                        <span>{t('modal.activityHistory')}</span>
                                        {selectedUserDetail.recentActivities && selectedUserDetail.recentActivities.length > 0 && (
                                            <span className="text-[10px] font-normal lowercase">
                                                ({selectedUserDetail.recentActivities.length})
                                            </span>
                                        )}
                                    </h4>

                                    {(!selectedUserDetail.recentActivities || selectedUserDetail.recentActivities.length === 0) ? (
                                        <div className="p-6 rounded-2xl border border-dashed border-border/80 text-center space-y-1.5 text-muted-foreground">
                                            <Activity className="size-6 mx-auto opacity-40" />
                                            <p className="text-xs">{t('modal.noActivities')}</p>
                                        </div>
                                    ) : (
                                        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                                            {selectedUserDetail.recentActivities.map((act) => (
                                                <div
                                                    key={act.id}
                                                    className="p-3 rounded-xl border border-border/60 bg-muted/20 hover:bg-muted/40 transition flex items-start gap-3 text-xs"
                                                >
                                                    <div className="p-2 rounded-lg bg-card border border-border/60 shrink-0 mt-0.5">
                                                        {getActivityIcon(act.actionType)}
                                                    </div>

                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className="font-semibold text-foreground">
                                                                {getActivityLabel(act.actionType)}
                                                            </span>
                                                            <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                                                                {formatDateTime(act.createdAt)}
                                                            </span>
                                                        </div>

                                                        {renderActivityDetails(act.details)}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : null}

                        {/* Modal Footer */}
                        <div className="flex justify-end pt-3 border-t border-border/60">
                            <button
                                onClick={() => setIsModalOpen(false)}
                                className="px-5 py-2 text-xs font-semibold rounded-xl bg-muted hover:bg-muted/80 text-foreground transition"
                            >
                                {t('modal.close')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
