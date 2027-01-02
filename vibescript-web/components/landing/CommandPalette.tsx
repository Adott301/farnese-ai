'use client';

import React, { useEffect } from 'react';
import { Command } from 'cmdk';
import {
    Search,
    Radio,
    Sparkles,
    FileText,
    Library,
    User,
    ShieldCheck,
    Crown,
    Zap,
    HelpCircle,
    Mail,
    CornerDownLeft,
} from 'lucide-react';

interface CommandPaletteProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    locale: string;
    isAuthenticated: boolean;
    userRole?: string;
    studioHref: string;
    onSelectHref: (href: string) => void;
}

export function CommandPalette({
    open,
    onOpenChange,
    locale,
    isAuthenticated,
    userRole,
    studioHref,
    onSelectHref,
}: CommandPaletteProps) {
    const isVi = locale === 'vi';
    const isAdmin = isAuthenticated && userRole === 'Admin';

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                onOpenChange(!open);
            } else if (e.key === 'Escape' && open) {
                e.preventDefault();
                onOpenChange(false);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [open, onOpenChange]);

    if (!open) return null;

    const runAction = (href: string) => {
        onOpenChange(false);
        onSelectHref(href);
    };

    const navCommands = [
        {
            label: isVi ? 'Đi tới Studio' : 'Open Podcast Studio',
            subtitle: isVi ? 'Không gian sáng tạo kịch bản & audio' : 'AI script & podcast workspace',
            href: studioHref,
            icon: Radio,
            keywords: ['studio', 'podcast', 'workspace', 'di toi studio'],
        },
        {
            label: isVi ? 'Tạo Podcast mới' : 'Create New Podcast',
            subtitle: isVi ? 'Chế độ Podcast hoàn chỉnh' : 'Complete Podcast mode',
            href: `/${locale}/generator/radio?tab=radio`,
            icon: Sparkles,
            keywords: ['tao podcast', 'new podcast', 'voiceover', 'audio'],
        },
        {
            label: isVi ? 'Tạo Kịch bản văn bản' : 'Create Text Script',
            subtitle: isVi ? 'Chế độ Text Only' : 'Text Only mode',
            href: `/${locale}/generator/radio?tab=text`,
            icon: FileText,
            keywords: ['script', 'kich ban', 'text only', 'lyrics'],
        },
        {
            label: isVi ? 'Thư viện của tôi' : 'My Library',
            subtitle: isVi ? 'Kịch bản và bản thu đã lưu' : 'Saved scripts and audio',
            href: `/${locale}/library`,
            icon: Library,
            keywords: ['library', 'thu vien', 'saved'],
        },
        {
            label: isAuthenticated
                ? isVi ? 'Quản lý tài khoản' : 'Account & Profile'
                : isVi ? 'Đăng nhập / Quản lý tài khoản' : 'Sign In / Account',
            subtitle: isAuthenticated
                ? isVi ? 'Thông tin cá nhân & phiên làm việc' : 'Profile details & session'
                : isVi ? 'Đăng nhập để đồng bộ dữ liệu' : 'Sign in to sync your projects',
            href: isAuthenticated ? `/${locale}/profile` : `/${locale}/login`,
            icon: User,
            keywords: ['account', 'profile', 'tai khoan', 'ho so', 'login'],
        },
        ...(isAdmin
            ? [
                  {
                      label: isVi ? 'Bảng điều khiển Admin' : 'Admin Dashboard',
                      subtitle: isVi ? 'Quản trị người dùng & thống kê' : 'User management & analytics',
                      href: `/${locale}/admin`,
                      icon: ShieldCheck,
                      keywords: ['admin', 'quan tri', 'users', 'dashboard'],
                  },
              ]
            : []),
    ];

    const exploreCommands = [
        {
            label: isVi ? 'Xem bảng giá' : 'View Pricing',
            subtitle: isVi ? 'So sánh gói Free và Pro Creator' : 'Compare Free & Pro plans',
            href: '/#pricing',
            icon: Crown,
            keywords: ['pricing', 'bang gia', 'pro', 'premium', 'free'],
        },
        {
            label: isVi ? 'Khám phá Tính năng' : 'Explore Features',
            subtitle: isVi ? 'Trích xuất Lyrics, Voice-Over, Video' : 'Lyrics extraction, Voice-Over & Video',
            href: '/#features',
            icon: Sparkles,
            keywords: ['features', 'tinh nang', 'lyrics', 'ai'],
        },
        {
            label: isVi ? 'Lợi ích nổi bật' : 'Benefits',
            subtitle: isVi ? 'Tiết kiệm thời gian sản xuất' : 'Save production time',
            href: '/#benefits',
            icon: Zap,
            keywords: ['benefits', 'loi ich'],
        },
        {
            label: isVi ? 'Câu hỏi thường gặp (FAQ)' : 'Frequently Asked Questions',
            subtitle: isVi ? 'Giải đáp thắc mắc & bản quyền' : 'Answers & licensing',
            href: '/#faq',
            icon: HelpCircle,
            keywords: ['faq', 'hoi dap', 'questions'],
        },
        {
            label: isVi ? 'Liên hệ hỗ trợ' : 'Contact Support',
            subtitle: isVi ? 'Kết nối với đội ngũ FARNESE.AI' : 'Reach the FARNESE.AI team',
            href: '/#contact',
            icon: Mail,
            keywords: ['contact', 'lien he', 'support', 'email'],
        },
    ];

    return (
        <div
            className="fixed inset-0 z-[9998] flex items-start justify-center bg-black/50 backdrop-blur-xs px-4 pt-[12vh] animate-in fade-in duration-150"
            onClick={() => onOpenChange(false)}
        >
            <div
                className="w-full max-w-xl animate-in zoom-in-95 slide-in-from-top-2 duration-150"
                onClick={(e) => e.stopPropagation()}
            >
                <Command
                    label="Global Command Menu"
                    className="overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl text-zinc-900 dark:text-zinc-100 shadow-2xl"
                >
                    <div className="flex items-center gap-3 border-b border-zinc-200 dark:border-zinc-800 px-4">
                        <Search className="size-4 shrink-0 text-zinc-400" />
                        <Command.Input
                            autoFocus
                            placeholder={
                                isVi
                                    ? 'Tìm kiếm công cụ hoặc lệnh nhanh...'
                                    : 'Type a command or search...'
                            }
                            className="w-full bg-transparent py-3.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none"
                        />
                        <button
                            type="button"
                            onClick={() => onOpenChange(false)}
                            className="shrink-0 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                        >
                            ESC
                        </button>
                    </div>

                    <Command.List className="max-h-[360px] overflow-y-auto p-2 custom-scrollbar">
                        <Command.Empty className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                            {isVi ? 'Không tìm thấy lệnh phù hợp.' : 'No matching commands found.'}
                        </Command.Empty>

                        <Command.Group
                            heading={isVi ? 'Điều hướng nhanh' : 'Quick Actions'}
                            className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-zinc-400"
                        >
                            {navCommands.map((item) => {
                                const Icon = item.icon;
                                return (
                                    <Command.Item
                                        key={item.href + item.label}
                                        value={`${item.label} ${item.subtitle} ${item.keywords.join(' ')}`}
                                        onSelect={() => runAction(item.href)}
                                        className="group flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm text-zinc-700 dark:text-zinc-200 transition-colors aria-selected:bg-pink-500/10 aria-selected:text-pink-600 dark:aria-selected:text-pink-400 hover:bg-pink-500/10 hover:text-pink-600 dark:hover:text-pink-400"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300 group-aria-selected:border-pink-500/30 group-aria-selected:bg-pink-500/15 group-aria-selected:text-pink-600 dark:group-aria-selected:text-pink-400">
                                                <Icon className="size-4" />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="font-medium truncate leading-snug">{item.label}</p>
                                                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                                    {item.subtitle}
                                                </p>
                                            </div>
                                        </div>
                                        <CornerDownLeft className="size-3.5 shrink-0 text-zinc-400 opacity-0 -translate-x-1 transition-all group-aria-selected:opacity-100 group-aria-selected:translate-x-0 group-aria-selected:text-pink-500 group-hover:opacity-100 group-hover:translate-x-0 group-hover:text-pink-500" />
                                    </Command.Item>
                                );
                            })}
                        </Command.Group>

                        <Command.Separator className="my-1.5 h-px bg-zinc-200/80 dark:bg-zinc-800" />

                        <Command.Group
                            heading={isVi ? 'Khám phá & Hỗ trợ' : 'Explore & Support'}
                            className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-zinc-400"
                        >
                            {exploreCommands.map((item) => {
                                const Icon = item.icon;
                                return (
                                    <Command.Item
                                        key={item.href}
                                        value={`${item.label} ${item.subtitle} ${item.keywords.join(' ')}`}
                                        onSelect={() => runAction(item.href)}
                                        className="group flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm text-zinc-700 dark:text-zinc-200 transition-colors aria-selected:bg-pink-500/10 aria-selected:text-pink-600 dark:aria-selected:text-pink-400 hover:bg-pink-500/10 hover:text-pink-600 dark:hover:text-pink-400"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300 group-aria-selected:border-pink-500/30 group-aria-selected:bg-pink-500/15 group-aria-selected:text-pink-600 dark:group-aria-selected:text-pink-400">
                                                <Icon className="size-4" />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="font-medium truncate leading-snug">{item.label}</p>
                                                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                                    {item.subtitle}
                                                </p>
                                            </div>
                                        </div>
                                        <CornerDownLeft className="size-3.5 shrink-0 text-zinc-400 opacity-0 -translate-x-1 transition-all group-aria-selected:opacity-100 group-aria-selected:translate-x-0 group-aria-selected:text-pink-500 group-hover:opacity-100 group-hover:translate-x-0 group-hover:text-pink-500" />
                                    </Command.Item>
                                );
                            })}
                        </Command.Group>
                    </Command.List>
                </Command>
            </div>
        </div>
    );
}
