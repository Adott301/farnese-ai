'use client';

import { useState, useEffect, useCallback } from 'react';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';
import { useSession } from 'next-auth/react';
import { getProjectScriptPreview } from '@/components/studio/types';

/* ──────────────────────────────────────────────────────
   Types
────────────────────────────────────────────────────── */
export type ProjectType = 'lyric' | 'radio' | 'studio-timeline';

function normalizeProjectType(rawType?: string | null): ProjectType {
    if (rawType === 'lyric') return 'lyric';
    if (rawType === 'studio-timeline') return 'studio-timeline';
    return 'radio';
}

export interface RecentProject {
    id:            string;
    title:         string;
    type:          ProjectType;
    scriptContent: string;
    timestamp:     number;
    createdAt?:    number;
}

export interface BackendProjectDto {
    id:        string;
    userId:    string;
    title:     string;
    type:      string;
    content:   string;
    createdAt: string;
    updatedAt: string;
}

/* ──────────────────────────────────────────────────────
   Constants & Helpers
────────────────────────────────────────────────────── */
const STORAGE_PREFIX = 'vibescript_recent_';
const GUEST_STORAGE_KEY = 'vibescript_recent_guest';
const BACKEND_URL = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';

function getUserStorageKey(userId?: string | null): string {
    return userId ? `${STORAGE_PREFIX}${userId}` : GUEST_STORAGE_KEY;
}

/** Rút gọn nội dung script thành title hiển thị (40 ký tự đầu). */
export function makeTitle(scriptContent: string): string {
    const cleaned = scriptContent
        .replace(/\[.*?\]/g, '')
        .replace(/HOST:\s*/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    if (cleaned.length <= 40) return cleaned || 'Kịch bản chưa đặt tên';
    return cleaned.slice(0, 40).trimEnd() + '…';
}

/**
 * Phân loại các dự án theo mốc thời gian chuẩn giao diện DeepSeek:
 * Today, Yesterday, 7 Days, 30 Days, Older.
 * Sắp xếp mới nhất lên đầu trong từng nhóm.
 */
export interface TimeGroupedProjects {
    groupKey: 'today' | 'yesterday' | 'sevenDays' | 'thirtyDays' | 'older';
    label: string;
    projects: RecentProject[];
}

export function groupByTime(projects: RecentProject[]): TimeGroupedProjects[] {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
    const startOf7Days = startOfToday - 6 * 24 * 60 * 60 * 1000;
    const startOf30Days = startOfToday - 29 * 24 * 60 * 60 * 1000;

    const groups: Record<TimeGroupedProjects['groupKey'], { label: string; projects: RecentProject[] }> = {
        today:      { label: 'Today',      projects: [] },
        yesterday:  { label: 'Yesterday',  projects: [] },
        sevenDays:  { label: '7 Days',     projects: [] },
        thirtyDays: { label: '30 Days',    projects: [] },
        older:      { label: 'Older',      projects: [] },
    };

    // Đảm bảo projects được sắp xếp mới nhất lên đầu
    const uniqueProjects = Array.from(new Map(projects.map((project) => [project.id, project])).values());
    const sorted = uniqueProjects.sort((a, b) => {
        const timeA = a.createdAt ?? a.timestamp;
        const timeB = b.createdAt ?? b.timestamp;
        return timeB - timeA;
    });

    for (const project of sorted) {
        const time = project.createdAt ?? project.timestamp;

        if (time >= startOfToday) {
            groups.today.projects.push(project);
        } else if (time >= startOfYesterday) {
            groups.yesterday.projects.push(project);
        } else if (time >= startOf7Days) {
            groups.sevenDays.projects.push(project);
        } else if (time >= startOf30Days) {
            groups.thirtyDays.projects.push(project);
        } else {
            groups.older.projects.push(project);
        }
    }

    const order: TimeGroupedProjects['groupKey'][] = ['today', 'yesterday', 'sevenDays', 'thirtyDays', 'older'];

    return order
        .filter(key => groups[key].projects.length > 0)
        .map(key => ({
            groupKey: key,
            label: groups[key].label,
            projects: groups[key].projects,
        }));
}
export function formatRelativeTime(timestamp: number): string {
    const diffMs  = Date.now() - timestamp;
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHr  = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHr  / 24);

    if (diffSec < 60)              return 'Vừa xong';
    if (diffMin < 60)              return `${diffMin} phút trước`;
    if (diffHr  < 24)              return `${diffHr} giờ trước`;
    if (diffDay === 1)             return 'Hôm qua';
    if (diffDay < 30)              return `${diffDay} ngày trước`;
    if (diffDay < 365)             return `${Math.floor(diffDay / 30)} tháng trước`;
    return `${Math.floor(diffDay / 365)} năm trước`;
}

/** Đọc danh sách project từ localStorage của riêng user */
export function getLocalRecentProjects(userId?: string | null): RecentProject[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = localStorage.getItem(getUserStorageKey(userId));
        if (!raw) return [];
        return JSON.parse(raw) as RecentProject[];
    } catch {
        return [];
    }
}

