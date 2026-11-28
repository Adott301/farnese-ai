'use client';

import React from 'react';
import { Navbar } from '@/components/landing/navbar';
import { HeroSearch } from '@/components/landing/HeroSearch';
import { FeaturesSection } from '@/components/landing/features';
import { BenefitsSection } from '@/components/landing/benefits';
import { ServicesSection } from '@/components/landing/services';
import { PricingSection } from '@/components/landing/pricing';
import { ContactSection } from '@/components/landing/contact';
import { FAQSection } from '@/components/landing/faq';
import { FooterSection } from '@/components/landing/footer';

export default function HomePage() {
  React.useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash) {
      const targetId = window.location.hash.replace('#', '');
      const el = document.getElementById(targetId);
      if (el) {
        setTimeout(() => {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 150);
      }
    }
  }, []);

  return (
    <div className="min-h-full flex flex-col bg-background text-foreground min-w-0 selection:bg-primary/20 selection:text-primary relative">
      <Navbar />
      <main className="flex-1 min-w-0 relative">
        <HeroSearch />
        <FeaturesSection />
        <BenefitsSection />
        <ServicesSection />
        <PricingSection />
        <ContactSection />
        <FAQSection />
      </main>
      <FooterSection />
    </div>
  );
}
