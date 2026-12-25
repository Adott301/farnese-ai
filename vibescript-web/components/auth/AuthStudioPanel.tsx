'use client';

import { useState } from 'react';
import Image from 'next/image';
import { WandSparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';

export function AuthStudioPanel() {
  const t = useTranslations('Login');
  const [imageError, setImageError] = useState(false);

  return (
    <div className="hidden lg:relative lg:block h-full min-h-[100dvh] w-full overflow-hidden bg-black">
      {!imageError ? (
        <div className="relative h-full w-full">
          <Image
            src="/landing/studio.jpg"
            alt="FARNESE.AI Studio"
            fill
            priority
            sizes="50vw"
            className="object-cover h-full w-full"
            onError={() => setImageError(true)}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-black/10 to-transparent pointer-events-none" />
          <div className="absolute bottom-8 left-8 right-8 z-10 space-y-2 rounded-xl border border-white/10 bg-black/55 p-6 text-white backdrop-blur-md">
            <h2
              className="text-xl font-semibold leading-snug text-white sm:text-2xl"
              style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif' }}
            >
              {t('captionTitle')}
            </h2>
            <p className="text-xs leading-relaxed text-white/75 sm:text-sm">
              {t('captionDescription')}
            </p>
          </div>
        </div>
      ) : (
        <div className="relative flex h-full w-full flex-col items-center justify-center bg-zinc-950 p-12 text-center text-white">
          <div className="mb-6 flex size-16 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-white/80">
            <WandSparkles className="size-8" />
          </div>
          <h2
            className="text-2xl font-semibold text-white mb-2"
            style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif' }}
          >
            {t('studioTitle')}
          </h2>
          <p className="text-sm text-white/70 max-w-sm">
            {t('studioDescription')}
          </p>
        </div>
      )}
    </div>
  );
}
