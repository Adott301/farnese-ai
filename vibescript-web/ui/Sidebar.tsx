'use client';

import { PenTool, Radio, Home, Library } from 'lucide-react';
import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import { useLocale } from 'next-intl';

interface SidebarProps {
    onApplyPreset?: () => void;
}

const navItems = [
    {
        href: '/',
        label: 'Home',
        icon: Home,
        description: 'Trang chủ FARNESE.AI',
    },
    {
        href: '/generator/radio',
        label: 'Podcast Studio',
        icon: Radio,
        description: 'Kịch bản phát sóng & podcast chuyên nghiệp',
    },
    {
        href: '/library',
        label: 'Library',
        icon: Library,
        description: 'Thư viện kịch bản đã tạo',
    },
];

export default function Sidebar({ onApplyPreset }: SidebarProps) {
    const intlLocale = useLocale();
    const params = useParams();
    const pathname = usePathname();

    const pathLocale = pathname?.split('/').filter(Boolean)[0];
    const supportedLocales = ['vi', 'en', 'ja', 'fr', 'de', 'es'];
    const locale = intlLocale
        || (typeof params?.locale === 'string' && supportedLocales.includes(params.locale) ? params.locale : '')
        || (pathLocale && supportedLocales.includes(pathLocale) ? pathLocale : '')
        || 'en';

    return (
        <aside className="fixed left-0 top-0 z-10 hidden h-screen w-72 flex-col border-r border-border bg-card/30 p-6 lg:flex">
            {/* Logo */}
            <div className="mb-8 flex items-center gap-3">
                <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-[0_0_15px_var(--glow)]">
                    <PenTool className="size-4" />
                </div>
                <span className="font-mono text-sm font-bold tracking-tight">
                    FARNESE.AI
                </span>
            </div>

            {/* Navigation */}
            <nav className="mb-6">
                <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                    Tools
                </p>
                <div className="space-y-1">
                    {navItems.map((item) => {
                        const fullHref = `/${locale}${item.href === '/' ? '' : item.href}`;
                        const isActive = item.href === '/'
                            ? pathname === fullHref || pathname === `/${locale}`
                            : pathname === fullHref || pathname.startsWith(`${fullHref}/`);
                        const Icon = item.icon;

                        return (
                            <Link
                                key={item.href}
                                href={fullHref}
                                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all ${isActive
                                        ? 'bg-accent/10 text-accent border border-accent/20'
                                        : 'text-muted-foreground hover:bg-card hover:text-foreground'
                                    }`}
                            >
                                <Icon className="size-4 shrink-0" />
                                <div>
                                    <p className="font-medium leading-none">{item.label}</p>
                                    <p className="mt-1 text-[11px] leading-none opacity-60">
                                        {item.description}
                                    </p>
                                </div>
                                {isActive && (
                                    <span className="ml-auto size-1.5 rounded-full bg-accent" />
                                )}
                            </Link>
                        );
                    })}
                </div>
            </nav>

            <div className="h-px bg-border" />

            {/* Preset */}
            <div className="mt-6 flex-1">
                <p className="mb-4 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                    Signature Workflow
                </p>
                {onApplyPreset && (
                    <button
                        onClick={onApplyPreset}
                        className="group relative flex w-full flex-col gap-3 rounded-2xl border border-border bg-background p-5 text-left transition-all hover:-translate-y-1 hover:border-accent hover:shadow-[0_0_20px_var(--glow)]"
                    >
                        <div className="flex items-center gap-2 text-accent">
                            <Radio className="size-4" />
                            <span className="text-xs font-semibold uppercase tracking-wider">
                                Series Độc Quyền
                            </span>
                        </div>
                        <p className="text-base font-semibold leading-relaxed text-foreground">
                            Khi ngôn từ trở nên bất lực, hãy để âm nhạc lên tiếng
                        </p>
                        <p className="text-xs leading-5 text-muted-foreground">
                            Tự động thiết lập Mood: Melancholic, Style: R&B Soul, Length: Long.
                        </p>
                    </button>
                )}
            </div>

            {/* Footer */}
            <div className="mt-auto pt-6">
                <Link
                    href={`/${locale}`}
                    className="flex items-center gap-2 text-xs text-muted-foreground transition hover:text-foreground"
                >
                    <Home className="size-3.5" />
                    Về trang chủ
                </Link>
            </div>
        </aside>
    );
}