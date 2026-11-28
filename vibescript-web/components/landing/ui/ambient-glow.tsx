'use client';

import React from 'react';

export type GlowColor = 'pink' | 'purple' | 'blue' | 'cyan' | 'amber' | 'emerald';
export type GlowPosition = 'center' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'left' | 'right';
export type GlowSize = 'sm' | 'md' | 'lg' | 'xl';

export interface AmbientGlowProps {
  color?: GlowColor;
  position?: GlowPosition;
  size?: GlowSize;
  opacity?: number;
  className?: string;
  style?: React.CSSProperties;
}

const colorMap: Record<GlowColor, { bg: string; radial: string }> = {
  pink: {
    bg: 'bg-pink-500/15 dark:bg-pink-500/22',
    radial: 'rgba(236, 72, 153, 0.22)',
  },
  purple: {
    bg: 'bg-purple-500/15 dark:bg-purple-500/22',
    radial: 'rgba(168, 85, 247, 0.22)',
  },
  blue: {
    bg: 'bg-blue-500/12 dark:bg-blue-500/20',
    radial: 'rgba(59, 130, 246, 0.20)',
  },
  cyan: {
    bg: 'bg-cyan-500/12 dark:bg-cyan-500/18',
    radial: 'rgba(6, 182, 212, 0.18)',
  },
  amber: {
    bg: 'bg-amber-500/12 dark:bg-amber-500/18',
    radial: 'rgba(245, 158, 11, 0.18)',
  },
  emerald: {
    bg: 'bg-emerald-500/12 dark:bg-emerald-500/18',
    radial: 'rgba(16, 185, 129, 0.18)',
  },
};

const sizeMap: Record<GlowSize, string> = {
  sm: 'w-48 h-48 blur-2xl',
  md: 'w-72 h-72 sm:w-80 sm:h-80 blur-3xl',
  lg: 'w-96 h-96 sm:w-[28rem] sm:h-[28rem] blur-[85px]',
  xl: 'w-[28rem] h-[28rem] sm:w-[36rem] sm:h-[36rem] blur-[110px]',
};

const positionMap: Record<GlowPosition, string> = {
  center: 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2',
  'top-left': '-top-10 -left-10',
  'top-right': '-top-10 -right-10',
  'bottom-left': '-bottom-10 -left-10',
  'bottom-right': '-bottom-10 -right-10',
  left: 'top-1/2 -left-12 -translate-y-1/2',
  right: 'top-1/2 -right-12 -translate-y-1/2',
};

export const AmbientGlow: React.FC<AmbientGlowProps> = ({
  color = 'purple',
  position = 'center',
  size = 'md',
  opacity,
  className = '',
  style,
}) => {
  const chosenColor = colorMap[color] || colorMap.purple;
  const chosenSize = sizeMap[size] || sizeMap.md;
  const chosenPos = positionMap[position] || positionMap.center;

  return (
    <div
      aria-hidden="true"
      className={`absolute pointer-events-none rounded-full select-none -z-10 ${chosenPos} ${chosenSize} ${chosenColor.bg} ${className}`}
      style={{
        background: `radial-gradient(circle, ${chosenColor.radial} 0%, transparent 70%)`,
        opacity: opacity !== undefined ? opacity : undefined,
        ...style,
      }}
    />
  );
};

