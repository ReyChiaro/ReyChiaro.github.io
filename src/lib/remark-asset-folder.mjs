import fs from 'node:fs';
import path from 'node:path';
import { visit } from 'unist-util-visit';

function isExternalOrRoot(url) {
  return (
    !url ||
    /^(?:https?:|data:|mailto:|tel:|\/\/|#)/i.test(url) ||
    url.startsWith('/')
  );
}

function safeDecode(url) {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
}

function toPosixRelative(relPath) {
  const posix = relPath.split(path.sep).join('/');
  const encoded = posix
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return encoded.startsWith('./') || encoded.startsWith('../')
    ? encoded
    : `./${encoded}`;
}

function resolveAssetUrl(rawUrl, filePath) {
  if (!filePath || typeof rawUrl !== 'string') return rawUrl;
  const trimmed = rawUrl.trim();
  if (isExternalOrRoot(trimmed)) return rawUrl;

  // Separate optional query/hash suffix
  const suffixMatch = trimmed.match(/^([^?#]+)([?#].*)?$/);
  if (!suffixMatch) return rawUrl;
  const rawPath = suffixMatch[1];
  const suffix = suffixMatch[2] ?? '';

  const decodedPath = safeDecode(rawPath);
  const cleanPath = decodedPath.replace(/^\.\//, '');

  const dir = path.dirname(filePath);
  const stem = path.basename(filePath, path.extname(filePath));

  // 1. Sibling asset folder matching the Markdown filename:
  //    e.g., `generation.md` -> `./generation/<image>`
  if (stem && stem.toLowerCase() !== 'index' && !cleanPath.startsWith('../')) {
    const inSiblingFolder = path.resolve(dir, stem, cleanPath);
    if (fs.existsSync(inSiblingFolder) && fs.statSync(inSiblingFolder).isFile()) {
      const rel = path.relative(dir, inSiblingFolder);
      return `${toPosixRelative(rel)}${suffix}`;
    }
  }

  // 2. Direct path relative to the Markdown file itself:
  //    e.g., `generation/2025-07-04.png` or `./photo.png` next to `index.md`
  const directPath = path.resolve(dir, decodedPath);
  if (fs.existsSync(directPath) && fs.statSync(directPath).isFile()) {
    const rel = path.relative(dir, directPath);
    return `${toPosixRelative(rel)}${suffix}`;
  }

  return rawUrl;
}

/**
 * Resolves bare or relative image references inside Markdown files against a
 * sibling asset folder sharing the Markdown file's basename (Hexo post_asset_folder style).
 *
 * Example:
 *   src/content/blog/paper-read/generation.md
 *   src/content/blog/paper-read/generation/fig1.png
 *
 * Inside `generation.md`, all of the following resolve cleanly via Astro's image pipeline:
 *   ![fig](fig1.png)
 *   ![fig](./fig1.png)
 *   ![fig](generation/fig1.png)
 *   ![fig](./generation/fig1.png)
 */
export function remarkAssetFolder() {
  return (tree, file) => {
    const filePath = file?.path || file?.history?.[0];
    if (!filePath) return;

    visit(tree, (node) => {
      if ((node.type === 'image' || node.type === 'definition') && typeof node.url === 'string') {
        node.url = resolveAssetUrl(node.url, filePath);
      }
    });
  };
}
