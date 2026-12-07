import { describe, expect, it } from 'vitest';
import { locomotionState, mapClips } from '../src/animation.ts';

describe('mapClips', () => {
  it('guesses standard animations from typical clip names (three.js RobotExpressive)', () => {
    const clips = ['Dance', 'Death', 'Idle', 'Jump', 'No', 'Punch', 'Running', 'Sitting', 'Standing', 'ThumbsUp', 'Walking', 'WalkJump', 'Wave', 'Yes'];
    const m = mapClips(clips);
    expect(m.idle).toBe('Idle');
    expect(m.run).toBe('Running');
    expect(m.walk).toBe('Walking');
    expect(m.jump).toBe('Jump');
    expect(m.ko).toBe('Death');
    expect(m.attack_light).toBe('Punch');
    expect(m.attack_heavy).toBe('Punch'); // fallback
    expect(m.celebrate).toBe('Dance');
    expect(m.fall).toBe('Jump'); // fallback
  });

  it('guesses dinosaur-style clips and respects explicit mappings', () => {
    const clips = ['Armature|Idle', 'Armature|Run', 'Armature|Attack', 'Armature|Attack_Tail', 'Armature|HitReact', 'Armature|Death', 'Armature|Roar'];
    const m = mapClips(clips, { special: 'Armature|Roar', run: 'missing-clip' });
    expect(m.special).toBe('Armature|Roar');
    expect(m.run).toBe('Armature|Run'); // explicit pointed to a missing clip → guessed
    expect(m.walk).toBe('Armature|Run');
    expect(m.attack_light).toBe('Armature|Attack');
    expect(m.attack_heavy).toBe('Armature|Attack_Tail');
    expect(m.hit).toBe('Armature|HitReact');
    expect(m.ko).toBe('Armature|Death');
    expect(m.swim).toBe('Armature|Run');
  });
});

describe('locomotionState', () => {
  const base = { speed: 0, runThreshold: 5, grounded: true, verticalSpeed: 0 };
  it('picks idle / walk / run on the ground and jump / fall in the air', () => {
    expect(locomotionState(base)).toBe('idle');
    expect(locomotionState({ ...base, speed: 2 })).toBe('walk');
    expect(locomotionState({ ...base, speed: 8 })).toBe('run');
    expect(locomotionState({ ...base, grounded: false, verticalSpeed: 4 })).toBe('jump');
    expect(locomotionState({ ...base, grounded: false, verticalSpeed: -3 })).toBe('fall');
  });
});
