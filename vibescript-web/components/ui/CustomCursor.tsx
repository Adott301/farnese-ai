'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { motion, useMotionValue, useSpring } from 'framer-motion';

export function CustomCursor() {
    const pathname = usePathname();
    const isChatRoute = Boolean(pathname?.includes('/chat'));
    const [isVisible, setIsVisible] = useState(false);
    const [isHovering, setIsHovering] = useState(false);

    const cursorX = useMotionValue(-100);
    const cursorY = useMotionValue(-100);

    const springConfig = { damping: 20, stiffness: 220, mass: 0.65 };
    const cursorXSpring = useSpring(cursorX, springConfig);
    const cursorYSpring = useSpring(cursorY, springConfig);

    useEffect(() => {
        if (isChatRoute) {
            return;
        }
        // Chỉ kích hoạt hiệu ứng trên thiết bị có con trỏ chuột (pointer: fine)
        if (typeof window === 'undefined' || !window.matchMedia('(pointer: fine)').matches) {
            return;
        }

        const handleMouseMove = (e: MouseEvent) => {
            // Căn tâm hình tròn 14px (w-3.5 h-3.5) theo tọa độ chuột
            cursorX.set(e.clientX - 7);
            cursorY.set(e.clientY - 7);
            setIsVisible((prev) => (prev ? prev : true));

            const target = e.target as HTMLElement | null;
            const interactiveEl = target?.closest('a, button, [role="button"], select, label[for]');
            setIsHovering(Boolean(interactiveEl));
        };

        const handleMouseLeave = () => {
            setIsVisible(false);
            setIsHovering(false);
        };

        const handleMouseEnter = () => {
            setIsVisible(true);
        };

        window.addEventListener('mousemove', handleMouseMove, { passive: true });
        document.addEventListener('mouseleave', handleMouseLeave);
        document.addEventListener('mouseenter', handleMouseEnter);

        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            document.removeEventListener('mouseleave', handleMouseLeave);
            document.removeEventListener('mouseenter', handleMouseEnter);
        };
    }, [cursorX, cursorY, isChatRoute]);

    if (isChatRoute) {
        return null;
    }

    return (
        <motion.div
            aria-hidden="true"
            style={{
                x: cursorXSpring,
                y: cursorYSpring,
            }}
            animate={{
                scale: isHovering ? 2 : 1,
                opacity: isVisible ? (isHovering ? 0.85 : 1) : 0,
            }}
            transition={{
                scale: { type: 'spring', stiffness: 400, damping: 25 },
                opacity: { duration: 0.15 },
            }}
            className={`pointer-events-none fixed top-0 left-0 z-[9999] hidden md:block size-3.5 rounded-full mix-blend-screen shadow-[0_0_12px_rgba(236,72,153,0.8)] transition-colors duration-150 ${
                isHovering ? 'bg-pink-400 ring-2 ring-pink-300/60' : 'bg-pink-500'
            }`}
        />
    );
}
