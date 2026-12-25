import { HeroSearch } from '@/components/landing/HeroSearch';
import Navbar from '@/components/landing/navbar';

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Navbar />
      <main className="min-h-0 flex-1">
        <HeroSearch />
      </main>
    </div>
  );
}
