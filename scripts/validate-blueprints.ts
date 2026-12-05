/** Validates every games/<slug>/blueprint.json (or the paths given as arguments). Exit 1 on error. */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { validateBlueprint } from '@games-sandbox/blueprint';

const root = join(import.meta.dirname, '..');
const targets = process.argv.slice(2).length
  ? process.argv.slice(2)
  : readdirSync(join(root, 'games'))
      .map((g) => join(root, 'games', g, 'blueprint.json'))
      .filter(existsSync);

let failed = 0;
for (const file of targets) {
  const slugFromFolder = basename(dirname(file));
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    console.error(`✗ ${file}: not valid JSON — ${(e as Error).message}`);
    failed++;
    continue;
  }
  const r = validateBlueprint(raw);
  if (!r.ok) {
    console.error(`✗ ${file}\n  - ${r.errors.join('\n  - ')}`);
    failed++;
  } else if (r.blueprint.game.slug !== slugFromFolder) {
    console.error(`✗ ${file}: game.slug '${r.blueprint.game.slug}' must match its folder name '${slugFromFolder}'`);
    failed++;
  } else {
    console.log(`✓ ${file}`);
  }
}
process.exit(failed ? 1 : 0);
