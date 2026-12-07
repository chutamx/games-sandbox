import { describe, expect, it } from 'vitest';
import { Timers } from '../src/timers.ts';

describe('timers', () => {
  it('runs callbacks after enough play time, in order, once', () => {
    const t = new Timers();
    const log: string[] = [];
    t.after(1, () => log.push('b'));
    t.after(0.5, () => log.push('a'));
    t.update(0.4);
    expect(log).toEqual([]);
    t.update(0.7);
    expect(log).toEqual(['a', 'b']);
    t.update(5);
    expect(log).toEqual(['a', 'b']);
  });

  it('can be cancelled, and timers scheduled inside a timer start from now', () => {
    const t = new Timers();
    const log: string[] = [];
    const cancel = t.after(1, () => log.push('x'));
    cancel();
    t.after(1, () => t.after(1, () => log.push('chained')));
    t.update(1);
    expect(log).toEqual([]);
    t.update(1);
    expect(log).toEqual(['chained']);
  });
});
