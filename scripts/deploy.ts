/**
 * Publishes the portal (apps/portal, the console home page) plus every built game to Cloudflare
 * Pages, project `games-sandbox`. Branch `main` is production (games-sandbox.chuta.mx); any other
 * branch is a preview at https://<branch>.games-sandbox-d6q.pages.dev.
 *
 *   1. runs `npm run check` (validate → lint → typecheck → tests → build of games and portal),
 *   2. assembles dist/site/: the portal at the root and one folder per game (its dist/),
 *   3. runs `wrangler pages deploy dist/site --project-name games-sandbox --branch <branch>`.
 *
 * Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in the environment (never printed).
 *
 * Usage: npm run deploy [-- --branch <name>] [--dry-run] [--skip-check]
 *   --branch <name>  Pages branch (default main = production); e.g. --branch portal-consola
 *   --dry-run        build and assemble dist/site/, but do not upload
 *   --skip-check     skip `npm run check` (games and portal must already be built)
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const PROJECT = 'games-sandbox';
const WRANGLER = 'wrangler@4';
const PREVIEW_HOST = 'games-sandbox-d6q.pages.dev'; // the project's pages.dev subdomain

const root = join(import.meta.dirname, '..');
const site = join(root, 'dist', 'site');
const argv = process.argv.slice(2);
const args = new Set(argv);
const dryRun = args.has('--dry-run');
const skipCheck = args.has('--skip-check');
const branchAt = argv.indexOf('--branch');
const branch = branchAt >= 0 ? argv[branchAt + 1] : 'main';
if (!branch || !/^[a-z0-9][a-z0-9-]{0,27}$/.test(branch)) {
  console.error('✗ --branch needs a name: lowercase letters, digits and dashes, e.g. --branch portal-consola');
  process.exit(1);
}

function run(cmd: string, cmdArgs: string[]) {
  const r = spawnSync(cmd, cmdArgs, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`✗ ${cmd} ${cmdArgs.join(' ')} failed (exit ${r.status ?? r.signal})`);
    process.exit(1);
  }
}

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
    return { slug, dist };
  });

const portal = join(root, 'apps', 'portal', 'dist');
if (!existsSync(join(portal, 'index.html'))) {
  console.error('✗ apps/portal is not built: run `npm run build:games` (or drop --skip-check)');
  process.exit(1);
}

rmSync(site, { recursive: true, force: true });
cpSync(portal, site, { recursive: true });
for (const g of games) cpSync(g.dist, join(site, g.slug), { recursive: true });
console.log(`✓ assembled dist/site/: portal + ${games.length} game(s): ${games.map((g) => g.slug).join(', ')}`);

if (dryRun) {
  console.log('dry run: not uploading. Without --dry-run this would run:');
  console.log(`  npx ${WRANGLER} pages deploy dist/site --project-name ${PROJECT} --branch ${branch}`);
  process.exit(0);
}

run('npx', ['--yes', WRANGLER, 'pages', 'deploy', 'dist/site', '--project-name', PROJECT, '--branch', branch, '--commit-dirty=true']);
console.log(
  branch === 'main'
    ? '✓ deployed to production (games-sandbox.chuta.mx)'
    : `✓ deployed preview: https://${branch}.${PREVIEW_HOST}`,
);
