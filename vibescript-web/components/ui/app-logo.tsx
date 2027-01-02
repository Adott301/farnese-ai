import React from 'react';
import Image, { type ImageProps } from 'next/image';

export interface AppLogoProps extends Omit<ImageProps, 'src' | 'alt'> {
  alt?: string;
  width?: number;
  height?: number;
  className?: string;
}

export function AppLogo({
  className,
  width = 40,
  height = 40,
  alt = 'Farnese Logo',
  priority = true,
  ...props
}: AppLogoProps) {
  return (
    <div
      className={`relative flex items-center justify-center rounded-2xl overflow-hidden shrink-0 ${className ?? ''}`}
    >
      <Image
        src="/logo.png"
        alt={alt}
        width={width}
        height={height}
        className="dark:hidden object-cover w-full h-full"
        priority={priority}
        {...props}
      />
      <Image
        src="/logo-black.jpg"
        alt={alt}
        width={width}
        height={height}
        className="hidden dark:block object-cover w-full h-full"
        priority={priority}
        {...props}
      />
    </div>
  );
}
