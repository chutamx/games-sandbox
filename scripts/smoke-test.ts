/**
 * Playtest smoke test (Phase 0 of the "Playtest/Fixer" agent):
 * builds nothing — run `npm run build:games` first — then for each built game:
 *   1. serves dist/ with `vite preview`,
 *   2. opens it in headless Chromium with ?autostart,
 *   3. holds "forward" for a moment and checks the player moved,
 *   4. fails on console errors, page errors or SDK-reported errors,
 *   5. saves a screenshot to screenshots/<slug>.png.
 *
 * Usage: npm run smoke [-- <slug>]
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const root = join(import.meta.dirname, '..');
const only = process.argv[2];
const games = readdirSync(join(root, 'games')).filter((g) => (!only || g === only) && existsSync(join(root, 'games', g, 'dist')));
if (!games.length) {
  console.error('no built games found: run `npm run build:games` first');
  process.exit(1);
}
mkdirSync(join(root, 'screenshots'), { recursive: true });

async function serve(dir: string, port: number) {
  const vite = join(root, 'node_modules', '.bin', 'vite');
  const proc = spawn(vite, ['preview', '--port', String(port), '--strictPort'], { cwd: dir, stdio: 'pipe' });
  proc.stderr.on('data', (d: Buffer) => process.stderr.write(d));
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('vite preview did not start')), 20000);
    proc.stdout.on('data', (d: Buffer) => {
      if (d.toString().includes(String(port))) {
        clearTimeout(t);
        resolve();
      }
    });
  });
  return proc;
}

let failures = 0;
// CHROMIUM_PATH lets CI / cloud sandboxes reuse a preinstalled browser.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
for (const [i, slug] of games.entries()) {
  const port = 4600 + i;
  const server = await serve(join(root, 'games', slug), port);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('response', (r) => r.status() >= 400 && errors.push(`http ${r.status()}: ${r.url()}`));
  try {
    await page.goto(`http://localhost:${port}/?autostart`);
    await page.waitForFunction(() => window.__gs && window.__gs.frames > 30, null, { timeout: 30000 });
    const before = await page.evaluate(() => window.__gs!.player);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1200);
    await page.keyboard.up('KeyW');
    const info = await page.evaluate(() => window.__gs!);
    await page.screenshot({ path: join(root, 'screenshots', `${slug}.png`) });
    const moved = before && info.player ? Math.hypot(info.player.x - before.x, info.player.z - before.z) : 0;
    errors.push(...info.errors.map((e) => `sdk: ${e}`));
    if (info.state !== 'playing' && info.state !== 'won' && info.state !== 'lost') errors.push(`unexpected state '${info.state}'`);
    if (moved < 1) errors.push(`player barely moved (${moved.toFixed(2)} m) while holding forward`);
    if (errors.length) {
      failures++;
      console.error(`✗ ${slug}\n  - ${errors.join('\n  - ')}`);
    } else {
      console.log(`✓ ${slug}: state=${info.state} fps≈${info.fps} entities=${info.entities} moved=${moved.toFixed(1)}m`);
    }
  } catch (e) {
    failures++;
    console.error(`✗ ${slug}: ${(e as Error).message}\n  - ${errors.join('\n  - ')}`);
  } finally {
    await page.close();
    server.kill();
  }
}
await browser.close();
process.exit(failures ? 1 : 0);
