'use client';

import React, { useState, useEffect, useRef, Suspense } from 'react';
import Image from 'next/image';
import { usePathname, useSearchParams } from 'next/navigation';

const PageTransitionLoaderInner: React.FC = () => {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isLoading, setIsLoading] = useState(false);
  const [isFadingOut, setIsFadingOut] = useState(false);

  // Lưu URL trước đó để chỉ kích hoạt khi URL thực sự thay đổi
  const prevUrlRef = useRef<string | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const fadeTimerRef = useRef<NodeJS.Timeout | null>(null);
  const safetyTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Kích hoạt loader với hiệu ứng hiển thị trong khoảng 500ms - 800ms
  const startTransition = (durationMs = 650) => {
    setIsFadingOut(false);
    setIsLoading(true);

    if (timerRef.current) clearTimeout(timerRef.current);
    if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
    if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);

    timerRef.current = setTimeout(() => {
      setIsFadingOut(true);
      fadeTimerRef.current = setTimeout(() => {
        setIsLoading(false);
        setIsFadingOut(false);
      }, 200);
    }, durationMs);

    // Timeout an toàn: tự động tắt sau 3.5s nếu route bị kẹt
    safetyTimerRef.current = setTimeout(() => {
      setIsLoading(false);
      setIsFadingOut(false);
    }, 3500);
  };

  // 1. Lắng nghe sự kiện click vào các liên kết nội bộ để hiển thị loader ngay tức thì (Zero lag)
  useEffect(() => {
    const handleAnchorClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest('a');
      if (!target) return;

      const href = target.getAttribute('href');
      if (
        !href ||
        href.startsWith('#') ||
        href.startsWith('mailto:') ||
        href.startsWith('tel:') ||
        target.target === '_blank'
      ) {
        return;
      }

      try {
        const targetUrl = new URL(href, window.location.origin);
        // Nếu cùng domain nhưng khác pathname -> Đang chuyển trang
        if (
          targetUrl.origin === window.location.origin &&
          targetUrl.pathname !== window.location.pathname
        ) {
          startTransition(750);
        }
      } catch {
        // Bỏ qua lỗi URL
      }
    };

    document.addEventListener('click', handleAnchorClick);
    return () => document.removeEventListener('click', handleAnchorClick);
  }, []);

  // 2. Lắng nghe custom event từ hệ thống (ví dụ: Logout, Router.push)
  useEffect(() => {
    const handleCustomStart = () => {
      startTransition(750);
    };

    window.addEventListener('farnese:page-transition-start', handleCustomStart);
    return () => window.removeEventListener('farnese:page-transition-start', handleCustomStart);
  }, []);

  // 3. Lắng nghe sự thay đổi của pathname từ next/navigation
  useEffect(() => {
    const currentUrl = `${pathname}?${searchParams.toString()}`;

    // Lần đầu tải trang: không hiển thị
    if (prevUrlRef.current === null) {
      prevUrlRef.current = currentUrl;
      return;
    }

    // Khi pathname thay đổi
    if (prevUrlRef.current !== currentUrl) {
      prevUrlRef.current = currentUrl;
      startTransition(650);
    }

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
    };
  }, [pathname, searchParams]);

  if (!isLoading) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Đang tải trang..."
      className={`fixed inset-0 z-[99999] flex flex-col items-center justify-center bg-black/90 backdrop-blur-sm pointer-events-auto select-none transition-opacity duration-200 ease-out ${
        isFadingOut ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Vòng hào quang mờ phía sau Logo (Ambient Glow) */}
      <div
        className="absolute w-48 h-48 rounded-full pointer-events-none opacity-40 animate-pulse"
        style={{
          background:
            'radial-gradient(circle, rgba(236,72,153,0.5) 0%, rgba(168,85,247,0.3) 50%, transparent 70%)',
          filter: 'blur(35px)',
        }}
      />

      {/* Cụm Logo Farnese.AI ở giữa với nhịp đập pulse */}
      <div className="relative flex flex-col items-center">
        <div className="relative size-16 sm:size-20 rounded-2xl overflow-hidden shadow-2xl ring-2 ring-pink-500/40 p-2.5 bg-black/60 backdrop-blur-xl animate-pulse">
          <Image
            src="/logo.png"
            alt="FARNESE.AI"
            width={80}
            height={80}
            priority
            className="size-full object-contain drop-shadow-[0_0_15px_rgba(236,72,153,0.5)]"
          />
        </div>

        {/* Tên thương hiệu */}
        <span
          className="mt-4 text-xs sm:text-sm font-semibold tracking-[0.2em] uppercase text-white/90"
          style={{
            fontFamily:
              '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", sans-serif',
          }}
        >
          FARNESE.AI
        </span>

        {/* Vòng tròn Loading Spinner kết hợp sóng âm thanh podcast */}
        <div className="flex items-center gap-3 mt-5">
          {/* Circular Spinner */}
          <div className="size-4 border-2 border-pink-500/30 border-t-pink-500 rounded-full animate-spin" />

          {/* Sóng âm thanh Audio Visualizer */}
          <div className="flex items-center gap-1 h-4">
            <span className="w-1 h-2 bg-pink-500/80 rounded-full animate-bounce [animation-delay:-0.3s]" />
            <span className="w-1 h-3.5 bg-pink-400/80 rounded-full animate-bounce [animation-delay:-0.15s]" />
            <span className="w-1 h-4 bg-purple-500/80 rounded-full animate-bounce" />
            <span className="w-1 h-3 bg-pink-500/80 rounded-full animate-bounce [animation-delay:-0.15s]" />
            <span className="w-1 h-2 bg-purple-400/80 rounded-full animate-bounce [animation-delay:-0.3s]" />
          </div>
        </div>
      </div>
    </div>
  );
};

export const PageTransitionLoader: React.FC = () => {
  return (
    <Suspense fallback={null}>
      <PageTransitionLoaderInner />
    </Suspense>
  );
};

export default PageTransitionLoader;
