import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { Calendar, ChevronLeft, ChevronRight, Copy, Layers, MapPin, Star, X } from 'lucide-react';
import { isPresetFrame, resolvePolaroidWidthPx } from '@/lib/polaroid-frames';

export interface PolaroidPhotoFrame {
  image: string;
  caption?: string;
  note?: string;
  date?: string;
  location?: string;
  camera?: string;
  aspect?: string;
  aspectRatio: number;
  frame: string;
}

export interface PolaroidRecord {
  id: string;
  title: string;
  subtitle?: string;
  date: string;
  image: string;
  aspect?: string;
  aspectRatio: number;
  frame: string;
  location?: string;
  camera?: string;
  status?: 'watching' | 'completed' | 'on-hold' | 'planned';
  rating?: number;
  releaseYear?: number;
  quote?: string;
  tags: string[];
  note: string;
  isCollection: boolean;
  photos: PolaroidPhotoFrame[];
}

interface Props {
  items: PolaroidRecord[];
  defaultTags?: readonly string[];
}

const STATUS_LABELS: Record<string, { text: string; tone: string }> = {
  completed: { text: 'Completed', tone: 'tag-seal--pine' },
  watching: { text: 'Watching', tone: 'tag-seal--plum' },
  planned: { text: 'Planned', tone: 'tag-seal--ochre' },
  'on-hold': { text: 'On Hold', tone: 'tag-seal--slate' },
};

