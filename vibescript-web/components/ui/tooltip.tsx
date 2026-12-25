'use client';

import * as React from 'react';

interface TooltipContextValue {
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

const TooltipContext = React.createContext<TooltipContextValue | null>(null);

export function TooltipProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export function Tooltip({
  children,
  open: controlledOpen,
}: {
  children: React.ReactNode;
  open?: boolean;
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : uncontrolledOpen;

  return (
    <TooltipContext.Provider value={{ open, setOpen: setUncontrolledOpen }}>
      <span
        className="relative inline-flex items-center"
        onMouseEnter={() => setUncontrolledOpen(true)}
        onMouseLeave={() => setUncontrolledOpen(false)}
        onFocus={() => setUncontrolledOpen(true)}
        onBlur={() => setUncontrolledOpen(false)}
      >
        {children}
      </span>
    </TooltipContext.Provider>
  );
}

export interface TooltipTriggerProps extends React.HTMLAttributes<HTMLSpanElement> {
  asChild?: boolean;
}

export const TooltipTrigger = React.forwardRef<HTMLSpanElement, TooltipTriggerProps>(
  ({ children, asChild = false, className = '', ...props }, ref) => {
    if (asChild && React.isValidElement(children)) {
      return children;
    }
    return (
      <span ref={ref} className={`inline-flex items-center ${className}`} {...props}>
        {children}
      </span>
    );
  }
);
TooltipTrigger.displayName = 'TooltipTrigger';

export interface TooltipContentProps extends React.HTMLAttributes<HTMLDivElement> {
  side?: 'top' | 'bottom';
}

export const TooltipContent = React.forwardRef<HTMLDivElement, TooltipContentProps>(
  ({ children, side = 'top', className = '', ...props }, ref) => {
    const ctx = React.useContext(TooltipContext);
    if (!ctx?.open) return null;

    const posClass =
      side === 'bottom'
        ? 'top-full mt-2 left-1/2 -translate-x-1/2'
        : 'bottom-full mb-2 left-1/2 -translate-x-1/2';

    return (
      <div
        ref={ref}
        role="tooltip"
        className={`pointer-events-none absolute z-50 whitespace-nowrap rounded-lg border border-black/10 dark:border-white/10 bg-zinc-900 dark:bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg animate-in fade-in zoom-in-95 duration-150 ${posClass} ${className}`}
        {...props}
      >
        {children}
      </div>
    );
  }
);
TooltipContent.displayName = 'TooltipContent';
