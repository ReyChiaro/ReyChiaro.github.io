import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { getUnifiedArticles } from '@/lib/articles';
import { getProfile } from '@/lib/content';

export async function GET(context: APIContext) {
  const profile = getProfile();
  const articles = await getUnifiedArticles();

  const items = articles.map((article) => ({
    title: article.title,
    pubDate: article.date,
    description: article.summary ?? article.title,
    link: `${article.url}/`,
  }));

  return rss({
    title: profile.site.brand,
    description: profile.site.description,
    site: context.site ?? 'https://reychiaro.github.io',
    items,
  });
}
