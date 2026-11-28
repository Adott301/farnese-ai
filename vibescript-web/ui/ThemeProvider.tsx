'use client';

import * as React from 'react';
import { ThemeProvider as NextThemesProvider } from 'next-themes';

// Lọc cảnh báo React 19 khi next-themes chèn inline script tag chống nhấp nháy giao diện
if (process.env.NODE_ENV === 'development') {
    const originalError = console.error;
    console.error = (...args: unknown[]) => {
        if (
            typeof args[0] === 'string' &&
            args[0].includes('Encountered a script tag')
        ) {
            return;
        }
        originalError(...args);
    };
}

export function ThemeProvider({
    children,
    defaultTheme = 'dark',
    ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
    return (
        <NextThemesProvider defaultTheme={defaultTheme} {...props}>
            {children}
        </NextThemesProvider>
    );
}
