import { getCollection, type CollectionEntry } from 'astro:content';
import { DEFAULT_ARTICLE_TAGS, estimateReadingMinutes } from '@/lib/content';

export interface UnifiedArticle {
  slug: string;
  url: string;
  entry: CollectionEntry<'blog'>;
  title: string;
  date: Date;
  updated?: Date;
  summary?: string;
  location?: string;
  epigraph?: { text: string; source?: string };
  toc: boolean;
  tags: string[];
  readMins: number;
}

function normalizeUniqueTags(rawTags: string[]): string[] {
  const seen = new Map<string, string>();
  for (const raw of rawTags) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (key === 'essays') {
      if (!seen.has('essay')) seen.set('essay', 'Essay');
      continue;
    }
    if (!seen.has(key)) {
      seen.set(key, clean);
    }
  }
  return Array.from(seen.values());
}

function inferDefaultBlogTag(slug: string, category: string, tags: string[]): string | null {
  const lower = tags.map((t) => t.toLowerCase());
  if (DEFAULT_ARTICLE_TAGS.some((dt) => lower.includes(dt.toLowerCase()))) {
    return null;
  }
  const cat = category.toLowerCase();
  if (slug.startsWith('travel/') || cat.includes('travel') || cat.includes('trip')) return 'Travel';
  if (slug.startsWith('essays/') || cat.includes('essay')) return 'Essay';
  if (
    cat.includes('paper') ||
    cat.includes('research') ||
    cat.includes('quant') ||
    cat.includes('diffusion') ||
    cat.includes('model')
  ) {
    return 'Research';
  }
  return 'Tech';
}

export async function getUnifiedArticles(): Promise<UnifiedArticle[]> {
  const blogs = await getCollection('blog', ({ data }) => !data.isDraft);

  return blogs
    .map((post) => {
      const inferred = inferDefaultBlogTag(post.id, post.data.category, post.data.tags);
      const tags = normalizeUniqueTags(
        inferred ? [inferred, ...post.data.tags] : [...post.data.tags],
      );
      return {
        slug: post.id,
        url: `/blog/${post.id}`,
        entry: post,
        title: post.data.title,
        date: post.data.date,
        updated: post.data.updated,
        summary: post.data.summary ?? post.data.epigraph?.text,
        location: post.data.location,
        epigraph: post.data.epigraph,
        toc: post.data.toc,
        tags,
        readMins: estimateReadingMinutes(post.body ?? ''),
      };
    })
    .sort((a, b) => b.date.getTime() - a.date.getTime());
}

export function collectArticleTags(
  articles: UnifiedArticle[],
): Array<{ tag: string; count: number }> {
  const seen = new Map<string, string>();
  for (const dt of DEFAULT_ARTICLE_TAGS) {
    seen.set(dt.toLowerCase(), dt);
  }
  for (const article of articles) {
    for (const tag of article.tags) {
      const key = tag.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, tag);
      }
    }
  }
  return Array.from(seen.values()).map((tag) => ({
    tag,
    count: articles.filter((a) =>
      a.tags.some((t) => t.toLowerCase() === tag.toLowerCase()),
    ).length,
  }));
}
