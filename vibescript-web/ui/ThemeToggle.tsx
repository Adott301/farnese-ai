'use client';

import { useState, useEffect } from 'react';
import { useTheme } from 'next-themes';
import { Sun, Moon } from 'lucide-react';

export function ThemeToggle({ className = '' }: { className?: string }) {
    const { theme, setTheme, resolvedTheme } = useTheme();
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    if (!mounted) {
        return (
            <div className={`size-8 rounded-xl border border-border bg-card/40 ${className}`} />
        );
    }

    const isDark = resolvedTheme === 'dark' || theme === 'dark';

    return (
        <button
            type="button"
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
            title={isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
            aria-label="Toggle theme"
            className={`relative flex size-7 sm:size-8 items-center justify-center rounded-full border border-black/[0.08] dark:border-white/[0.12] bg-black/[0.03] dark:bg-white/[0.06] text-foreground transition-all duration-200 hover:bg-black/[0.06] dark:hover:bg-white/[0.12] active:scale-95 shadow-2xs ${className}`}
        >
            {isDark ? (
                <Sun className="size-3.5 sm:size-4 text-amber-400 transition-transform duration-300 rotate-0 hover:rotate-45" />
            ) : (
                <Moon className="size-3.5 sm:size-4 text-primary transition-transform duration-300 -rotate-12 hover:rotate-0" />
            )}
        </button>
    );
}

