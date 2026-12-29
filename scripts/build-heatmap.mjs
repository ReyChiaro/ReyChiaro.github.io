import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import yaml from 'js-yaml';

const ROOT = process.cwd();
const CONTENT_DIR = path.join(ROOT, 'src/content');
const OUT_DIR = path.join(ROOT, 'src/generated');
const OUT_FILE = path.join(OUT_DIR, 'activity-heatmap.json');
const CACHE_FILE = path.join(CONTENT_DIR, 'resume/github-contributions-cache.json');

function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDateKey(raw) {
  if (!raw) return null;
  const d = raw instanceof Date ? raw : new Date(String(raw));
  if (Number.isNaN(d.getTime())) return null;
  return formatDate(d);
}

function walkMarkdownFiles(dir, baseDir = dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkMarkdownFiles(full, baseDir));
    } else if (/\.(md|mdx)$/i.test(entry.name)) {
      results.push({
        fullPath: full,
        relSlug: path
          .relative(baseDir, full)
          .replace(/\\/g, '/')
          .replace(/\.(md|mdx)$/i, ''),
      });
    }
  }
  return results;
}

function collectWritingUpdates() {
  const map = new Map();

  const addEntry = (dateKey, item) => {
    if (!dateKey) return;
    const list = map.get(dateKey) ?? [];
    if (!list.some((existing) => existing.url === item.url)) {
      list.push(item);
    }
    map.set(dateKey, list);
  };

  const blogDir = path.join(CONTENT_DIR, 'blog');
  for (const file of walkMarkdownFiles(blogDir)) {
    const raw = fs.readFileSync(file.fullPath, 'utf8');
    const { data } = matter(raw);
    if (data.draft === true || data.published === false) continue;

    const title = String(data.title || file.relSlug);
    const url = `/blog/${file.relSlug}`;
    const pubDate = parseDateKey(data.date);
    const updDate = parseDateKey(data.updated);

    addEntry(pubDate, { title, url, type: 'blog' });
    if (updDate && updDate !== pubDate) {
      addEntry(updDate, {
        title: `${title} (Updated)`,
        url,
        type: 'blog',
      });
    }
  }

  return map;
}

async function fetchGithubGraphQL(username, fromISO, toISO) {
  const token = process.env.GITHUB_TOKEN;
  if (!token || !username) return null;

  const query = `
    query($login: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $login) {
        contributionsCollection(from: $from, to: $to) {
          contributionCalendar {
            weeks {
              contributionDays {
                date
                contributionCount
              }
            }
          }
        }
      }
    }
  `;

  try {
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'reychiaro-editorial-site',
      },
      body: JSON.stringify({
        query,
        variables: { login: username, from: fromISO, to: toISO },
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const weeks = json?.data?.user?.contributionsCollection?.contributionCalendar?.weeks;
    if (!Array.isArray(weeks)) return null;

    const codeMap = new Map();
    for (const week of weeks) {
      for (const day of week.contributionDays || []) {
        codeMap.set(day.date, day.contributionCount || 0);
      }
    }
    return codeMap;
  } catch {
    return null;
  }
}

async function fetchGithubPublicCalendar(username) {
  if (!username) return null;
  try {
    const res = await fetch(`https://github.com/users/${encodeURIComponent(username)}/contributions`, {
      headers: { 'User-Agent': 'reychiaro-editorial-site' },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const idToDate = new Map();
    const dateToLevel = new Map();

    for (const m of html.matchAll(/id="(contribution-day-component-[^"]+)"[^>]*data-date="(\d{4}-\d{2}-\d{2})"[^>]*data-level="(\d)"/g)) {
      idToDate.set(m[1], m[2]);
      dateToLevel.set(m[2], Number(m[3]));
    }
    for (const m of html.matchAll(/data-date="(\d{4}-\d{2}-\d{2})"[^>]*id="(contribution-day-component-[^"]+)"[^>]*data-level="(\d)"/g)) {
      idToDate.set(m[2], m[1]);
      dateToLevel.set(m[1], Number(m[3]));
    }
    if (dateToLevel.size === 0) return null;

    const codeMap = new Map();
    for (const m of html.matchAll(/for="(contribution-day-component-[^"]+)"[^>]*>([^<]+)</g)) {
      const date = idToDate.get(m[1]);
      if (!date) continue;
      const cm = m[2].trim().match(/^(\d+)\s+contribution/);
      codeMap.set(date, cm ? Number(cm[1]) : 0);
    }

    const levelFallback = [0, 1, 4, 8, 12];
    for (const [date, lvl] of dateToLevel.entries()) {
      if (!codeMap.has(date)) {
        codeMap.set(date, levelFallback[lvl] ?? 0);
      }
    }
    return codeMap;
  } catch {
    return null;
  }
}

