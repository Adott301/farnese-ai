'use client';

import * as React from 'react';

interface DropdownMenuContextValue {
    open: boolean;
    setOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

const DropdownMenuContext = React.createContext<DropdownMenuContextValue | null>(null);

export interface DropdownMenuProps {
    children: React.ReactNode;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
}

export function DropdownMenu({ children, open: controlledOpen, onOpenChange }: DropdownMenuProps) {
    const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
    const isControlled = controlledOpen !== undefined;
    const open = isControlled ? controlledOpen : uncontrolledOpen;

    const setOpen: React.Dispatch<React.SetStateAction<boolean>> = React.useCallback(
        (value) => {
            const next = typeof value === 'function' ? value(open) : value;
            if (!isControlled) {
                setUncontrolledOpen(next);
            }
            onOpenChange?.(next);
        },
        [isControlled, open, onOpenChange]
    );

    const containerRef = React.useRef<HTMLDivElement>(null);

    React.useEffect(() => {
        if (!open) return;
        const handleClickOutside = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [open, setOpen]);

    return (
        <DropdownMenuContext.Provider value={{ open, setOpen }}>
            <div ref={containerRef} className="relative inline-block text-left">
                {children}
            </div>
        </DropdownMenuContext.Provider>
    );
}

export interface DropdownMenuTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    asChild?: boolean;
}

export const DropdownMenuTrigger = React.forwardRef<HTMLButtonElement, DropdownMenuTriggerProps>(
    ({ className = '', children, asChild = false, onClick, ...props }, ref) => {
        const ctx = React.useContext(DropdownMenuContext);

        const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
            ctx?.setOpen((prev) => !prev);
            onClick?.(e);
        };

        if (asChild && React.isValidElement(children)) {
            return React.cloneElement(children as React.ReactElement<Record<string, unknown>>, {
                onClick: handleClick,
                'aria-expanded': ctx?.open ?? false,
                'aria-haspopup': 'menu',
            });
        }

        return (
            <button
                ref={ref}
                type="button"
                aria-expanded={ctx?.open ?? false}
                aria-haspopup="menu"
                onClick={handleClick}
                className={className}
                {...props}
            >
                {children}
            </button>
        );
    }
);
DropdownMenuTrigger.displayName = 'DropdownMenuTrigger';

export interface DropdownMenuContentProps extends React.HTMLAttributes<HTMLDivElement> {
    align?: 'start' | 'center' | 'end';
    side?: 'bottom' | 'top' | 'right';
    sideOffset?: number;
}

export const DropdownMenuContent = React.forwardRef<HTMLDivElement, DropdownMenuContentProps>(
    ({ className = '', align = 'end', side = 'bottom', sideOffset = 8, children, style, ...props }, ref) => {
        const ctx = React.useContext(DropdownMenuContext);

        if (!ctx?.open) return null;

        const positionClass =
            side === 'right'
                ? 'left-full bottom-0 origin-bottom-left'
                : side === 'top'
                ? `${align === 'start' ? 'left-0' : align === 'center' ? 'left-1/2 -translate-x-1/2' : 'right-0'} bottom-full origin-bottom`
                : `${align === 'start' ? 'left-0 origin-top-left' : align === 'center' ? 'left-1/2 -translate-x-1/2 origin-top' : 'right-0 origin-top-right'} top-full`;

        const offsetStyle: React.CSSProperties =
            side === 'right'
                ? { marginLeft: sideOffset, ...style }
                : side === 'top'
                ? { marginBottom: sideOffset, ...style }
                : { marginTop: sideOffset, ...style };

        return (
            <div
                ref={ref}
                role="menu"
                style={offsetStyle}
                className={`absolute z-[10000] min-w-[14rem] rounded-2xl border border-black/[0.08] dark:border-white/[0.12] bg-white/95 dark:bg-[rgba(24,24,27,0.97)] p-1.5 text-foreground shadow-[0_20px_50px_rgba(0,0,0,0.18)] dark:shadow-[0_25px_65px_rgba(0,0,0,0.65)] backdrop-blur-2xl backdrop-saturate-180 animate-in fade-in zoom-in-95 duration-150 ${positionClass} ${className}`}
                {...props}
            >
                {children}
            </div>
        );
    }
);
DropdownMenuContent.displayName = 'DropdownMenuContent';

export const DropdownMenuLabel = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
    ({ className = '', ...props }, ref) => (
        <div
            ref={ref}
            className={`px-2.5 py-2 text-xs font-semibold text-foreground ${className}`}
            {...props}
        />
    )
);
DropdownMenuLabel.displayName = 'DropdownMenuLabel';

export const DropdownMenuSeparator = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
    ({ className = '', ...props }, ref) => (
        <div
            ref={ref}
            role="separator"
            className={`-mx-1 my-1 h-px bg-black/[0.06] dark:bg-white/[0.08] ${className}`}
            {...props}
        />
    )
);
DropdownMenuSeparator.displayName = 'DropdownMenuSeparator';

export interface DropdownMenuItemProps extends React.HTMLAttributes<HTMLDivElement> {
    asChild?: boolean;
}

export const DropdownMenuItem = React.forwardRef<HTMLDivElement, DropdownMenuItemProps>(
    ({ className = '', children, onClick, ...props }, ref) => {
        const ctx = React.useContext(DropdownMenuContext);

        return (
            <div
                ref={ref}
                role="menuitem"
                onClick={(e) => {
                    onClick?.(e);
                    ctx?.setOpen(false);
                }}
                className={`relative flex cursor-pointer select-none items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium outline-none transition-colors hover:bg-black/5 dark:hover:bg-white/[0.08] ${className}`}
                {...props}
            >
                {children}
            </div>
        );
    }
);
DropdownMenuItem.displayName = 'DropdownMenuItem';
