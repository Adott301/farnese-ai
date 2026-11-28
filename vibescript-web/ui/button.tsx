import React from 'react';

// Stub Button component — không dùng deps bên ngoài
// File này giữ lại để tránh import lỗi từ các file khác (nếu có).

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive' | 'link';
    size?: 'default' | 'xs' | 'sm' | 'lg' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg';
}

function Button({ className = '', variant = 'default', size = 'default', ...props }: ButtonProps) {
    const base =
        'inline-flex items-center justify-center rounded-lg text-sm font-medium transition-all outline-none disabled:pointer-events-none disabled:opacity-50';
    const variants: Record<string, string> = {
        default: 'bg-primary text-primary-foreground hover:brightness-110',
        outline: 'border border-border bg-background hover:bg-muted',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
        ghost: 'hover:bg-muted hover:text-foreground',
        destructive: 'bg-destructive/10 text-destructive hover:bg-destructive/20',
        link: 'text-primary underline-offset-4 hover:underline',
    };
    const sizes: Record<string, string> = {
        default: 'h-8 px-3 gap-1.5',
        xs: 'h-6 px-2 text-xs gap-1',
        sm: 'h-7 px-2.5 text-[0.8rem] gap-1',
        lg: 'h-9 px-3 gap-1.5',
        icon: 'size-8',
        'icon-xs': 'size-6',
        'icon-sm': 'size-7',
        'icon-lg': 'size-9',
    };

    return (
        <button
            className={`${base} ${variants[variant] || ''} ${sizes[size] || ''} ${className}`}
            {...props}
        />
    );
}

export { Button };
