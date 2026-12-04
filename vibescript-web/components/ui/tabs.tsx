'use client';

import * as React from 'react';

interface TabsContextValue {
    value: string;
    onValueChange: (value: string) => void;
}

const TabsContext = React.createContext<TabsContextValue | null>(null);

export interface TabsProps extends React.HTMLAttributes<HTMLDivElement> {
    defaultValue?: string;
    value?: string;
    onValueChange?: (value: string) => void;
}

export function Tabs({
    defaultValue = '',
    value: controlledValue,
    onValueChange,
    className = '',
    children,
    ...props
}: TabsProps) {
    const [uncontrolledValue, setUncontrolledValue] = React.useState(defaultValue);
    const isControlled = controlledValue !== undefined;
    const value = isControlled ? controlledValue : uncontrolledValue;

    const handleValueChange = React.useCallback(
        (next: string) => {
            if (!isControlled) {
                setUncontrolledValue(next);
            }
            onValueChange?.(next);
        },
        [isControlled, onValueChange]
    );

    return (
        <TabsContext.Provider value={{ value, onValueChange: handleValueChange }}>
            <div className={className} {...props}>
                {children}
            </div>
        </TabsContext.Provider>
    );
}

export const TabsList = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
    ({ className = '', ...props }, ref) => (
        <div
            ref={ref}
            role="tablist"
            className={`inline-flex h-10 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800/80 p-1 text-zinc-500 dark:text-zinc-400 border border-zinc-200/80 dark:border-zinc-700/70 ${className}`}
            {...props}
        />
    )
);
TabsList.displayName = 'TabsList';

export interface TabsTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    value: string;
}

export const TabsTrigger = React.forwardRef<HTMLButtonElement, TabsTriggerProps>(
    ({ className = '', value, onClick, children, ...props }, ref) => {
        const ctx = React.useContext(TabsContext);
        const isActive = ctx?.value === value;

        return (
            <button
                ref={ref}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-state={isActive ? 'active' : 'inactive'}
                onClick={(e) => {
                    ctx?.onValueChange(value);
                    onClick?.(e);
                }}
                className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all cursor-pointer outline-none ${
                    isActive
                        ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs font-semibold border border-zinc-200/70 dark:border-zinc-700'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                } ${className}`}
                {...props}
            >
                {children}
            </button>
        );
    }
);
TabsTrigger.displayName = 'TabsTrigger';

export interface TabsContentProps extends React.HTMLAttributes<HTMLDivElement> {
    value: string;
}

export const TabsContent = React.forwardRef<HTMLDivElement, TabsContentProps>(
    ({ className = '', value, children, ...props }, ref) => {
        const ctx = React.useContext(TabsContext);

        if (ctx?.value !== value) {
            return null;
        }

        return (
            <div
                ref={ref}
                role="tabpanel"
                data-state="active"
                className={`mt-5 outline-none animate-in fade-in duration-150 ${className}`}
                {...props}
            >
                {children}
            </div>
        );
    }
);
TabsContent.displayName = 'TabsContent';