/** Seeded mulberry32 PRNG keyed by visit seed + card id for organic messy tabletop layouts */
function hashSeed(id: string, salt: number): () => number {
  let h = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface ScatterPose {
  rotate: number;
  offsetX: number;
  offsetY: number;
  sizeScale: number;
  orderJitter: number;
  zJitter: number;
}

function computeScatterPose(id: string, seed: number): ScatterPose {
  const rand = hashSeed(id, seed);
  // Avoid near-zero tilts so cards feel genuinely tossed onto the desk
  const rawAngle = rand() * 15 - 7.5;
  const rotate = Number(
    (Math.abs(rawAngle) < 1.4 ? (rawAngle >= 0 ? 1.8 : -1.8) : rawAngle).toFixed(2),
  );
  return {
    rotate,
    offsetX: Math.round(rand() * 20 - 10),
    offsetY: Math.round(rand() * 26 - 10),
    sizeScale: Number((0.86 + rand() * 0.28).toFixed(3)),
    orderJitter: rand() * 2.5 - 1.25,
    zJitter: Math.round(rand() * 4 - 2),
  };
}

function getFramePresentation(frame: string): { className: string; style?: CSSProperties } {
  if (isPresetFrame(frame)) {
    return { className: `polaroid-frame--${frame}` };
  }
  if (frame && (frame.includes('gradient') || frame.startsWith('#') || frame.startsWith('rgb') || frame.startsWith('oklch') || frame.startsWith('hsl'))) {
    return {
      className: 'polaroid-frame--classic',
      style: { '--pf-bg': frame } as CSSProperties,
    };
  }
  return { className: 'polaroid-frame--classic' };
}

function formatMonthStamp(dateStr: string): string {
  return dateStr.slice(0, 7).replace('-', '.');
}

function renderInlineNote(text: string): ReactNode {
  const tokenRegex = /\[([^\]]+)\]\((https?:\/\/[^)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`/g;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    if (match[1] && match[2]) {
      parts.push(
        <a
          key={key++}
          href={match[2]}
          target="_blank"
          rel="noreferrer"
          className="text-[var(--accent-pine)] underline decoration-[color-mix(in_oklch,var(--accent-pine)_48%,transparent)] underline-offset-[3px] hover:decoration-[var(--accent-pine)]"
        >
          {match[1]}
        </a>,
      );
    } else if (match[3]) {
      parts.push(
        <strong key={key++} className="font-bold text-[var(--ink-primary)]">
          {match[3]}
        </strong>,
      );
    } else if (match[4]) {
      parts.push(
        <code
          key={key++}
          className="rounded-[2px] border border-[var(--rule-subtle)] bg-[var(--bg-inset)] px-1 py-0.5 font-mono-code text-[0.84em]"
        >
          {match[4]}
        </code>,
      );
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function RatingDots({ rating, size = 10 }: { rating: number; size?: number }) {
  return (
    <span
      className="inline-flex items-center gap-0.5 text-[var(--accent-ochre)]"
      aria-label={`Rating ${rating} out of 5`}
    >
      {[1, 2, 3, 4, 5].map((n) => {
        const filled = rating >= n;
        const half = !filled && rating >= n - 0.5;
        return (
          <Star
            key={n}
            size={size}
            strokeWidth={1.6}
            fill={filled ? 'currentColor' : half ? 'color-mix(in oklch, currentColor 45%, transparent)' : 'none'}
          />
        );
      })}
    </span>
  );
}

export default function PolaroidGallery({
  items,
  defaultTags = ['Photography', 'Anime', 'Collection', 'Travel', 'Life'],
}: Props) {
  const shouldReduceMotion = useReducedMotion();
  const [viewMode, setViewMode] = useState<'scatter' | 'timeline'>('scatter');
  const [activeTag, setActiveTag] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState<number>(0);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  // Seed = 0 during SSR for hydration safety, then randomized freshly on every page visit!
  const [scatterSeed, setScatterSeed] = useState<number>(0);

  const rerollScatter = useCallback(() => {
    try {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      setScatterSeed(buf[0] || ((Date.now() & 0xffffffff) >>> 0));
    } catch {
      setScatterSeed(((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0) || 1);
    }
  }, []);

  useEffect(() => {
    rerollScatter();
  }, [rerollScatter]);

  // Combine default tags first, then any custom user tags found in items (case-insensitive dedup)
  const tagOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const dt of defaultTags) {
      seen.set(dt.toLowerCase(), dt);
    }
    for (const item of items) {
      for (const raw of item.tags) {
        const clean = raw.trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (!seen.has(key)) seen.set(key, clean);
      }
    }
    const list = Array.from(seen.values());
    return list.map((tag) => {
      const count = items.filter((item) =>
        item.tags.some((t) => t.toLowerCase() === tag.toLowerCase()),
      ).length;
      return { tag, count };
    });
  }, [items, defaultTags]);

  // Honor ?tag=... query parameter on mount
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const qTag = params.get('tag');
      if (qTag) {
        const match = tagOptions.find((t) => t.tag.toLowerCase() === qTag.toLowerCase());
        if (match) setActiveTag(match.tag);
      }
    } catch {}
  }, [tagOptions]);

  const handleSelectTag = useCallback((tag: string) => {
    setActiveTag(tag);
    setSelectedId(null);
    setSelectedPhotoIdx(0);
    try {
      const url = new URL(window.location.href);
      if (tag === 'all') {
        url.searchParams.delete('tag');
      } else {
        url.searchParams.set('tag', tag);
      }
      window.history.replaceState({}, '', url.toString());
    } catch {}
  }, []);

  // Strictly chronological base list (used in Timeline & lightbox item stepping)
  const chronologicalItems = useMemo(() => {
    const list =
      activeTag === 'all'
        ? items
        : items.filter((item) =>
            item.tags.some((t) => t.toLowerCase() === activeTag.toLowerCase()),
          );
    return [...list].sort((a, b) => b.date.localeCompare(a.date));
  }, [items, activeTag]);

  // Per-card scatter poses for the current visit seed
  const scatterPoses = useMemo(() => {
    const map = new Map<string, ScatterPose>();
    for (const item of chronologicalItems) {
      map.set(item.id, computeScatterPose(item.id, scatterSeed));
    }
    return map;
  }, [chronologicalItems, scatterSeed]);

  // Scatter list: broadly chronological flow with organic local swaps (not strictly sorted)
  const scatterItems = useMemo(() => {
    return chronologicalItems
      .map((item, idx) => ({
        item,
        score: idx + (scatterPoses.get(item.id)?.orderJitter ?? 0),
        baseRank: idx,
      }))
      .sort((a, b) => a.score - b.score);
  }, [chronologicalItems, scatterPoses]);

  const groupedByYear = useMemo(() => {
    const groups = new Map<string, PolaroidRecord[]>();
    for (const item of chronologicalItems) {
      const year = item.date.slice(0, 4);
      const bucket = groups.get(year) ?? [];
      bucket.push(item);
      groups.set(year, bucket);
    }
    return Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [chronologicalItems]);

  const openItem = useCallback((id: string) => {
    setSelectedId(id);
    setSelectedPhotoIdx(0);
  }, []);

  const selectedIndex = useMemo(
    () => (selectedId ? chronologicalItems.findIndex((i) => i.id === selectedId) : -1),
    [chronologicalItems, selectedId],
  );
  const selectedItem = selectedIndex >= 0 ? chronologicalItems[selectedIndex] : null;
  const activePhotos = selectedItem?.photos ?? [];
  const activePhoto =
    activePhotos[Math.min(selectedPhotoIdx, Math.max(0, activePhotos.length - 1))] ?? null;

  const stepGalleryItem = useCallback(
    (delta: number) => {
      if (selectedIndex < 0 || chronologicalItems.length === 0) return;
      const next = (selectedIndex + delta + chronologicalItems.length) % chronologicalItems.length;
      setSelectedId(chronologicalItems[next].id);
      setSelectedPhotoIdx(0);
    },
    [selectedIndex, chronologicalItems],
  );

  const stepCollectionPhoto = useCallback(
    (delta: number) => {
      if (!selectedItem || selectedItem.photos.length <= 1) {
        stepGalleryItem(delta);
        return;
      }
      setSelectedPhotoIdx(
        (prev) => (prev + delta + selectedItem.photos.length) % selectedItem.photos.length,
      );
    },
    [selectedItem, stepGalleryItem],
  );

  useEffect(() => {
    if (!selectedItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedId(null);
      if (e.key === 'ArrowRight') stepCollectionPhoto(1);
      if (e.key === 'ArrowLeft') stepCollectionPhoto(-1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedItem, stepCollectionPhoto]);

  const layoutTransition = shouldReduceMotion
    ? { duration: 0.01 }
    : { duration: 0.42, ease: [0.22, 1, 0.36, 1] as const };

  const renderPolaroidCard = (
    item: PolaroidRecord,
    scatterRank?: number,
    totalScatter?: number,
  ) => {
    const pose = scatterPoses.get(item.id) ?? computeScatterPose(item.id, 0);
    const isHovered = hoveredId === item.id;
    const isScatter = viewMode === 'scatter';

    const targetRotate = shouldReduceMotion || !isScatter
      ? 0
      : isHovered
        ? Number((pose.rotate * 0.14).toFixed(2))
        : pose.rotate;
    const targetX = shouldReduceMotion || !isScatter ? 0 : pose.offsetX;
    const targetY = shouldReduceMotion
      ? 0
      : isScatter
        ? isHovered
          ? pose.offsetY - 9
          : pose.offsetY
        : isHovered
          ? -5
          : 0;
    const targetScale = !shouldReduceMotion && isHovered ? 1.028 : 1;

    // Broadly newer prints layer slightly above older prints, with slight natural tucking
    const baseZ =
      isScatter && typeof scatterRank === 'number' && typeof totalScatter === 'number'
        ? Math.max(2, totalScatter - scatterRank + pose.zJitter + 4)
        : 2;

    const statusInfo = item.status ? STATUS_LABELS[item.status] : null;
    const coverFrame = getFramePresentation(item.frame);
    const baseWidth = resolvePolaroidWidthPx(item.aspect, item.aspectRatio);
    const cardWidth = Math.round(baseWidth * pose.sizeScale);

    // Backing sheets for tightly stacked Collection cards (up to 2 real underlying photos peeking out)
    const stackPreviews = item.isCollection ? item.photos.slice(1, 3) : [];

    return (
      <motion.article
        key={item.id}
        layout
        initial={false}
        animate={{
          rotate: targetRotate,
          x: targetX,
          y: targetY,
          scale: targetScale,
        }}
        transition={layoutTransition}
        onMouseEnter={() => setHoveredId(item.id)}
        onMouseLeave={() => setHoveredId((prev) => (prev === item.id ? null : prev))}
        style={{
          zIndex: isHovered ? 50 : baseZ,
          width: isScatter ? `${cardWidth}px` : undefined,
          maxWidth: '100%',
        }}
        className={`group relative flex-none ${
          isScatter ? '-mx-2 -my-1.5 sm:-mx-2.5 sm:-my-2' : 'w-full'
        }`}
      >
        {/* High-overlap backing Polaroids for Collection stacks */}
        {stackPreviews.map((subPhoto, sIdx) => {
          const subFrame = getFramePresentation(subPhoto.frame);
          const dir = sIdx === 0 ? -1 : 1;
          const restRot = sIdx === 0 ? -5.8 : 5.2;
          const hoverRot = sIdx === 0 ? -9.5 : 8.8;
          const restTx = dir * (sIdx === 0 ? 5 : 6);
          const hoverTx = dir * (sIdx === 0 ? 10 : 11);
          const restTy = sIdx === 0 ? 4 : 5;
          const hoverTy = sIdx === 0 ? 2 : 5;
          return (
            <div
              key={`${item.id}-stack-${sIdx}`}
              aria-hidden="true"
              className={`polaroid-sheet polaroid-stack-under ${subFrame.className} p-2 pb-3`}
              style={{
                ...subFrame.style,
                zIndex: sIdx === 0 ? 1 : 0,
                transform: shouldReduceMotion
                  ? `translate(${restTx}px, ${restTy}px)`
                  : isHovered
                    ? `translate(${hoverTx}px, ${hoverTy}px) rotate(${hoverRot}deg)`
                    : `translate(${restTx}px, ${restTy}px) rotate(${restRot}deg)`,
              }}
            >
              <div className="polaroid-window">
                <img
                  src={subPhoto.image}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  style={{ aspectRatio: String(item.aspectRatio) }}
                  className="block w-full object-cover opacity-90"
                />
              </div>
            </div>
          );
        })}

        {/* Primary front Polaroid print */}
        <div
          className={`polaroid-sheet relative z-10 flex flex-col p-2 pb-3 ${coverFrame.className} ${
            isHovered ? 'is-lifted' : ''
          }`}
          style={coverFrame.style}
        >
          <button
            type="button"
            onClick={() => openItem(item.id)}
            className="block w-full cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-4"
          >
            <div className="polaroid-window">
              <img
                src={item.image}
                alt={item.title}
                loading="lazy"
                decoding="async"
                style={{ aspectRatio: String(item.aspectRatio) }}
                className="block w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
              />
              {item.isCollection && (
                <span
                  className="tag-pill absolute left-1.5 top-1.5 z-10 !px-1.5 !py-0.5 !text-[0.62rem] shadow-xs"
                  style={{
                    backgroundColor: 'color-mix(in oklch, var(--bg-elevated) 90%, transparent)',
                    backdropFilter: 'blur(4px)',
                  }}
                >
                  <Copy size={10} strokeWidth={1.9} />
                  <span className="tabular-nums">{item.photos.length}</span>
                </span>
              )}
              {statusInfo && (
                <span
                  className={`tag-seal ${statusInfo.tone} absolute right-1.5 top-1.5 z-10 !px-1.5 !py-0.5 !text-[0.6rem] shadow-xs`}
                  style={{
                    backgroundColor: 'color-mix(in oklch, var(--bg-elevated) 92%, transparent)',
                  }}
                >
                  {statusInfo.text}
                </span>
              )}
            </div>

            <div className="mt-2 px-0.5">
              <div className="flex items-baseline justify-between gap-1.5">
                <h3
                  className="line-clamp-1 font-serif-editorial text-[0.78rem] font-bold leading-snug"
                  style={{ color: 'var(--pf-ink)' }}
                >
                  {item.title}
                </h3>
                <span
                  className="shrink-0 font-mono-code text-[0.58rem] tabular-nums"
                  style={{ color: 'var(--pf-muted)' }}
                >
                  {formatMonthStamp(item.date)}
                </span>
              </div>

              <div
                className="mt-0.5 flex items-center justify-between gap-1.5 text-[0.63rem]"
                style={{ color: 'var(--pf-muted)' }}
              >
                {item.location ? (
                  <span className="inline-flex items-center gap-0.5 truncate">
                    <MapPin size={9} strokeWidth={1.6} className="shrink-0" />
                    <span className="truncate">{item.location}</span>
                  </span>
                ) : (
                  <span className="truncate">{item.subtitle || item.releaseYear || ''}</span>
                )}

                {typeof item.rating === 'number' && <RatingDots rating={item.rating} size={9} />}
              </div>
            </div>
          </button>
        </div>
      </motion.article>
    );
  };

  const lightboxFrame = activePhoto ? getFramePresentation(activePhoto.frame) : getFramePresentation('classic');

  return (
    <div>
      {/* Controls Bar: Unified Tag Filter + Scatter/Timeline Toggle */}
      <div className="mb-6 flex flex-col gap-3.5 py-1 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter gallery by tag">
          <button
            type="button"
            aria-pressed={activeTag === 'all'}
            onClick={() => handleSelectTag('all')}
            className="tag-pill cursor-pointer"
          >
            All ({items.length})
          </button>
          {tagOptions.map(({ tag, count }) => (
            <button
              key={tag}
              type="button"
              aria-pressed={activeTag.toLowerCase() === tag.toLowerCase()}
              onClick={() => handleSelectTag(tag)}
              className="tag-pill cursor-pointer"
            >
              {tag}
              {count > 0 && <span className="opacity-65 tabular-nums">({count})</span>}
            </button>
          ))}
        </div>

        {/* View Mode Switcher: Scatter (re-click to reshuffle) <-> Timeline */}
        <div
          role="group"
          aria-label="Layout mode"
          className="inline-flex shrink-0 self-start rounded-[6px] border border-[var(--rule-subtle)] bg-[var(--bg-inset)] p-0.5 text-xs"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'scatter'}
            onClick={() => {
              if (viewMode === 'scatter') {
                rerollScatter();
              } else {
                setViewMode('scatter');
              }
            }}
            title="Scatter pile (click again to reshuffle)"
            className={`pressable relative inline-flex cursor-pointer items-center gap-1.5 rounded-[5px] px-2.5 py-1 transition-colors ${
              viewMode === 'scatter'
                ? 'font-bold text-[var(--ink-primary)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]'
            }`}
          >
            {viewMode === 'scatter' && (
              <motion.span
                layoutId="polaroid-mode-pill-unified"
                transition={layoutTransition}
                className="absolute inset-0 rounded-[5px] bg-[var(--bg-card)] shadow-xs"
              />
            )}
            <Layers size={13} strokeWidth={1.6} className="relative z-10" />
            <span className="relative z-10">Scatter</span>
          </button>

          <button
            type="button"
            aria-pressed={viewMode === 'timeline'}
            onClick={() => setViewMode('timeline')}
            className={`pressable relative inline-flex cursor-pointer items-center gap-1.5 rounded-[5px] px-2.5 py-1 transition-colors ${
              viewMode === 'timeline'
                ? 'font-bold text-[var(--ink-primary)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]'
            }`}
          >
            {viewMode === 'timeline' && (
              <motion.span
                layoutId="polaroid-mode-pill-unified"
                transition={layoutTransition}
                className="absolute inset-0 rounded-[5px] bg-[var(--bg-card)] shadow-xs"
              />
            )}
            <Calendar size={13} strokeWidth={1.6} className="relative z-10" />
            <span className="relative z-10">Timeline</span>
          </button>
        </div>
      </div>

      {/* Empty State */}
      {chronologicalItems.length === 0 ? (
        <div className="rounded-[8px] border border-[var(--rule-subtle)] bg-[var(--bg-card)] px-6 py-12 text-center">
          {items.length === 0 ? (
            <p className="text-sm text-[var(--ink-secondary)]">
              No gallery entries yet.
            </p>
          ) : (
            <>
              <p className="text-sm text-[var(--ink-secondary)]">
                No items tagged <strong className="text-[var(--ink-primary)]">{activeTag}</strong> yet.
              </p>
              <button
                type="button"
                onClick={() => handleSelectTag('all')}
                className="tag-pill mt-4 cursor-pointer"
              >
                Show all items
              </button>
            </>
          )}
        </div>
      ) : (
        /* Tabletop Canvas */
        <LayoutGroup id="polaroid-group-unified">
          {viewMode === 'scatter' ? (
            <div
              data-gallery-scatter=""
              className="flex flex-wrap items-start justify-center px-2 py-6 sm:px-3 sm:py-8"
            >
              {scatterItems.map(({ item, baseRank }) =>
                renderPolaroidCard(item, baseRank, scatterItems.length),
              )}
            </div>
          ) : (
            <div className="space-y-10 pt-2">
              {groupedByYear.map(([year, yearItems]) => (
                <section key={year} aria-label={`${year} entries`}>
                  <div className="mb-5 flex items-baseline gap-4">
                    <h2 className="font-serif-editorial text-xl font-bold text-[var(--ink-primary)] tabular-nums">
                      {year}
                    </h2>
                    <div className="h-px flex-1 bg-[var(--rule-subtle)]" />
                    <span className="font-mono-code text-xs text-[var(--ink-muted)] tabular-nums">
                      {yearItems.length} {yearItems.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 items-start gap-5 sm:grid-cols-3 md:grid-cols-4">
                    {yearItems.map((item) => renderPolaroidCard(item))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </LayoutGroup>
      )}

      {/* Archival Detail & Collection Lightbox */}
      <AnimatePresence>
        {selectedItem && activePhoto && (
          <motion.div
            key="lightbox-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setSelectedId(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[oklch(0.12_0.008_68_/_0.74)] p-4 backdrop-blur-xs sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label={selectedItem.title}
          >
            <motion.div
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="relative grid max-h-[90dvh] w-full max-w-4xl grid-cols-1 overflow-y-auto rounded-[8px] border border-[var(--rule-strong)] bg-[var(--bg-paper)] shadow-2xl md:grid-cols-[1.2fr_1fr]"
            >
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Close detail"
                className="pressable absolute right-3 top-3 z-20 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[6px] border border-[var(--rule-subtle)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              >
                <X size={16} strokeWidth={1.6} />
              </button>

              {/* Left Plate (+ Collection Frame Switcher & Mini-Polaroid Filmstrip) */}
              <div className="flex flex-col items-center justify-center gap-4 bg-[var(--bg-inset)] p-5 sm:p-7">
                <div className="relative flex w-full max-w-md items-center justify-center">
                  {selectedItem.isCollection && activePhotos.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => stepCollectionPhoto(-1)}
                        aria-label="Previous photo in collection"
                        className="pressable absolute -left-2 z-20 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[var(--rule-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm sm:-left-3"
                      >
                        <ChevronLeft size={16} strokeWidth={1.8} />
                      </button>
                      <button
                        type="button"
                        onClick={() => stepCollectionPhoto(1)}
                        aria-label="Next photo in collection"
                        className="pressable absolute -right-2 z-20 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[var(--rule-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm sm:-right-3"
                      >
                        <ChevronRight size={16} strokeWidth={1.8} />
                      </button>
                    </>
                  )}

                  <div
                    className={`polaroid-sheet w-full p-3 pb-6 ${lightboxFrame.className}`}
                    style={lightboxFrame.style}
                  >
                    <div className="polaroid-window">
                      <img
                        key={activePhoto.image + selectedPhotoIdx}
                        src={activePhoto.image}
                        alt={activePhoto.caption || selectedItem.title}
                        className="block max-h-[54dvh] w-full object-contain"
                      />
                    </div>
                    <div className="mt-3 flex items-baseline justify-between gap-2 px-1">
                      <span
                        className="font-serif-editorial text-sm font-bold"
                        style={{ color: 'var(--pf-ink)' }}
                      >
                        {activePhoto.caption || selectedItem.title}
                      </span>
                      <span
                        className="shrink-0 font-mono-code text-[0.7rem] tabular-nums"
                        style={{ color: 'var(--pf-muted)' }}
                      >
                        {activePhoto.date || selectedItem.date}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Collection Filmstrip Thumbnails */}
                {selectedItem.isCollection && activePhotos.length > 1 && (
                  <div
                    className="flex flex-wrap items-center justify-center gap-2.5"
                    role="tablist"
                    aria-label="Photos in collection"
                  >
                    {activePhotos.map((photo, idx) => {
                      const isCurrent = idx === selectedPhotoIdx;
                      const thumbFrame = getFramePresentation(photo.frame);
                      return (
                        <button
                          key={`${selectedItem.id}-thumb-${idx}`}
                          type="button"
                          role="tab"
                          aria-selected={isCurrent}
                          aria-label={photo.caption || `Photo ${idx + 1}`}
                          onClick={() => setSelectedPhotoIdx(idx)}
                          className={`polaroid-sheet pressable cursor-pointer p-1 pb-2 transition-all ${thumbFrame.className} ${
                            isCurrent
                              ? 'ring-2 ring-[var(--ink-primary)] ring-offset-2 ring-offset-[var(--bg-inset)]'
                              : 'opacity-72 hover:opacity-100'
                          }`}
                          style={thumbFrame.style}
                        >
                          <img
                            src={photo.image}
                            alt=""
                            className="block h-11 w-14 rounded-[1px] object-cover"
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right Archival Note */}
              <div className="flex flex-col justify-between p-6 sm:p-7">
                <div>
                  <div className="flex flex-wrap items-center gap-2 pr-8">
                    {selectedItem.isCollection && (
                      <span className="tag-pill tabular-nums">
                        <Copy size={11} strokeWidth={1.8} />
                        <span>
                          Collection · {selectedPhotoIdx + 1} / {activePhotos.length}
                        </span>
                      </span>
                    )}
                    {selectedItem.status && STATUS_LABELS[selectedItem.status] && (
                      <span className={`tag-seal ${STATUS_LABELS[selectedItem.status].tone}`}>
                        {STATUS_LABELS[selectedItem.status].text}
                      </span>
                    )}
                    <span className="font-mono-code text-xs text-[var(--ink-muted)] tabular-nums">
                      {activePhoto.date || selectedItem.date}
                    </span>
                  </div>

                  <h3 className="mt-3 font-serif-editorial text-2xl font-bold text-[var(--ink-primary)]">
                    {selectedItem.title}
                  </h3>

                  {selectedItem.isCollection &&
                    activePhoto.caption &&
                    activePhoto.caption !== selectedItem.title && (
                      <p className="mt-1 font-serif-editorial text-sm font-semibold text-[var(--ink-secondary)]">
                        {activePhoto.caption}
                      </p>
                    )}

                  {selectedItem.subtitle && (
                    <p className="mt-1 text-sm text-[var(--ink-muted)]">
                      {selectedItem.subtitle}
                      {selectedItem.releaseYear ? ` · ${selectedItem.releaseYear}` : ''}
                    </p>
                  )}

                  {(activePhoto.location || selectedItem.location) && (
                    <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-[var(--ink-secondary)]">
                      <MapPin size={14} strokeWidth={1.5} />
                      <span>{activePhoto.location || selectedItem.location}</span>
                    </p>
                  )}

                  {typeof selectedItem.rating === 'number' && (
                    <div className="mt-3 flex items-center gap-2 text-xs text-[var(--ink-muted)]">
                      <RatingDots rating={selectedItem.rating} />
                      <span className="font-mono-code tabular-nums">
                        {selectedItem.rating.toFixed(1)} / 5.0
                      </span>
                    </div>
                  )}

                  {selectedItem.quote && (
                    <blockquote className="mt-5 border-y border-[var(--rule-subtle)] bg-[color-mix(in_oklch,var(--bg-inset)_70%,transparent)] px-4 py-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
                      “{selectedItem.quote}”
                    </blockquote>
                  )}

                  {(activePhoto.note || selectedItem.note).trim() && (
                    <p className="mt-5 whitespace-pre-line font-serif-editorial text-[0.94rem] leading-[1.82] text-[var(--ink-primary)]">
                      {renderInlineNote((activePhoto.note || selectedItem.note).trim())}
                    </p>
                  )}

                  {(activePhoto.camera || selectedItem.camera) && (
                    <p className="mt-5 border-t border-[var(--rule-subtle)] pt-3 font-mono-code text-[0.72rem] text-[var(--ink-muted)]">
                      EXIF · {activePhoto.camera || selectedItem.camera}
                    </p>
                  )}

                  {selectedItem.tags.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {selectedItem.tags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => handleSelectTag(tag)}
                          className="tag-pill cursor-pointer"
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Prev / Next Gallery Entry Navigation */}
                <div className="mt-8 flex items-center justify-between border-t border-[var(--rule-subtle)] pt-4 text-xs text-[var(--ink-secondary)]">
                  <button
                    type="button"
                    onClick={() => stepGalleryItem(-1)}
                    className="pressable inline-flex cursor-pointer items-center gap-1 hover:text-[var(--ink-primary)]"
                  >
                    <ChevronLeft size={14} strokeWidth={1.6} />
                    Previous
                  </button>
                  <span className="font-mono-code text-[0.7rem] text-[var(--ink-muted)] tabular-nums">
                    {selectedIndex + 1} / {chronologicalItems.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => stepGalleryItem(1)}
                    className="pressable inline-flex cursor-pointer items-center gap-1 hover:text-[var(--ink-primary)]"
                  >
                    Next
                    <ChevronRight size={14} strokeWidth={1.6} />
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
