import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { getCollection, z } from 'astro:content';
import { resolveAspectRatio, type PolaroidAspectPreset } from '@/lib/polaroid-frames';

const CONTENT_ROOT = path.resolve(process.cwd(), 'src/content');

// Eagerly resolve all content media assets as Vite static URLs (`?url`) so images
// are always emitted into `dist/_astro/` even if another Markdown file also imports
// the same image through Astro's `<Image>` optimizer.
const mediaModules = import.meta.glob<string>(
  '/src/content/**/*.{jpg,jpeg,png,webp,avif,gif,svg,JPG,JPEG,PNG,WEBP,AVIF,GIF}',
  { eager: true, query: '?url', import: 'default' },
);

function lookupMediaModule(key: string): string | null {
  const val = mediaModules[key];
  return typeof val === 'string' ? val : null;
}

function getSiblingAssetDirPrefix(fromFilePath?: string): string | null {
  if (!fromFilePath) return null;
  const normalizedFile = fromFilePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const entryDir = path.posix.dirname(normalizedFile);
  const ext = path.posix.extname(normalizedFile);
  const stem = path.posix.basename(normalizedFile, ext);
  if (!stem) return null;
  const folder = stem.toLowerCase() === 'index' ? entryDir : path.posix.join(entryDir, stem);
  return `/${path.posix.normalize(folder)}/`;
}

function listAssetsInFolder(folderPrefix: string | null): Array<{ filename: string; src: string }> {
  if (!folderPrefix) return [];
  const results: Array<{ filename: string; src: string }> = [];
  for (const key of Object.keys(mediaModules).sort((a, b) => a.localeCompare(b))) {
    if (!key.startsWith(folderPrefix)) continue;
    const src = lookupMediaModule(key);
    if (!src) continue;
    const rel = key.slice(folderPrefix.length);
    const filename = path.posix.basename(rel, path.posix.extname(rel));
    results.push({ filename, src });
  }
  return results;
}

