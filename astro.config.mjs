import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { remarkAssetFolder } from './src/lib/remark-asset-folder.mjs';
import { remarkEditorialCallouts } from './src/lib/remark-callouts.mjs';
import { remarkEditorialGantt } from './src/lib/remark-gantt.mjs';

export default defineConfig({
  site: 'https://reychiaro.github.io',
  output: 'static',
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover',
  },
  integrations: [react(), mdx(), sitemap()],
  vite: {
    plugins: [tailwindcss()],
    server: {
      fs: {
        allow: ['.'],
      },
    },
  },
  markdown: {
    remarkPlugins: [remarkAssetFolder, remarkMath, remarkEditorialCallouts, remarkEditorialGantt],
    rehypePlugins: [
      [
        rehypeKatex,
        {
          strict: false,
          trust: true,
          macros: {
            '\\coloneqq': '\\mathrel{:=}',
            '\\label': '\\htmlId{#1}{}',
          },
        },
      ],
    ],
    shikiConfig: {
      themes: {
        light: 'vitesse-light',
        dark: 'vitesse-dark',
      },
      defaultColor: false,
      wrap: true,
    },
  },
});