/** Lưu project vào backend (nếu có token) và đồng thời lưu vào localStorage của user */
export async function saveRecentProject(
    type: ProjectType,
    scriptContent: string,
    customTitle?: string,
    token?: string | null,
    userId?: string | null,
): Promise<RecentProject | null> {
    if (typeof window === 'undefined' || !scriptContent.trim()) return null;

    const title = customTitle ?? makeTitle(scriptContent);
    let newProject: RecentProject = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title,
        type,
        scriptContent,
        timestamp: Date.now(),
        createdAt: Date.now(),
    };

    // 1. Nếu có token đăng nhập -> Gửi lưu lên Backend
    if (token) {
        try {
            const res = await fetch(`${BACKEND_URL}/api/projects`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    title,
                    type,
                    content: scriptContent,
                }),
            });

            if (res.ok) {
                const data: BackendProjectDto = await res.json();
                newProject = {
                    id: data.id,
                    title: data.title,
                    type: normalizeProjectType(data.type),
                    scriptContent: getProjectScriptPreview(data.content),
                    timestamp: new Date(data.updatedAt).getTime(),
                    createdAt: new Date(data.createdAt).getTime(),
                };
            }
        } catch (err) {
            console.error('[saveRecentProject] Backend save error:', err);
        }
    }

    // 2. Lưu vào local storage theo user id để cache nhanh
    const key = getUserStorageKey(userId);
    const existing = getLocalRecentProjects(userId);
    const filtered = existing.filter(p => p.id !== newProject.id);
    const updated = [newProject, ...filtered].slice(0, 20);
    localStorage.setItem(key, JSON.stringify(updated));

    // Dispatch event để các component cùng tab cập nhật
    window.dispatchEvent(new Event('recent-projects-changed'));
    window.dispatchEvent(new Event('storage'));

    return newProject;
}

/** Xóa project */
export async function deleteRecentProject(
    id: string,
    token?: string | null,
    userId?: string | null,
): Promise<void> {
    if (token) {
        try {
            await fetch(`${BACKEND_URL}/api/projects/${id}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` },
            });
        } catch (err) {
            console.error('[deleteRecentProject] Backend delete error:', err);
        }
    }

    if (typeof window !== 'undefined') {
        const key = getUserStorageKey(userId);
        const existing = getLocalRecentProjects(userId);
        const updated = existing.filter(p => p.id !== id);
        localStorage.setItem(key, JSON.stringify(updated));

        window.dispatchEvent(new Event('recent-projects-changed'));
        window.dispatchEvent(new Event('storage'));
    }
}

/**
 * Hook useRecentProjects:
 * Tự động đồng bộ với Backend mỗi khi user đăng nhập, đổi user hoặc đăng xuất.
 */
export function useRecentProjects() {
    const { data: session, status } = useSession();
    const token = session?.accessToken;
    const userId = session?.user?.id;

    const [projects, setProjects] = useState<RecentProject[]>([]);
    const [isLoading, setIsLoading] = useState<boolean>(true);

    const fetchProjects = useCallback(async () => {
        setIsLoading(true);

        // Nếu đã đăng nhập và có token
        if (token && userId) {
            try {
                const res = await fetch(`${BACKEND_URL}/api/projects/recent`, {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                });
                if (handleUnauthorized401(res.status)) return;

                if (res.ok) {
                    const data: BackendProjectDto[] = await res.json();
                    const formatted: RecentProject[] = data.map(item => ({
                        id: item.id,
                        title: item.title,
                        type: normalizeProjectType(item.type),
                        scriptContent: getProjectScriptPreview(item.content),
                        timestamp: new Date(item.updatedAt).getTime(),
                        createdAt: new Date(item.createdAt).getTime(),
                    }));

                    setProjects(formatted);
                    localStorage.setItem(getUserStorageKey(userId), JSON.stringify(formatted));
                    setIsLoading(false);
                    return;
                }
            } catch (err) {
                console.error('[useRecentProjects] Fetch backend error:', err);
            }
        }

        // Fallback đọc từ cache theo userId hoặc guest
        setProjects(getLocalRecentProjects(userId));
        setIsLoading(false);
    }, [token, userId]);

    useEffect(() => {
        fetchProjects();

        const handleSync = () => {
            fetchProjects();
        };

        window.addEventListener('recent-projects-changed', handleSync);
        window.addEventListener('storage', handleSync);

        return () => {
            window.removeEventListener('recent-projects-changed', handleSync);
            window.removeEventListener('storage', handleSync);
        };
    }, [fetchProjects, status]);

    const saveProject = useCallback((
        type: ProjectType,
        scriptContent: string,
        customTitle?: string
    ) => {
        return saveRecentProject(type, scriptContent, customTitle, token, userId);
    }, [token, userId]);

    const deleteProject = useCallback((id: string) => {
        return deleteRecentProject(id, token, userId);
    }, [token, userId]);

    return {
        projects,
        isLoading,
        refresh: fetchProjects,
        saveProject,
        deleteProject,
    };
}
