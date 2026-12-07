import { describe, expect, it } from 'vitest';
import { Stats } from '../src/stats.ts';
import { EventBus } from '../src/events.ts';
import { createRng } from '../src/rng.ts';

describe('Stats', () => {
  it('snapshots effective values for playtests', () => {
    const s = new Stats({ speed: 10, hp: 3 });
    s.modify('speed', 'water', 0.5);
    expect(s.snapshot()).toEqual({ speed: 5, hp: 3 });
  });

  it('applies keyed multipliers without compounding the same key', () => {
    const s = new Stats({ speed: 10 });
    s.modify('speed', 'water', 0.5);
    s.modify('speed', 'water', 0.5);
    expect(s.get('speed')).toBe(5);
    s.modify('speed', 'boost', 2);
    expect(s.get('speed')).toBe(10);
    s.unmodify('speed', 'water');
    expect(s.get('speed')).toBe(20);
    expect(s.getBase('speed')).toBe(10);
  });

  it('adds to base values and reads unknown stats as 0', () => {
    const s = new Stats({ hp: 3 });
    expect(s.add('hp', -1)).toBe(2);
    expect(s.get('mana')).toBe(0);
  });
});

describe('EventBus', () => {
  it('counts emits (goals rely on this) and supports once/off', () => {
    const bus = new EventBus();
    let seen = 0, onceSeen = 0;
    const off = bus.on('egg', () => seen++);
    bus.once('egg', () => onceSeen++);
    bus.emit('egg');
    bus.emit('egg');
    off();
    bus.emit('egg');
    expect(seen).toBe(2);
    expect(onceSeen).toBe(1);
    expect(bus.count('egg')).toBe(3);
  });
});

describe('rng', () => {
  it('is deterministic per seed', () => {
    const a = createRng(7), b = createRng(7), c = createRng(8);
    const seqA = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(seqA);
    expect(c()).not.toBe(seqA[0]);
  });
});
