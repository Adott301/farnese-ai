'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';

export const Navbar = () => {
  const params = useParams();
  const locale = (params?.locale as string) || 'vi';

  return (
    <header className="h-11 w-full bg-transparent">
      <div className="mx-auto flex h-full max-w-7xl items-center px-4 sm:px-8">
        <Link href={`/${locale}`} className="py-1 font-semibold tracking-wide text-[13px] text-foreground drop-shadow-[0_1px_2px_rgba(255,255,255,0.75)] dark:drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]" aria-label="FARNESE">
          FARNESE
        </Link>
      </div>
    </header>
  );
};

export default Navbar;
