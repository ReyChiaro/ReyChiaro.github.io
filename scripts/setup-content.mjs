import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const contentDir = path.resolve(process.cwd(), 'src/content');
const markerFile = path.join(contentDir, 'resume/profile.yaml');

if (fs.existsSync(markerFile)) {
  process.exit(0);
}

console.log('[setup:content] src/content is not populated — mounting `blogs` branch worktree...');
try {
  fs.mkdirSync(path.dirname(contentDir), { recursive: true });
  execSync('git worktree add src/content blogs', { stdio: 'inherit' });
} catch (error) {
  console.error(
    '[setup:content] Could not auto-mount `blogs` branch. Run `git worktree add src/content blogs` manually or place content in `src/content/`.',
  );
  process.exit(1);
}
