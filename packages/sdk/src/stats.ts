/**
 * Numeric stats with keyed multipliers.
 *
 *   stats.modify('speed', 'water', 0.5)  // entering water
 *   stats.unmodify('speed', 'water')     // leaving water
 *
 * Modifiers with the same key replace each other instead of compounding, so entering the same
 * zone twice never halves speed twice.
 */
export class Stats {
  private base: Record<string, number>;
  private modifiers = new Map<string, Map<string, number>>();

  constructor(initial: Record<string, number>) {
    this.base = { ...initial };
  }

  /** Effective value: base × every active multiplier. Unknown stats read as 0. */
  get(name: string): number {
    let value = this.base[name] ?? 0;
    for (const m of this.modifiers.get(name)?.values() ?? []) value *= m;
    return value;
  }

  /** Every stat with its effective value (for debugging and playtests). */
  snapshot(): Record<string, number> {
    return Object.fromEntries(Object.keys(this.base).map((k) => [k, this.get(k)]));
  }

  /** Value without modifiers. */
  getBase(name: string): number {
    return this.base[name] ?? 0;
  }

  set(name: string, value: number): void {
    this.base[name] = value;
  }

  add(name: string, delta: number): number {
    this.base[name] = (this.base[name] ?? 0) + delta;
    return this.base[name];
  }

  modify(name: string, key: string, multiplier: number): void {
    let m = this.modifiers.get(name);
    if (!m) this.modifiers.set(name, (m = new Map()));
    m.set(key, multiplier);
  }

  unmodify(name: string, key: string): void {
    this.modifiers.get(name)?.delete(key);
  }

  hasModifier(name: string, key: string): boolean {
    return this.modifiers.get(name)?.has(key) ?? false;
  }
}
