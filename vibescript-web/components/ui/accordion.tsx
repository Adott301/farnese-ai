'use client';

import * as React from 'react';
import { ChevronDown } from 'lucide-react';

interface AccordionContextValue {
    type: 'single' | 'multiple';
    openValues: string[];
    toggleItem: (value: string) => void;
}

const AccordionContext = React.createContext<AccordionContextValue | null>(null);

interface AccordionItemContextValue {
    value: string;
    isOpen: boolean;
}

const AccordionItemContext = React.createContext<AccordionItemContextValue | null>(null);

export interface AccordionSingleProps {
    type: 'single';
    collapsible?: boolean;
    value?: string;
    defaultValue?: string;
    onValueChange?: (value: string) => void;
    className?: string;
    children: React.ReactNode;
}

export interface AccordionMultipleProps {
    type: 'multiple';
    value?: string[];
    defaultValue?: string[];
    onValueChange?: (value: string[]) => void;
    className?: string;
    children: React.ReactNode;
}

export type AccordionProps = AccordionSingleProps | AccordionMultipleProps;

export function Accordion(props: AccordionProps) {
    const { type, className = '', children } = props;

    const [internalSingle, setInternalSingle] = React.useState<string>(
        type === 'single' ? (props.defaultValue ?? '') : ''
    );
    const [internalMultiple, setInternalMultiple] = React.useState<string[]>(
        type === 'multiple' ? (props.defaultValue ?? []) : []
    );

    const isControlled = props.value !== undefined;

    const openValues = React.useMemo(() => {
        if (type === 'single') {
            const current = isControlled ? (props.value as string) : internalSingle;
            return current ? [current] : [];
        }
        return isControlled ? (props.value as string[]) : internalMultiple;
    }, [type, isControlled, props.value, internalSingle, internalMultiple]);

    const toggleItem = React.useCallback(
        (itemValue: string) => {
            if (type === 'single') {
                const collapsible = props.collapsible ?? false;
                const current = isControlled ? (props.value as string) : internalSingle;
                const next = current === itemValue ? (collapsible ? '' : itemValue) : itemValue;
                if (!isControlled) {
                    setInternalSingle(next);
                }
                props.onValueChange?.(next);
            } else {
                const current = isControlled ? (props.value as string[]) : internalMultiple;
                const exists = current.includes(itemValue);
                const next = exists
                    ? current.filter((v) => v !== itemValue)
                    : [...current, itemValue];
                if (!isControlled) {
                    setInternalMultiple(next);
                }
                props.onValueChange?.(next);
            }
        },
        [type, isControlled, props, internalSingle, internalMultiple]
    );

    return (
        <AccordionContext.Provider value={{ type, openValues, toggleItem }}>
            <div className={`w-full ${className}`}>{children}</div>
        </AccordionContext.Provider>
    );
}

export interface AccordionItemProps extends React.HTMLAttributes<HTMLDivElement> {
    value: string;
}

export const AccordionItem = React.forwardRef<HTMLDivElement, AccordionItemProps>(
    ({ className = '', value, children, ...props }, ref) => {
        const ctx = React.useContext(AccordionContext);
        const isOpen = ctx ? ctx.openValues.includes(value) : false;

        return (
            <AccordionItemContext.Provider value={{ value, isOpen }}>
                <div
                    ref={ref}
                    data-state={isOpen ? 'open' : 'closed'}
                    className={`border-b border-zinc-200 dark:border-zinc-800 ${className}`}
                    {...props}
                >
                    {children}
                </div>
            </AccordionItemContext.Provider>
        );
    }
);
AccordionItem.displayName = 'AccordionItem';

export interface AccordionTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {}

export const AccordionTrigger = React.forwardRef<HTMLButtonElement, AccordionTriggerProps>(
    ({ className = '', children, onClick, ...props }, ref) => {
        const accordionCtx = React.useContext(AccordionContext);
        const itemCtx = React.useContext(AccordionItemContext);
        const isOpen = itemCtx?.isOpen ?? false;

        return (
            <button
                ref={ref}
                type="button"
                aria-expanded={isOpen}
                data-state={isOpen ? 'open' : 'closed'}
                onClick={(e) => {
                    if (itemCtx && accordionCtx) {
                        accordionCtx.toggleItem(itemCtx.value);
                    }
                    onClick?.(e);
                }}
                className={`flex w-full items-center justify-between gap-3 py-3 text-left text-sm font-medium transition-all cursor-pointer outline-none ${className}`}
                {...props}
            >
                <div className="min-w-0 flex-1">{children}</div>
                <ChevronDown
                    className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-primary' : ''
                    }`}
                />
            </button>
        );
    }
);
AccordionTrigger.displayName = 'AccordionTrigger';

export interface AccordionContentProps extends React.HTMLAttributes<HTMLDivElement> {}

export const AccordionContent = React.forwardRef<HTMLDivElement, AccordionContentProps>(
    ({ className = '', children, ...props }, ref) => {
        const itemCtx = React.useContext(AccordionItemContext);
        const isOpen = itemCtx?.isOpen ?? false;

        return (
            <div
                ref={ref}
                data-state={isOpen ? 'open' : 'closed'}
                aria-hidden={!isOpen}
                className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                    isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                }`}
                {...props}
            >
                <div className="overflow-hidden">
                    <div className={`pb-3 pt-1 ${className}`}>{children}</div>
                </div>
            </div>
        );
    }
);
AccordionContent.displayName = 'AccordionContent';
