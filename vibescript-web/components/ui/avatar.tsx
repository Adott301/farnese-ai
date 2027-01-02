'use client';

import * as React from 'react';

interface AvatarContextValue {
    imageLoaded: boolean;
    setImageLoaded: (loaded: boolean) => void;
    imageError: boolean;
    setImageError: (error: boolean) => void;
}

const AvatarContext = React.createContext<AvatarContextValue | null>(null);

export interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {}

export const Avatar = React.forwardRef<HTMLDivElement, AvatarProps>(
    ({ className = '', children, ...props }, ref) => {
        const [imageLoaded, setImageLoaded] = React.useState(false);
        const [imageError, setImageError] = React.useState(false);

        return (
            <AvatarContext.Provider value={{ imageLoaded, setImageLoaded, imageError, setImageError }}>
                <div
                    ref={ref}
                    className={`relative flex size-8 shrink-0 overflow-hidden rounded-full ${className}`}
                    {...props}
                >
                    {children}
                </div>
            </AvatarContext.Provider>
        );
    }
);
Avatar.displayName = 'Avatar';

export interface AvatarImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {}

export const AvatarImage = React.forwardRef<HTMLImageElement, AvatarImageProps>(
    ({ className = '', src, alt = '', onLoad, onError, ...props }, ref) => {
        const ctx = React.useContext(AvatarContext);

        React.useEffect(() => {
            if (!src) {
                ctx?.setImageError(true);
                ctx?.setImageLoaded(false);
            } else {
                ctx?.setImageError(false);
            }
        }, [src]); // eslint-disable-line react-hooks/exhaustive-deps

        if (!src || ctx?.imageError) {
            return null;
        }

        return (
            // eslint-disable-next-line @next/next/no-img-element
            <img
                ref={ref}
                src={src}
                alt={alt}
                className={`aspect-square size-full object-cover ${className}`}
                onLoad={(e) => {
                    ctx?.setImageLoaded(true);
                    onLoad?.(e);
                }}
                onError={(e) => {
                    ctx?.setImageError(true);
                    ctx?.setImageLoaded(false);
                    onError?.(e);
                }}
                {...props}
            />
        );
    }
);
AvatarImage.displayName = 'AvatarImage';

export interface AvatarFallbackProps extends React.HTMLAttributes<HTMLDivElement> {}

export const AvatarFallback = React.forwardRef<HTMLDivElement, AvatarFallbackProps>(
    ({ className = '', children, ...props }, ref) => {
        const ctx = React.useContext(AvatarContext);

        if (ctx?.imageLoaded && !ctx?.imageError) {
            return null;
        }

        return (
            <div
                ref={ref}
                className={`flex size-full items-center justify-center rounded-full bg-muted text-xs font-semibold ${className}`}
                {...props}
            >
                {children}
            </div>
        );
    }
);
AvatarFallback.displayName = 'AvatarFallback';
