import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const stringOrArray = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((val) => {
    if (!val) return [];
    return Array.isArray(val) ? val : [val];
  });

const dateToIsoDay = z.union([z.string(), z.date()]).transform((val) => {
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  const trimmed = val.trim();
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : trimmed;
});

const AspectPresetSchema = z.enum([
  'square',
  'portrait',
  'tall',
  'landscape',
  'wide',
  'cinema',
]);

const GalleryPhotoSchema = z.object({
  image: z.string(),
  caption: z.string().optional(),
  note: z.string().optional(),
  date: dateToIsoDay.optional(),
  location: z.string().optional(),
  camera: z.string().optional(),
  aspect: AspectPresetSchema.optional(),
  aspectRatio: z.number().optional(),
  frame: z.string().optional(),
});

const blog = defineCollection({
  loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx}' }),
  schema: z
    .object({
      title: z.string(),
      date: z.coerce.date(),
      updated: z.coerce.date().optional(),
      category: z.string().optional(),
      categories: stringOrArray,
      tags: stringOrArray,
      summary: z.string().optional(),
      location: z.string().optional(),
      mood: z.string().optional(),
      epigraph: z
        .object({
          text: z.string(),
          source: z.string().optional(),
        })
        .optional(),
      math: z.boolean().optional(),
      mathjax: z.boolean().optional(),
      toc: z.boolean().default(true),
      draft: z.boolean().optional(),
      published: z.boolean().optional(),
    })
    .transform((data) => {
      const categoryList = data.category
        ? [data.category, ...data.categories.filter((c) => c !== data.category)]
        : data.categories;
      return {
        ...data,
        category: categoryList[0] ?? 'Notes',
        categories: categoryList,
        math: data.math ?? data.mathjax ?? true,
        isDraft: data.draft === true || data.published === false,
      };
    }),
});

const gallery = defineCollection({
  loader: glob({ base: './src/content/gallery', pattern: '**/*.{md,mdx}' }),
  schema: z
    .object({
      id: z.string().optional(),
      type: z.enum(['single', 'collection']).optional(),
      title: z.string(),
      subtitle: z.string().optional(),
      originalTitle: z.string().optional(),
      date: dateToIsoDay,
      location: z.string().optional(),
      image: z.string().optional(),
      aspect: AspectPresetSchema.optional(),
      aspectRatio: z.number().optional(),
      frame: z.string().default('classic'),
      camera: z.string().optional(),
      status: z.enum(['watching', 'completed', 'on-hold', 'planned']).optional(),
      rating: z.number().min(0).max(5).optional(),
      releaseYear: z.number().optional(),
      quote: z.string().optional(),
      tags: stringOrArray,
      note: z.string().optional(),
      photos: z.array(GalleryPhotoSchema).default([]),
      draft: z.boolean().optional(),
      published: z.boolean().optional(),
    })
    .transform((data) => ({
      ...data,
      isDraft: data.draft === true || data.published === false,
    })),
});

const publications = defineCollection({
  loader: glob({ base: './src/content/publications', pattern: '**/*.{md,mdx}' }),
  schema: z
    .object({
      title: z.string(),
      authors: z.array(z.string()),
      highlightAuthor: z.string().optional(),
      venue: z.string(),
      year: z.coerce.number(),
      order: z.number().optional(),
      badgeTone: z.enum(['pine', 'plum', 'ochre', 'slate', 'seal']).optional(),
      summary: z.string().optional(),
      links: z.record(z.string(), z.string()).default({}),
      comingSoon: z.array(z.string()).default([]),
      bibtex: z.string().optional(),
      draft: z.boolean().optional(),
      published: z.boolean().optional(),
    })
    .transform((data) => ({
      ...data,
      isDraft: data.draft === true || data.published === false,
    })),
});

const projects = defineCollection({
  loader: glob({ base: './src/content/projects', pattern: '**/*.{md,mdx}' }),
  schema: z
    .object({
      id: z.string().optional(),
      name: z.string(),
      period: z.union([z.string(), z.number()]).transform(String),
      order: z.number().optional(),
      summary: z.string().optional(),
      tags: stringOrArray,
      url: z.string().optional(),
      draft: z.boolean().optional(),
      published: z.boolean().optional(),
    })
    .transform((data) => ({
      ...data,
      isDraft: data.draft === true || data.published === false,
    })),
});

export const collections = { blog, gallery, publications, projects };
