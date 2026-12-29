# Chiaro — Content Branch (`blogs`)

This branch stores all website content and media assets, completely decoupled from the Astro source code on `main`. Pushing changes to `blogs` automatically triggers a GitHub Pages rebuild via `.github/workflows/deploy.yml`.

## Directory Structure

- `resume/profile.yaml` — About page bio, research interests, news, internships, education, and social links.
- `resume/avatar.jpg` & `resume/logos/` — Personal avatar and institution/company icons.
- `resume/github-contributions-cache.json` — Local offline fallback cache for the GitHub contribution heatmap.
- `publications/<slug>.md` — Individual publication entries (metadata + BibTeX in frontmatter, summary in Markdown body, optional `order` & `draft: true`).
- `projects/<slug>.md` — Individual open-source project entries (metadata + tags in frontmatter, summary in Markdown body, optional `order` & `draft: true`).
- `blog/<folder>/<slug>.md` & `<folder>/<slug>/` — Unified articles (research notes, tech posts, essays, and travel schedules). Each `.md` file automatically resolves bare/relative image links (`![alt](fig.png)`) from its same-named sibling folder `<slug>/`. Supports LaTeX math (`$...$`, `$$...$$`), Shiki dual-theme code blocks, marginalia callouts (`> NOTE: ...`), and interactive Gantt charts (fenced ```` ```gantt ```` blocks).
- `gallery/<folder>/<slug>.md` & `<folder>/<slug>/` — Unified Polaroid gallery where each photography entry, multi-photo `type: collection` stack, or anime record is its own Markdown file paired with a same-named sibling folder `<slug>/`. Bare image filenames (`image: "cover.jpg"` or `photos: [{ image: "01.jpg" }]`) resolve directly from `<slug>/`; omitting `image`/`photos` auto-loads all images in `<slug>/`. Supports selectable `aspect` and `frame` presets and `draft: true`.
