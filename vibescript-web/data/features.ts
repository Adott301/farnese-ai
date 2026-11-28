import React from 'react';

export interface Feature {
    id: string;
    category: 'creative' | 'audio' | 'workflows';
    tags: readonly { label: string; color: 'primary' | 'secondary' | 'tertiary' }[];
    title: string;
    description: string;
    status: 'live' | 'coming-soon';
    href?: string;
    preview?: React.ReactNode | null;
}

export const features: Feature[] = [
    {
        id: 'lyric-to-story',
        category: 'creative',
        tags: [
            { label: 'NARRATIVE', color: 'primary' },
            { label: 'EMOTION', color: 'secondary' },
        ],
        title: 'Lyric-to-Story Engine',
        description: 'Transform any song lyrics into a first-person narrative script driven by mood and tone.',
        status: 'live',
        href: '/generator/radio?tab=text',
    },
    {
        id: 'radio-script',
        category: 'audio',
        tags: [{ label: 'PODCAST', color: 'secondary' }],
        title: 'Radio Script Mode',
        description: 'Generate podcast-ready scripts with natural pacing, pauses, and voice-over cues.',
        status: 'live',
        href: '/generator/radio',
    },
    {
        id: 'writer-style',
        category: 'creative',
        tags: [{ label: 'STYLE', color: 'tertiary' }],
        title: 'Writer Style Presets',
        description: 'Choose from literary styles — poetic, philosophical, minimalist — to match your creative voice.',
        status: 'coming-soon',
    },
    {
        id: 'multi-language',
        category: 'workflows',
        tags: [{ label: 'MULTILINGUAL', color: 'primary' }],
        title: 'Multi-Language Output',
        description: 'Generate scripts in Vietnamese, English, or other languages from the same lyrics input.',
        status: 'coming-soon',
    },
    {
        id: 'length-control',
        category: 'audio',
        tags: [{ label: 'LENGTH', color: 'secondary' }],
        title: 'Flexible Length Control',
        description: 'Adjust script length from short social captions to full-length narrative essays.',
        status: 'coming-soon',
    },
    {
        id: 'export',
        category: 'workflows',
        tags: [{ label: 'EXPORT', color: 'tertiary' }],
        title: 'One-Click Export',
        description: 'Copy or export finished scripts instantly, ready for voice-over or publishing.',
        status: 'coming-soon',
    },
];