export function resolveContentAsset(
  relativePath?: string,
  fromFilePath?: string,
): string | null {
  if (!relativePath) return null;
  const cleaned = relativePath.trim();
  if (!cleaned) return null;
  if (/^https?:\/\//.test(cleaned) || cleaned.startsWith('/')) {
    return cleaned;
  }

  const stripped = cleaned.replace(/^\.?\//, '');
  const candidates: string[] = [];
  if (fromFilePath) {
    const normalizedFile = fromFilePath.replace(/\\/g, '/').replace(/^\/+/, '');
    const entryDir = path.posix.dirname(normalizedFile);
    const ext = path.posix.extname(normalizedFile);
    const stem = path.posix.basename(normalizedFile, ext);

    // 1. Sibling asset folder matching the Markdown filename:
    //    e.g., `kyoto-2026.md` -> `./kyoto-2026/<image>`
    if (stem && stem.toLowerCase() !== 'index' && !stripped.startsWith('../')) {
      const siblingResolved = path.posix.normalize(path.posix.join(entryDir, stem, stripped));
      candidates.push(siblingResolved.startsWith('/') ? siblingResolved : `/${siblingResolved}`);
    }

    // 2. Direct path relative to the Markdown file itself:
    //    e.g., `kyoto-2026/photo.jpg`, `./photo.jpg` (next to index.md), or `../assets/photo.jpg`
    const relResolved = path.posix.normalize(path.posix.join(entryDir, cleaned));
    candidates.push(relResolved.startsWith('/') ? relResolved : `/${relResolved}`);

    // 3. Fallback relative to `src/content/gallery/`
    if (normalizedFile.startsWith('src/content/gallery/')) {
      candidates.push(`/src/content/gallery/${stripped}`);
    }
  }
  // 4. Fallback relative to `src/content/`
  candidates.push(`/src/content/${stripped}`);

  for (const key of candidates) {
    const found = lookupMediaModule(key);
    if (found) return found;
  }
  return null;
}

const LogoEntrySchema = z.object({
  src: z.string(),
  alt: z.string(),
});

const ProfileSchema = z.object({
  site: z.object({
    brand: z.string(),
    subtitle: z.string(),
    description: z.string(),
    githubUsername: z.string().default('ReyChiaro'),
    copyrightStartYear: z.number().default(2025),
  }),
  person: z.object({
    name: z.string(),
    role: z.string(),
    location: z.string().optional(),
    avatar: z.string().optional(),
    bio: z.array(z.string()),
    interests: z.array(z.string()).default([]),
    links: z.array(
      z.object({
        label: z.string(),
        url: z.string(),
        icon: z.string(),
        handle: z.string().optional(),
      }),
    ),
  }),
  news: z
    .array(
      z.object({
        date: z.string(),
        badge: z.string().optional(),
        tone: z.enum(['pine', 'plum', 'ochre', 'slate', 'seal']).default('ochre'),
        text: z.string(),
        links: z
          .array(
            z.object({
              label: z.string(),
              url: z.string(),
            }),
          )
          .default([]),
        draft: z.boolean().optional(),
        hidden: z.boolean().optional(),
      }),
    )
    .default([]),
  education: z.array(
    z.object({
      period: z.string(),
      institution: z.string(),
      url: z.string().optional(),
      location: z.string().optional(),
      degree: z.string(),
      logos: z.array(LogoEntrySchema).default([]),
      highlights: z.array(z.string()).default([]),
    }),
  ),
  internships: z
    .array(
      z.object({
        organization: z.string(),
        subOrganization: z.string().optional(),
        role: z.string(),
        period: z.string(),
        location: z.string().optional(),
        url: z.string().optional(),
        logos: z.array(LogoEntrySchema).default([]),
        summary: z.string(),
        projects: z
          .array(
            z.object({
              name: z.string(),
              url: z.string().optional(),
              private: z.boolean().default(false),
              description: z.string(),
            }),
          )
          .default([]),
        highlights: z.array(z.string()).default([]),
        tags: z.array(z.string()).default([]),
      }),
    )
    .default([]),
});

export type SiteProfile = z.infer<typeof ProfileSchema>;
export type ResolvedProfile = Omit<SiteProfile, 'education' | 'internships'> & {
  resolvedAvatar: string | null;
  education: Array<
    SiteProfile['education'][number] & {
      resolvedLogos: Array<{ src: string; alt: string }>;
    }
  >;
  internships: Array<
    SiteProfile['internships'][number] & {
      resolvedLogos: Array<{ src: string; alt: string }>;
    }
  >;
};
export interface ResolvedGalleryPhoto {
  image: string;
  caption?: string;
  note?: string;
  date?: string;
  location?: string;
  camera?: string;
  aspect?: PolaroidAspectPreset;
  aspectRatio: number;
  frame: string;
}

export interface GalleryItem {
  id: string;
  type?: 'single' | 'collection';
  title: string;
  subtitle?: string;
  date: string;
  location?: string;
  aspect?: PolaroidAspectPreset;
  aspectRatio: number;
  frame: string;
  camera?: string;
  status?: 'watching' | 'completed' | 'on-hold' | 'planned';
  rating?: number;
  releaseYear?: number;
  quote?: string;
  tags: string[];
  note: string;
  resolvedImage: string;
  isCollection: boolean;
  resolvedPhotos: ResolvedGalleryPhoto[];
}

export interface PublicationItem {
  id: string;
  title: string;
  authors: string[];
  highlightAuthor?: string;
  venue: string;
  year: number;
  order?: number;
  badgeTone?: 'pine' | 'plum' | 'ochre' | 'slate' | 'seal';
  summary: string;
  links: Record<string, string>;
  comingSoon: string[];
  bibtex?: string;
}

export interface ProjectItem {
  id: string;
  name: string;
  period: string;
  order?: number;
  summary: string;
  tags: string[];
  url?: string;
}

export interface HeatmapDay {
  date: string;
  codeCount: number;
  codeLevel: number;
  blogCount: number;
  blogLevel: number;
  kind: 'none' | 'code' | 'blog' | 'both';
  posts: Array<{ title: string; url: string; type: 'blog' }>;
}

export interface HeatmapData {
  generatedAt: string;
  githubUsername: string;
  codeSource: 'github-live' | 'github-cached' | 'illustrative';
  rangeStart: string;
  rangeEnd: string;
  stats: {
    totalCodeCommits: number;
    totalWritingUpdates: number;
    bothDays: number;
    activeDays: number;
  };
  days: HeatmapDay[];
}

function readYamlFile(relPath: string): unknown {
  const full = path.join(CONTENT_ROOT, relPath);
  const raw = fs.readFileSync(full, 'utf8');
  return yaml.load(raw);
}

export function getProfile(): ResolvedProfile {
  const parsed = ProfileSchema.parse(readYamlFile('resume/profile.yaml'));
  return {
    ...parsed,
    news: parsed.news.filter((item) => !item.draft && !item.hidden),
    resolvedAvatar: resolveContentAsset(parsed.person.avatar),
    education: parsed.education.map((edu) => ({
      ...edu,
      resolvedLogos: edu.logos
        .map((l) => {
          const resolved = resolveContentAsset(l.src);
          return resolved ? { src: resolved, alt: l.alt } : null;
        })
        .filter((x): x is { src: string; alt: string } => Boolean(x)),
    })),
    internships: parsed.internships.map((intern) => ({
      ...intern,
      resolvedLogos: intern.logos
        .map((l) => {
          const resolved = resolveContentAsset(l.src);
          return resolved ? { src: resolved, alt: l.alt } : null;
        })
        .filter((x): x is { src: string; alt: string } => Boolean(x)),
    })),
  };
}

export const DEFAULT_GALLERY_TAGS = [
  'Photography',
  'Anime',
  'Collection',
  'Travel',
  'Life',
] as const;
export const DEFAULT_ARTICLE_TAGS = ['Research', 'Tech', 'Essay', 'Travel'] as const;

function normalizeUniqueTags(rawTags: string[]): string[] {
  const seen = new Map<string, string>();
  for (const raw of rawTags) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, clean);
    }
  }
  return Array.from(seen.values());
}

