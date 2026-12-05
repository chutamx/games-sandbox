import { BlueprintSchema, type Blueprint } from './schema.ts';

export * from './schema.ts';

export type BlueprintResult =
  | { ok: true; blueprint: Blueprint }
  | { ok: false; errors: string[] };

/** Validates raw JSON and returns readable, path-prefixed errors (meant for agents and humans). */
export function validateBlueprint(raw: unknown): BlueprintResult {
  const result = BlueprintSchema.safeParse(raw);
  if (result.success) return { ok: true, blueprint: result.data };
  const errors = result.error.issues.map((i) => {
    const path = i.path.length ? i.path.map((p) => (typeof p === 'number' ? `[${p}]` : `.${String(p)}`)).join('').replace(/^\./, '') : '(root)';
    return `${path}: ${i.message}`;
  });
  return { ok: false, errors };
}

/** Like validateBlueprint but throws a single readable error. */
export function parseBlueprint(raw: unknown): Blueprint {
  const r = validateBlueprint(raw);
  if (!r.ok) throw new Error(`Invalid blueprint:\n  - ${r.errors.join('\n  - ')}`);
  return r.blueprint;
}
