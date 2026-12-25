'use client';

import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { features } from '@/data/features';
import { FeatureCard } from './FeatureCard';

const filters = [
    { key: 'all', label: 'All Capabilities' },
    { key: 'audio', label: 'Audio & Voice' },
    { key: 'creative', label: 'Creative Writing' },
    { key: 'workflows', label: 'Workflows' },
] as const;

export function FeaturesSection() {
    const [activeFilter, setActiveFilter] = useState<string>('all');

    const visibleFeatures = features.filter(
        (f) => activeFilter === 'all' || f.category === activeFilter
    );

    return (
        <section className="relative w-full py-space-3xl overflow-hidden">
            <div className="absolute top-12 left-1/2 -translate-x-1/2 w-[720px] h-[360px]
        bg-gradient-to-tr from-primary-container/20 via-secondary/15 to-transparent
        blur-[120px] pointer-events-none rounded-full" />

            {/* Đã xóa mx-auto ở đây để không căn giữa toàn bộ khối */}
            <div className="relative max-w-7xl px-gutter-mobile lg:px-gutter-desktop">

                {/* 1. Đổi items-center text-center thành items-start text-left */}
                {/* Đã xóa mx-auto ở thẻ div này */}
                <div className="flex flex-col items-start text-left max-w-4xl mb-space-2xl">
                    <div className="inline-flex items-center gap-space-xs px-space-md py-space-2xs rounded-full bg-surface-container-high shadow-sm mb-space-md">
                        <Sparkles className="text-secondary animate-pulse" size={16} />
                        <span className="text-label-badge text-secondary-container tracking-widest uppercase">
                            Capabilities & Workflows
                        </span>
                    </div>

                    {/* 2. Giảm font size từ text-display-hero xuống text-4xl sm:text-5xl để cân đối với Sidebar */}
                    <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-on-surface tracking-tight mb-space-md">
                        From lyrical vibes to{' '}
                        <span className="bg-gradient-to-r from-primary via-primary-container to-secondary bg-clip-text text-transparent">
                            production-ready scripts
                        </span>.
                    </h2>

                    <p className="text-body-lg text-on-surface-variant max-w-2xl leading-relaxed">
                        Turn musical rhythms, emotional bars, and raw verses into captivating podcasts, voice-over screenplays, and multi-format stories.
                    </p>

                    <div className="flex items-center gap-2 mt-space-lg mb-space-xs px-3 py-1 rounded-full bg-card border border-border">
                        <span className="w-2 h-2 rounded-full bg-primary animate-pulse shadow-[0_0_8px_currentColor]" />
                        <span className="text-code-meta text-on-surface-variant">
                            <span className="text-primary font-semibold">1 Live Feature</span> · 5 In Development
                        </span>
                    </div>

                    {/* Đổi justify-center thành justify-start cho các tab filter */}
                    <div className="flex items-center flex-wrap justify-start gap-space-xs mt-space-xl p-space-2xs bg-surface-container-low rounded-full shadow-md">
                        {filters.map((f) => (
                            <button
                                key={f.key}
                                type="button"
                                onClick={() => setActiveFilter(f.key)}
                                className={`px-space-md py-space-xs rounded-full text-label-script transition-all duration-200 ${activeFilter === f.key
                                    ? 'text-on-surface bg-surface-container-highest'
                                    : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
                                    }`}
                            >
                                {f.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-space-lg mb-space-3xl">
                    {visibleFeatures.map((feature) => (
                        <FeatureCard key={feature.id} feature={feature} />
                    ))}
                </div>
            </div>
        </section>
    );
}