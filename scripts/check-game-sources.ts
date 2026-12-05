/**
 * Static guard for generated game code (games/<slug>/src). Phase 0 version of the build pipeline's
 * "forbidden API" check. Games may only reach the engine and the outside world through the SDK.
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dirname, '..');

const RULES: { pattern: RegExp; why: string }[] = [
  { pattern: /from\s+['"](three|three\/.*|@dimforge\/.*|howler)['"]/, why: 'import engines only through @games-sandbox/sdk' },
  { pattern: /\b(fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(/, why: 'no network access from games: use storage (and later the realtime SDK)' },
  { pattern: /\bnew\s+(XMLHttpRequest|WebSocket|EventSource|Worker|SharedWorker)\b/, why: 'no network/worker access from games' },
  { pattern: /\b(localStorage|sessionStorage|indexedDB|document\.cookie)\b/, why: 'persist through storage.save / storage.load' },
  { pattern: /\beval\s*\(|\bnew\s+Function\s*\(/, why: 'no dynamic code evaluation' },
  { pattern: /\bimport\s*\(\s*['"`]https?:/, why: 'no remote imports' },
  { pattern: /window\.(parent|top|opener)\b/, why: 'games must not talk to the host page directly' },
];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|js|mjs)$/.test(p) ? [p] : [];
  });
}

let problems = 0;
for (const game of readdirSync(join(root, 'games'))) {
  const src = join(root, 'games', game, 'src');
  if (!existsSync(src)) continue;
  for (const file of walk(src)) {
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (line.trim().startsWith('//')) return;
        for (const rule of RULES) {
          if (rule.pattern.test(line)) {
            console.error(`✗ ${relative(root, file)}:${i + 1}  ${rule.why}\n    ${line.trim()}`);
            problems++;
          }
        }
      });
  }
}
if (problems) {
  console.error(`\n${problems} forbidden API use(s) in game sources.`);
  process.exit(1);
}
console.log('✓ game sources only use the SDK');
