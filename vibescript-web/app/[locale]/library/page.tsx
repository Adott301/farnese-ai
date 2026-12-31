'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
    Library, Search, Filter, Radio, FileText,
    Clock, ArrowRight, Trash2, Play, WandSparkles,
    LayoutGrid, List, ChevronDown, Sparkles,
} from 'lucide-react';
import {
    useRecentProjects,
    formatRelativeTime,
    type RecentProject,
    type ProjectType,
} from '@/hooks/useRecentProjects';
import { getProjectScriptPreview } from '@/components/studio/types';

/* ── Type filter options ──────────────────────────────── */
type SortKey   = 'newest' | 'oldest' | 'type';
type FilterKey = 'all' | ProjectType;

const FILTER_OPTIONS: { key: FilterKey; label: string }[] = [
    { key: 'all',   label: 'Tất cả'      },
    { key: 'lyric', label: 'Lyric Script' },
    { key: 'radio', label: 'Radio Script' },
];

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
    { key: 'newest', label: 'Mới nhất'   },
    { key: 'oldest', label: 'Cũ nhất'    },
    { key: 'type',   label: 'Theo loại'  },
];

/* ── Delete from localStorage ─────────────────────────── */
function deleteProject(id: string): void {
    try {
        const raw = localStorage.getItem('vibescript_recent');
        if (!raw) return;
        const projects: RecentProject[] = JSON.parse(raw);
        const updated = projects.filter(p => p.id !== id);
        localStorage.setItem('vibescript_recent', JSON.stringify(updated));
        window.dispatchEvent(new Event('storage'));
    } catch { /* ignore */ }
}

