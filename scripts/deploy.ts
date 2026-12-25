/**
 * Publishes every built game plus a landing page to Cloudflare Pages
 * (project `games-sandbox`, branch `main` → games-sandbox.chuta.mx).
 *
 *   1. runs `npm run check` (validate → lint → typecheck → tests → build:games): nothing ships red,
 *   2. assembles dist/site/: one folder per game (its dist/) and an index.html linking them,
 *      titled from each blueprint's `game.title`,
 *   3. runs `wrangler pages deploy dist/site --project-name games-sandbox --branch main`.
 *
 * Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in the environment (never printed).
 *
 * Usage: npm run deploy [-- --dry-run] [-- --skip-check]
 *   --dry-run     build and assemble dist/site/, but do not upload
 *   --skip-check  skip `npm run check` (games must already be built)
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PROJECT = 'games-sandbox';
const BRANCH = 'main';
const WRANGLER = 'wrangler@4';

const root = join(import.meta.dirname, '..');
const site = join(root, 'dist', 'site');
const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const skipCheck = args.has('--skip-check');

function run(cmd: string, cmdArgs: string[]) {
  const r = spawnSync(cmd, cmdArgs, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`✗ ${cmd} ${cmdArgs.join(' ')} failed (exit ${r.status ?? r.signal})`);
    process.exit(1);
  }
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

if (!dryRun) {
  const missing = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'].filter((k) => !process.env[k]);
  if (missing.length) {
    console.error(`✗ missing ${missing.join(' and ')} in the environment (export them, e.g. in ~/.bashrc)`);
    process.exit(1);
  }
}

if (!skipCheck) run('npm', ['run', 'check']);

const games = readdirSync(join(root, 'games'))
  .filter((slug) => existsSync(join(root, 'games', slug, 'blueprint.json')))
  .sort()
  .map((slug) => {
    const dist = join(root, 'games', slug, 'dist');
    if (!existsSync(join(dist, 'index.html'))) {
      console.error(`✗ games/${slug} is not built: run \`npm run build:games\` (or drop --skip-check)`);
      process.exit(1);
    }
    const blueprint = JSON.parse(readFileSync(join(root, 'games', slug, 'blueprint.json'), 'utf8'));
    return { slug, title: String(blueprint.game?.title ?? slug), dist };
  });

rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });
for (const g of games) cpSync(g.dist, join(site, g.slug), { recursive: true });

const links = games.map((g) => `  <a href="./${g.slug}/">${escapeHtml(g.title)}</a>`).join('\n');
writeFileSync(
  join(site, 'index.html'),
  `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Juegos</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 0; min-height: 100vh; display: grid; place-items: center; background: #111; color: #eee; }
  main { padding: 2rem; text-align: center; }
  a { display: block; margin: 1rem 0; padding: 1.25rem 2rem; border-radius: 12px; background: #2a2a2a; color: #fff; font-size: 1.4rem; text-decoration: none; }
  a:hover, a:focus { background: #3a3a3a; }
</style>
</head>
<body>
<main>
  <h1>Juegos</h1>
${links}
</main>
</body>
</html>
`,
);
console.log(`✓ assembled dist/site/ with ${games.length} game(s): ${games.map((g) => g.slug).join(', ')}`);

if (dryRun) {
  console.log('dry run: not uploading. Without --dry-run this would run:');
  console.log(`  npx ${WRANGLER} pages deploy dist/site --project-name ${PROJECT} --branch ${BRANCH}`);
  process.exit(0);
}

run('npx', ['--yes', WRANGLER, 'pages', 'deploy', 'dist/site', '--project-name', PROJECT, '--branch', BRANCH, '--commit-dirty=true']);
console.log('✓ deployed');