export async function getGalleryItems(): Promise<GalleryItem[]> {
  const entries = await getCollection('gallery', ({ data }) => !data.isDraft);
  const merged: GalleryItem[] = [];

  for (const entry of entries) {
    const item = entry.data;
    const entryFilePath = entry.filePath ?? `src/content/gallery/${entry.id}.md`;
    const entryId = item.id ?? entry.id.replace(/\/index$/i, '');
    const bodyNote = (entry.body ?? '').trim();
    const note = bodyNote || (item.note ?? '').trim();

    const explicitPhotos: ResolvedGalleryPhoto[] = item.photos
      .map((p): ResolvedGalleryPhoto | null => {
        const src = resolveContentAsset(p.image, entryFilePath);
        if (!src) return null;
        return {
          image: src,
          caption: p.caption,
          note: p.note,
          date: p.date ?? item.date,
          location: p.location ?? item.location,
          camera: p.camera ?? item.camera,
          aspect: p.aspect ?? item.aspect,
          aspectRatio: resolveAspectRatio(
            p.aspect ?? item.aspect,
            p.aspectRatio ?? item.aspectRatio,
          ),
          frame: p.frame ?? item.frame,
        };
      })
      .filter((x): x is ResolvedGalleryPhoto => x !== null);

    // If `photos` is omitted and the entry is a collection (or also omits `image`),
    // automatically discover all images inside the sibling `<slug>/` asset folder.
    const shouldAutoDiscoverFolder =
      explicitPhotos.length === 0 && (item.type === 'collection' || !item.image);
    const autoFolderPhotos: ResolvedGalleryPhoto[] = shouldAutoDiscoverFolder
      ? listAssetsInFolder(getSiblingAssetDirPrefix(entryFilePath)).map((asset) => ({
          image: asset.src,
          caption: undefined,
          note: undefined,
          date: item.date,
          location: item.location,
          camera: item.camera,
          aspect: item.aspect,
          aspectRatio: resolveAspectRatio(item.aspect, item.aspectRatio),
          frame: item.frame,
        }))
      : [];

    const resolvedPhotos = explicitPhotos.length > 0 ? explicitPhotos : autoFolderPhotos;

    const coverSrc =
      resolveContentAsset(item.image, entryFilePath) ?? resolvedPhotos[0]?.image ?? '';
    if (!coverSrc) continue;

    const isCollection = item.type === 'collection' || resolvedPhotos.length > 1;
    const baseAspectRatio = resolveAspectRatio(item.aspect, item.aspectRatio);

    const isAnimePath =
      entry.id.startsWith('anime/') ||
      Boolean(item.status) ||
      typeof item.releaseYear === 'number';
    const hasPrimary = item.tags.some((t) =>
      ['photography', 'anime'].includes(t.toLowerCase()),
    );
    let tags = hasPrimary
      ? [...item.tags]
      : [isAnimePath ? 'Anime' : 'Photography', ...item.tags];
    if (isCollection && !tags.some((t) => t.toLowerCase() === 'collection')) {
      tags = [...tags, 'Collection'];
    }
    tags = normalizeUniqueTags(tags);

    const photosFinal: ResolvedGalleryPhoto[] =
      resolvedPhotos.length > 0
        ? resolvedPhotos
        : [
            {
              image: coverSrc,
              caption: item.title,
              note,
              date: item.date,
              location: item.location,
              camera: item.camera,
              aspect: item.aspect,
              aspectRatio: baseAspectRatio,
              frame: item.frame,
            },
          ];

    merged.push({
      id: entryId,
      type: item.type,
      title: item.title,
      subtitle: item.subtitle ?? item.originalTitle,
      date: item.date,
      location: item.location,
      aspect: item.aspect,
      aspectRatio: baseAspectRatio,
      frame: item.frame,
      camera: item.camera,
      status: item.status,
      rating: item.rating,
      releaseYear: item.releaseYear,
      quote: item.quote,
      tags,
      note,
      resolvedImage: coverSrc,
      isCollection,
      resolvedPhotos: photosFinal,
    });
  }

  return merged.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

export async function getPublications(): Promise<PublicationItem[]> {
  const entries = await getCollection('publications', ({ data }) => !data.isDraft);
  return entries
    .map((entry) => {
      const data = entry.data;
      const bodySummary = (entry.body ?? '').trim();
      return {
        id: entry.id.replace(/\/index$/i, ''),
        title: data.title,
        authors: data.authors,
        highlightAuthor: data.highlightAuthor,
        venue: data.venue,
        year: data.year,
        order: data.order,
        badgeTone: data.badgeTone,
        summary: bodySummary || (data.summary ?? '').trim(),
        links: data.links,
        comingSoon: data.comingSoon,
        bibtex: data.bibtex,
      };
    })
    .sort((a, b) => {
      const orderDiff = (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER);
      if (orderDiff !== 0) return orderDiff;
      if (b.year !== a.year) return b.year - a.year;
      return a.title.localeCompare(b.title);
    });
}

export async function getProjects(): Promise<ProjectItem[]> {
  const entries = await getCollection('projects', ({ data }) => !data.isDraft);
  return entries
    .map((entry) => {
      const data = entry.data;
      const bodySummary = (entry.body ?? '').trim();
      return {
        id: data.id ?? entry.id.replace(/\/index$/i, ''),
        name: data.name,
        period: data.period,
        order: data.order,
        summary: bodySummary || (data.summary ?? '').trim(),
        tags: normalizeUniqueTags(data.tags),
        url: data.url,
      };
    })
    .sort((a, b) => {
      const orderDiff = (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER);
      if (orderDiff !== 0) return orderDiff;
      const periodDiff = b.period.localeCompare(a.period);
      if (periodDiff !== 0) return periodDiff;
      return a.name.localeCompare(b.name);
    });
}

export function getHeatmapData(): HeatmapData {
  const file = path.resolve(process.cwd(), 'src/generated/activity-heatmap.json');
  const raw = fs.readFileSync(file, 'utf8');
  return JSON.parse(raw) as HeatmapData;
}

export function formatShortDate(date: Date | string): string {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}.${m}.${day}`;
}

export function estimateReadingMinutes(body: string): number {
  const cjk = (body.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = body.replace(/[\u4e00-\u9fff]/g, ' ').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(cjk / 320 + latin / 220));
}
