'use client';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import { useTheme } from 'next-themes';

export interface DashboardPreviewProps {
  className?: string;
  lightImageSrc?: string;
  darkImageSrc?: string;
}

export const DashboardPreview: React.FC<DashboardPreviewProps> = ({
  className = '',
  lightImageSrc = '/landing/hero-image-light.jpeg',
  darkImageSrc = '/landing/hero-image-dark.jpeg',
}) => {
  const { theme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted ? (resolvedTheme === 'dark' || theme === 'dark') : true;
  const currentImageSrc = isDark ? darkImageSrc : lightImageSrc;

  return (
    <div className={`relative z-10 w-full max-w-6xl xl:max-w-7xl mx-auto px-2 sm:px-4 ${className}`}>
      {/* Ambient Glow phía sau Dashboard Preview */}
      <div
        className="absolute -top-8 left-1/2 -translate-x-1/2 w-[90%] h-48 sm:h-72 rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(219,39,119,0.22) 0%, rgba(124,58,237,0.14) 45%, transparent 70%)',
          filter: 'blur(75px)',
        }}
      />

      {/* Khung Retina Studio Display với viền sáng & bóng đổ tách biệt nổi bật */}
      <div
        className="relative rounded-[22px] sm:rounded-[32px] p-[3px] sm:p-[5px] transition-all duration-300 shadow-[0_30px_60px_-15px_rgba(0,0,0,0.2)] dark:shadow-[0_28px_90px_-15px_rgba(0,0,0,0.65)] border border-black/5 dark:border-white/20 ring-1 ring-black/5 dark:ring-white/10"
        style={{
          background: isDark
            ? 'linear-gradient(145deg, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0.06) 50%, rgba(255,255,255,0.16) 100%)'
            : 'linear-gradient(145deg, rgba(255,255,255,0.85) 0%, rgba(240,240,245,0.35) 50%, rgba(255,255,255,0.75) 100%)',
        }}
      >
        {/* Vành màn hình bên trong */}
        <div
          className="relative rounded-[19px] sm:rounded-[28px] bg-white/95 dark:bg-[#121214] p-1.5 sm:p-2.5 overflow-hidden backdrop-blur-xl border border-black/5 dark:border-white/10"
          style={{
            boxShadow: isDark
              ? 'inset 0 1px 0 rgba(255,255,255,0.12)'
              : 'inset 0 1px 2px rgba(0,0,0,0.06)',
          }}
        >
          {/* Render DUY NHẤT 1 ảnh Dashboard tương ứng với Theme (Dark hoặc Light) */}
          <Image
            key={isDark ? 'dashboard-preview-dark' : 'dashboard-preview-light'}
            src={currentImageSrc}
            width={1400}
            height={820}
            alt={isDark ? 'FARNESE.AI Studio Dark Preview' : 'FARNESE.AI Studio Light Preview'}
            priority
            sizes="(max-width: 768px) 100vw, (max-width: 1400px) 95vw, 1400px"
            className="w-full h-auto rounded-[15px] sm:rounded-[22px] object-cover block transition-opacity duration-300 select-none pointer-events-none"
            style={{ width: '100%', height: 'auto', display: 'block' }}
          />
        </div>
      </div>
    </div>
  );
};

export default DashboardPreview;