/* ── Script preview (first 120 chars, clean) ─────────── */
function getPreview(content: string): string {
    const resolved = getProjectScriptPreview(content);
    const cleaned = resolved
        .replace(/\[.*?\]/g, '')
        .replace(/HOST:\s*/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    return cleaned.length > 120 ? cleaned.slice(0, 120) + '…' : cleaned;
}

/* ── Grid Card component (Leonardo.ai edge-to-edge style) ── */
function ScriptCard({
    project,
    onDelete,
    locale,
}: {
    project: RecentProject;
    onDelete: (id: string) => void;
    locale: string;
}) {
    const href = project.type === 'studio-timeline'
        ? `/${locale}/studio?projectId=${encodeURIComponent(project.id)}`
        : `/${locale}/generator/radio?tab=${project.type === 'radio' ? 'radio' : 'text'}&projectId=${encodeURIComponent(project.id)}`;

    const [confirmDelete, setConfirmDelete] = useState(false);

    const isRadio = project.type === 'radio' || project.type === 'studio-timeline';

    return (
        <div className="group relative flex flex-col rounded-3xl border border-border/70 bg-card
            overflow-hidden transition-all duration-300 hover:border-primary/50 hover:-translate-y-1
            hover:shadow-xl shadow-sm">

            {/* ── Edge-to-edge Cover Art / Banner (Tràn viền) ── */}
            <div className={`relative h-44 sm:h-48 w-full overflow-hidden select-none ${
                isRadio
                    ? 'bg-gradient-to-br from-purple-950 via-indigo-950 to-zinc-950'
                    : 'bg-gradient-to-br from-pink-950 via-rose-950 to-zinc-950'
            }`}>
                {/* Ambient glow mesh */}
                <div className={`absolute -top-12 -left-12 size-40 rounded-full blur-2xl opacity-40 transition-transform duration-500 group-hover:scale-125 ${
                    isRadio ? 'bg-purple-500' : 'bg-pink-500'
                }`} />
                <div className={`absolute -bottom-10 -right-10 size-36 rounded-full blur-2xl opacity-30 ${
                    isRadio ? 'bg-cyan-500' : 'bg-amber-500'
                }`} />

                {/* Soundwave pattern illustration */}
                <div className="absolute inset-0 flex items-center justify-center gap-1.5 opacity-35 group-hover:opacity-60 transition-opacity">
                    {[35, 65, 45, 80, 50, 95, 70, 40, 85, 60, 90, 45, 75, 55, 35].map((h, i) => (
                        <div
                            key={i}
                            className={`w-1 rounded-full transition-all duration-300 ${
                                isRadio ? 'bg-purple-300' : 'bg-pink-300'
                            }`}
                            style={{ height: `${h}%` }}
                        />
                    ))}
                </div>

                {/* Floating Type Badge (top-left) */}
                <div className="absolute top-3.5 left-3.5 z-10">
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold backdrop-blur-md shadow-xs border ${
                        isRadio
                            ? 'bg-purple-900/60 text-purple-200 border-purple-500/30'
                            : 'bg-pink-900/60 text-pink-200 border-pink-500/30'
                    }`}>
                        {isRadio ? <Radio className="size-3" /> : <FileText className="size-3" />}
                        <span>{project.type === 'studio-timeline' ? 'Studio Timeline' : isRadio ? 'Radio Podcast' : 'Lyric Script'}</span>
                    </span>
                </div>

                {/* Floating Delete button (top-right) */}
                <div className="absolute top-3.5 right-3.5 z-10">
                    {confirmDelete ? (
                        <div className="flex items-center gap-1 bg-black/80 backdrop-blur-md p-1 rounded-xl border border-destructive/40">
                            <button
                                onClick={() => { onDelete(project.id); setConfirmDelete(false); }}
                                className="rounded-lg bg-destructive px-2 py-1 text-[10px] font-bold text-white transition hover:bg-destructive/90"
                            >
                                Xóa
                            </button>
                            <button
                                onClick={() => setConfirmDelete(false)}
                                className="rounded-lg px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/10 transition"
                            >
                                Hủy
                            </button>
                        </div>
                    ) : (
                        <button
                            onClick={() => setConfirmDelete(true)}
                            className="size-8 rounded-full bg-black/50 hover:bg-destructive/80 text-white/80 hover:text-white backdrop-blur-md flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-sm"
                            title="Xóa dự án"
                        >
                            <Trash2 className="size-3.5" />
                        </button>
                    )}
                </div>

                {/* Floating Quick Open Play Button (Center on hover) */}
                <Link
                    href={href}
                    className="absolute inset-0 flex items-center justify-center z-10"
                    aria-label={`Mở ${project.title}`}
                >
                    <div className="size-13 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-2xl opacity-0 group-hover:opacity-100 group-hover:scale-105 scale-75 transition-all duration-200 ring-4 ring-white/20">
                        <Play className="size-5 ml-0.5 fill-current" />
                    </div>
                </Link>
            </div>

            {/* ── Card Body ──────────────────────────────────── */}
            <div className="p-5 flex flex-col gap-2.5 flex-1 bg-card">
                <Link href={href} className="group/title">
                    <h3 className="text-base font-bold text-foreground leading-snug line-clamp-1 group-hover/title:text-primary transition-colors">
                        {project.title}
                    </h3>
                </Link>

                <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                    {getPreview(project.scriptContent)}
                </p>

                {/* Metadata & Actions Footer */}
                <div className="flex items-center justify-between pt-3 mt-auto border-t border-border/60">
                    <span className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                        <Clock className="size-3.5" />
                        {formatRelativeTime(project.timestamp)}
                    </span>

                    <Link
                        href={href}
                        className="flex items-center gap-1.5 rounded-xl bg-secondary hover:bg-primary hover:text-primary-foreground px-3 py-1.5 text-xs font-semibold text-foreground transition-all duration-150 shadow-2xs"
                    >
                        <span>Mở Studio</span>
                        <ArrowRight className="size-3.5" />
                    </Link>
                </div>
            </div>
        </div>
    );
}

/* ── Row component (List view) ────────────────────────── */
function ScriptRow({
    project,
    index,
    onDelete,
    locale,
}: {
    project: RecentProject;
    index: number;
    onDelete: (id: string) => void;
    locale: string;
}) {
    const href = project.type === 'studio-timeline'
        ? `/${locale}/studio?projectId=${encodeURIComponent(project.id)}`
        : `/${locale}/generator/radio?tab=${project.type === 'radio' ? 'radio' : 'text'}&projectId=${encodeURIComponent(project.id)}`;

    const [confirmDelete, setConfirmDelete] = useState(false);

    return (
        <div className="group flex items-center gap-4 px-5 py-3.5 border-b border-border
            last:border-b-0 hover:bg-muted/40 transition-colors">

            {/* Track # */}
            <span className="w-6 shrink-0 font-mono text-[11px] text-muted-foreground/30
                group-hover:hidden text-right">
                {String(index + 1).padStart(2, '0')}
            </span>
            <Play className="size-3.5 text-primary hidden group-hover:block shrink-0" />

            {/* Type icon */}
            <div className={`shrink-0 size-8 rounded-lg flex items-center justify-center ${
                project.type === 'radio'
                    ? 'bg-secondary-container/15 text-secondary-container'
                    : 'bg-primary/12 text-primary'
            }`}>
                {project.type === 'radio'
                    ? <Radio    className="size-3.5" />
                    : <FileText className="size-3.5" />
                }
            </div>

            {/* Title */}
            <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground/80 truncate
                    group-hover:text-foreground transition-colors">
                    {project.title}
                </p>
                <p className="text-xs text-muted-foreground/50 truncate mt-0.5">
                    {getPreview(project.scriptContent).slice(0, 80)}…
                </p>
            </div>

            {/* Type badge */}
            {project.type === 'studio-timeline' ? (
                <span className="hidden sm:inline font-mono text-[10px] text-secondary-container/70">Studio</span>
            ) : project.type === 'radio' ? (
                <span className="hidden sm:inline font-mono text-[10px] text-secondary-container/70">Radio</span>
            ) : (
                <span className="hidden sm:inline font-mono text-[10px] text-primary/70">Lyric</span>
            )}

            {/* Time */}
            <span className="shrink-0 font-mono text-[11px] text-muted-foreground/40 hidden sm:inline">
                {formatRelativeTime(project.timestamp)}
            </span>

            {/* Actions */}
            <div className="flex items-center gap-1 shrink-0">
                {confirmDelete ? (
                    <>
                        <button
                            onClick={() => { onDelete(project.id); setConfirmDelete(false); }}
                            className="rounded-lg bg-destructive/20 px-2 py-1 text-[10px]
                                font-medium text-destructive hover:bg-destructive/30 transition"
                        >
                            Xóa
                        </button>
                        <button
                            onClick={() => setConfirmDelete(false)}
                            className="text-[10px] text-muted-foreground px-1 hover:text-foreground transition"
                        >
                            Hủy
                        </button>
                    </>
                ) : (
                    <button
                        onClick={() => setConfirmDelete(true)}
                        className="opacity-0 group-hover:opacity-100 rounded-lg p-1.5
                            text-muted-foreground/40 hover:text-destructive hover:bg-destructive/10 transition-all"
                        title="Xóa"
                    >
                        <Trash2 className="size-3.5" />
                    </button>
                )}
                <Link
                    href={href}
                    className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px]
                        font-medium text-muted-foreground hover:text-primary hover:bg-primary/10 transition"
                >
                    Mở <ArrowRight className="size-3" />
                </Link>
            </div>
        </div>
    );
}

/* ── Main Library page ────────────────────────────────── */
export default function LibraryPage() {
    const params  = useParams();
    const router  = useRouter();
    const locale  = (params?.locale as string) || 'vi';

    const { projects, deleteProject: handleDeleteProject, isLoading } = useRecentProjects();
    const [query,       setQuery]       = useState('');
    const [filter,      setFilter]      = useState<FilterKey>('all');
    const [sort,        setSort]        = useState<SortKey>('newest');
    const [viewMode,    setViewMode]    = useState<'grid' | 'list'>('grid');
    const [sortOpen,    setSortOpen]    = useState(false);

    /* ── Filtered + sorted list ──────── */
    const displayed = useMemo(() => {
        let list = [...projects];
        if (filter !== 'all')   list = list.filter(p => p.type === filter);
        if (query.trim())       list = list.filter(p =>
            p.title.toLowerCase().includes(query.toLowerCase()) ||
            p.scriptContent.toLowerCase().includes(query.toLowerCase())
        );
        if (sort === 'oldest')  list.reverse();
        if (sort === 'type')    list.sort((a, b) => a.type.localeCompare(b.type));
        return list;
    }, [projects, filter, query, sort]);

    function handleDelete(id: string) {
        handleDeleteProject(id);
    }

    const hasProjects = projects.length > 0;

    return (
        <div className="min-h-full px-4 sm:px-8 py-6 sm:py-10 min-w-0">

            {/* ── Header ──────────────────────────── */}
            <div className="mb-8">
                <div className="flex items-center gap-2 mb-1">
                    <Library className="size-4 text-accent" />
                    <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
                        My Library
                    </p>
                </div>
                <h1 className="text-[clamp(1.5rem,3vw+0.5rem,2.25rem)] font-bold tracking-tight">
                    Scripts của bạn
                </h1>
                <p className="mt-1.5 text-sm text-muted-foreground">
                    {projects.length} script · Lưu trữ trên thiết bị này
                </p>
            </div>

            {hasProjects ? (
                <>
                    {/* ── Toolbar ───────────────────────── */}
                    <div className="flex flex-col sm:flex-row gap-3 mb-6">
                        {/* Search */}
                        <div className="relative flex-1">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground/50" />
                            <input
                                type="text"
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                                placeholder="Tìm kiếm script..."
                                className="w-full rounded-xl border border-border bg-card pl-9 pr-4 py-2.5
                                    text-sm text-foreground placeholder:text-muted-foreground/60
                                    outline-none focus:border-primary/40 focus:ring-1 focus:ring-primary/20 transition"
                            />
                        </div>

                        {/* Filter pills */}
                        <div className="flex items-center gap-1.5">
                            <Filter className="size-4 text-muted-foreground/50 shrink-0" />
                            {FILTER_OPTIONS.map(({ key, label }) => (
                                <button
                                    key={key}
                                    onClick={() => setFilter(key)}
                                    className={`rounded-lg px-3 py-2 text-xs font-medium transition ${
                                        filter === key
                                            ? 'bg-primary/20 text-primary border border-primary/30 font-semibold'
                                            : 'bg-secondary text-muted-foreground hover:bg-muted border border-border'
                                    }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>

                        {/* Sort dropdown */}
                        <div className="relative">
                            <button
                                onClick={() => setSortOpen(o => !o)}
                                className="flex items-center gap-1.5 rounded-xl border border-border bg-card
                                    px-3 py-2.5 text-xs text-muted-foreground hover:text-foreground transition shadow-sm"
                            >
                                <span>{SORT_OPTIONS.find(s => s.key === sort)?.label}</span>
                                <ChevronDown className="size-3.5" />
                            </button>
                            {sortOpen && (
                                <div className="absolute right-0 top-full mt-1 z-10 rounded-xl border border-border
                                    bg-card shadow-xl min-w-[130px] overflow-hidden">
                                    {SORT_OPTIONS.map(({ key, label }) => (
                                        <button
                                            key={key}
                                            onClick={() => { setSort(key); setSortOpen(false); }}
                                            className={`w-full text-left px-4 py-2.5 text-xs transition
                                                hover:bg-muted ${sort === key ? 'text-primary font-semibold' : 'text-muted-foreground'}`}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* View mode toggle */}
                        <div className="flex items-center rounded-xl border border-border bg-card p-1 gap-0.5 shadow-sm">
                            <button
                                onClick={() => setViewMode('list')}
                                className={`rounded-lg p-1.5 transition ${viewMode === 'list' ? 'bg-secondary text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'}`}
                                title="List view"
                            >
                                <List className="size-4" />
                            </button>
                            <button
                                onClick={() => setViewMode('grid')}
                                className={`rounded-lg p-1.5 transition ${viewMode === 'grid' ? 'bg-secondary text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'}`}
                                title="Grid view"
                            >
                                <LayoutGrid className="size-4" />
                            </button>
                        </div>
                    </div>

                    {/* ── Results count ─────────────────── */}
                    {query && (
                        <p className="mb-3 text-xs text-muted-foreground">
                            {displayed.length} kết quả cho &quot;{query}&quot;
                        </p>
                    )}

                    {/* ── Content ───────────────────────── */}
                    {displayed.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-border py-12 text-center bg-card">
                            <Search className="size-7 text-muted-foreground/30 mx-auto mb-3" />
                            <p className="text-sm text-muted-foreground">Không tìm thấy kết quả phù hợp</p>
                        </div>
                    ) : viewMode === 'list' ? (
                        <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-sm">
                            {displayed.map((project, idx) => (
                                <ScriptRow
                                    key={project.id}
                                    project={project}
                                    index={idx}
                                    onDelete={handleDelete}
                                    locale={locale}
                                />
                            ))}
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                            {displayed.map(project => (
                                <ScriptCard
                                    key={project.id}
                                    project={project}
                                    onDelete={handleDelete}
                                    locale={locale}
                                />
                            ))}
                        </div>
                    )}
                </>
            ) : (
                /* ── Full empty state ─────────────────── */
                <div className="flex flex-col items-center justify-center py-24 text-center">
                    <div className="size-16 rounded-2xl bg-primary/10 border border-primary/20
                        flex items-center justify-center mb-5">
                        <WandSparkles className="size-7 text-primary/60" />
                    </div>
                    <h2 className="text-lg font-semibold text-foreground/80 mb-2">
                        Library trống
                    </h2>
                    <p className="text-sm text-muted-foreground/60 max-w-xs mb-6">
                        Các script bạn generate sẽ được lưu tự động tại đây để xem lại bất cứ lúc nào.
                    </p>
                    <div className="flex gap-3">
                        <Link
                            href={`/${locale}/generator/radio`}
                            className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5
                                text-sm font-semibold text-primary-foreground shadow-[0_0_24px_var(--glow)]
                                hover:-translate-y-0.5 hover:shadow-[0_0_36px_var(--glow)] transition-all"
                        >
                            <Radio className="size-4" /> Podcast Studio
                        </Link>
                    </div>
                </div>
            )}
        </div>
    );
}
