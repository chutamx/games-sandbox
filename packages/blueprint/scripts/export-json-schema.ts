/**
 * Writes packages/blueprint/blueprint.schema.json from the Zod schema.
 * Editors use it for autocomplete ("$schema" in blueprint.json) and agents use it as context.
 * Cross-reference rules (unknown entity ids, one player, capabilities…) only live in Zod:
 * always run `npm run validate` as the source of truth.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { BlueprintSchema } from '../src/schema.ts';

const out = fileURLToPath(new URL('../blueprint.schema.json', import.meta.url));
const schema = z.toJSONSchema(BlueprintSchema, { io: 'input', unrepresentable: 'any' });
writeFileSync(out, JSON.stringify({ title: 'games-sandbox blueprint v0.1', ...schema }, null, 2) + '\n');
console.log(`wrote ${out}`);