function loadCachedGithubContributions() {
  if (!fs.existsSync(CACHE_FILE)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    if (!parsed?.days || typeof parsed.days !== 'object') return null;
    const map = new Map();
    for (const [date, count] of Object.entries(parsed.days)) {
      map.set(date, Number(count) || 0);
    }
    return map;
  } catch {
    return null;
  }
}

function codeCountToLevel(count) {
  if (count <= 0) return 0;
  if (count <= 2) return 1;
  if (count <= 6) return 2;
  return 3;
}

function blogCountToLevel(count) {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count === 2) return 2;
  return 3;
}

async function main() {
  let githubUsername = 'ReyChiaro';
  const profilePath = path.join(CONTENT_DIR, 'resume/profile.yaml');
  if (fs.existsSync(profilePath)) {
    const parsed = yaml.load(fs.readFileSync(profilePath, 'utf8'));
    if (parsed?.site?.githubUsername) {
      githubUsername = String(parsed.site.githubUsername);
    }
  }

  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const start = new Date(today);
  start.setDate(start.getDate() - 364);
  start.setDate(start.getDate() - start.getDay());

  const dateKeys = [];
  const cursor = new Date(start);
  while (cursor <= today) {
    dateKeys.push(formatDate(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }

  const writingMap = collectWritingUpdates();

  let codeSource = 'github-live';
  let codeMap = await fetchGithubGraphQL(
    githubUsername,
    `${dateKeys[0]}T00:00:00Z`,
    `${dateKeys[dateKeys.length - 1]}T23:59:59Z`,
  );

  if (!codeMap) {
    codeMap = await fetchGithubPublicCalendar(githubUsername);
  }

  if (!codeMap) {
    codeMap = loadCachedGithubContributions();
    codeSource = codeMap ? 'github-cached' : 'illustrative';
  }

  if (!codeMap) {
    codeMap = new Map();
  }

  let totalCodeCommits = 0;
  let totalWritingUpdates = 0;
  let bothDays = 0;
  let activeDays = 0;

  const days = dateKeys.map((date) => {
    const codeCount = codeMap.get(date) ?? 0;
    const posts = writingMap.get(date) ?? [];
    const blogCount = posts.length;
    const codeLevel = codeCountToLevel(codeCount);
    const blogLevel = blogCountToLevel(blogCount);

    let kind = 'none';
    if (codeCount > 0 && blogCount > 0) {
      kind = 'both';
      bothDays += 1;
    } else if (codeCount > 0) {
      kind = 'code';
    } else if (blogCount > 0) {
      kind = 'blog';
    }

    if (kind !== 'none') activeDays += 1;
    totalCodeCommits += codeCount;
    totalWritingUpdates += blogCount;

    return {
      date,
      codeCount,
      codeLevel,
      blogCount,
      blogLevel,
      kind,
      posts,
    };
  });

  const payload = {
    generatedAt: new Date().toISOString(),
    githubUsername,
    codeSource,
    rangeStart: dateKeys[0],
    rangeEnd: dateKeys[dateKeys.length - 1],
    stats: {
      totalCodeCommits,
      totalWritingUpdates,
      bothDays,
      activeDays,
    },
    days,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2), 'utf8');
  console.log(
    `[heatmap] Generated ${days.length} days (${codeSource} for @${githubUsername}): ${totalCodeCommits} commits, ${totalWritingUpdates} writing updates, ${bothDays} dual-update days.`,
  );
}

main().catch((err) => {
  console.error('[heatmap] Failed:', err);
  process.exit(1);
});
