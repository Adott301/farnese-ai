'use client';

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface AccordionContextType {
  openItem: string | null;
  toggleItem: (value: string) => void;
}

const AccordionContext = React.createContext<AccordionContextType>({
  openItem: null,
  toggleItem: () => {},
});

export const Accordion = ({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
  type?: "single" | "multiple";
  collapsible?: boolean;
}) => {
  const [openItem, setOpenItem] = React.useState<string | null>("item-1");

  const toggleItem = (value: string) => {
    setOpenItem((prev) => (prev === value ? null : value));
  };

  return (
    <AccordionContext.Provider value={{ openItem, toggleItem }}>
      <div className={cn("space-y-3", className)}>{children}</div>
    </AccordionContext.Provider>
  );
};

export const AccordionItem = ({
  value,
  children,
  className,
}: {
  value: string;
  children: React.ReactNode;
  className?: string;
}) => {
  const { openItem } = React.useContext(AccordionContext);
  const isOpen = openItem === value;

  return (
    <div
      data-value={value}
      className={cn(
        /* Frosted glass item — same material as other cards */
        "rounded-2xl border overflow-hidden",
        isOpen
          ? "border-primary/40 bg-card/80 shadow-md shadow-primary/6"
          : "border-white/[0.07] bg-card/55 hover:border-primary/25",
        className
      )}
      style={{
        backdropFilter: 'blur(20px) saturate(1.8)',
        WebkitBackdropFilter: 'blur(20px) saturate(1.8)',
        transition: 'border-color 240ms cubic-bezier(0.23,1,0.32,1), box-shadow 240ms cubic-bezier(0.23,1,0.32,1)',
      }}
    >
      {React.Children.map(children, (child) => {
        if (React.isValidElement(child)) {
          return React.cloneElement(child as React.ReactElement<any>, { value });
        }
        return child;
      })}
    </div>
  );
};

export const AccordionTrigger = ({
  children,
  value,
  className,
}: {
  children: React.ReactNode;
  value?: string;
  className?: string;
}) => {
  const { openItem, toggleItem } = React.useContext(AccordionContext);
  const isOpen = openItem === value;

  return (
    <button
      type="button"
      onClick={() => value && toggleItem(value)}
      className={cn(
        "flex w-full items-center justify-between px-5 py-4 sm:py-5 text-left cursor-pointer group",
        className
      )}
      /* Tactile feedback via globals.css :active rule */
    >
      <span
        className="text-sm sm:text-base font-bold pr-4"
        style={{
          color: isOpen ? 'var(--primary)' : 'var(--foreground)',
          transition: 'color 200ms cubic-bezier(0.23,1,0.32,1)',
        }}
      >
        {children}
      </span>

      {/* Chevron — xoay mượt bằng transform với ease-out token */}
      <div
        className="flex size-8 shrink-0 items-center justify-center rounded-full"
        style={{
          background: isOpen ? 'rgba(219,39,119,0.12)' : 'var(--secondary)',
          color: isOpen ? 'var(--primary)' : 'var(--muted-foreground)',
          transition: 'background 200ms cubic-bezier(0.23,1,0.32,1), color 200ms cubic-bezier(0.23,1,0.32,1)',
        }}
      >
        <ChevronDown
          className="size-4.5"
          style={{
            transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 300ms cubic-bezier(0.23,1,0.32,1)',
          }}
        />
      </div>
    </button>
  );
};

/* ── AccordionContent: max-height CSS transition cho expand/collapse mượt ── */
export const AccordionContent = ({
  children,
  value,
  className,
}: {
  children: React.ReactNode;
  value?: string;
  className?: string;
}) => {
  const { openItem } = React.useContext(AccordionContext);
  const isOpen = openItem === value;
  const contentRef = React.useRef<HTMLDivElement>(null);
  const [height, setHeight] = React.useState(0);

  /* Đo chiều cao thực tế của nội dung để animate max-height chính xác */
  React.useEffect(() => {
    if (contentRef.current) {
      setHeight(contentRef.current.scrollHeight);
    }
  }, [children]);

  return (
    <div
      style={{
        maxHeight: isOpen ? `${height}px` : '0px',
        overflow: 'hidden',
        /* ease-out 300ms — Emil Kowalski accordion recipe */
        transition: 'max-height 300ms cubic-bezier(0.23,1,0.32,1)',
      }}
    >
      <div
        ref={contentRef}
        className={cn(
          "px-5 pb-5 pt-0 text-xs sm:text-sm text-muted-foreground leading-relaxed border-t border-border/30 pt-3.5",
          className
        )}
        style={{
          opacity: isOpen ? 1 : 0,
          transition: 'opacity 200ms cubic-bezier(0.23,1,0.32,1)',
          transitionDelay: isOpen ? '80ms' : '0ms',
        }}
      >
        {children}
      </div>
    </div>
  );
};

