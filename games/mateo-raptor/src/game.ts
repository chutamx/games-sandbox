/**
 * Raptor de la Jungla — game behaviour.
 * Every number comes from blueprint.json; this file only decides WHAT happens, never HOW MUCH.
 */
import { defineGame, type PositionLike } from '@games-sandbox/sdk';

export default defineGame(({ blueprint, world, input, events, audio, fx, ui, storage, game, onUpdate }) => {
  const tuning = blueprint.tuning;
  const raptor = world.player;
  let invulnerable = 0;

  // Rule: water slows the velociraptor down (zone param speedMultiplier).
  world.onZone('water', {
    enter(entity, zone) {
      if (entity !== raptor) return;
      entity.stats.modify('speed', 'water', zone.params.speedMultiplier ?? 1);
      audio.play('splash');
      ui.set('water', '💧 ¡El agua te frena!');
    },
    exit(entity) {
      if (entity !== raptor) return;
      entity.stats.unmodify('speed', 'water');
      ui.set('water', null);
    },
  });

  // Rule: touching an egg collects it.
  world.onTouch('velociraptor', 'egg', (_raptor, egg) => {
    fx.burst(egg.position, '#fff3b0');
    egg.destroy();
    audio.play('pickup');
    events.emit('eggCollected');
  });

  // Rule: a T-Rex bite costs hearts, throws you back, and the T-Rex rests for a moment.
  world.onTouch('velociraptor', 'trex', (r, trex) => {
    if (invulnerable > 0) return;
    const hp = r.stats.add('hp', -trex.stats.get('damage'));
    const away = trex.directionTo(r);
    const knockback = trex.stats.get('knockback');
    r.push(away.x * knockback, 6, away.z * knockback, 0.4);
    invulnerable = tuning.invulnerableSeconds ?? 1.5;
    r.flash(invulnerable);
    trex.data.restUntil = game.elapsed + (tuning.trexRestSeconds ?? 1);
    fx.shake(0.6, 0.35);
    audio.play('hurt');
    if (hp <= 0) events.emit('raptorDefeated');
  });

  function updateTrex(trex: ReturnType<typeof world.find>[number]) {
    if (game.elapsed < ((trex.data.restUntil as number) ?? 0)) {
      trex.move(0, 0, 0);
      return;
    }
    const speed = trex.stats.get('speed');
    if (trex.distanceTo(raptor) < trex.stats.get('sightRange')) {
      if (!trex.data.chasing) audio.play('roar');
      trex.data.chasing = true;
      const d = trex.directionTo(raptor);
      trex.move(d.x, d.z, speed);
      return;
    }
    trex.data.chasing = false;
    let target = trex.data.wanderTo as PositionLike | undefined;
    const since = (trex.data.wanderSince as number) ?? 0;
    if (!target || trex.distanceTo(target) < 2 || game.elapsed - since > 6) {
      target = world.randomPoint(4);
      trex.data.wanderTo = target;
      trex.data.wanderSince = game.elapsed;
    }
    const d = trex.directionTo(target);
    trex.move(d.x, d.z, speed * (tuning.trexWanderSpeedFactor ?? 0.4));
  }

  function updateHud() {
    const eggs = game.goals().find((g) => g.outcome === 'win')!;
    ui.set('eggs', `🥚 ${eggs.current} / ${eggs.target}`);
    ui.set('hp', '❤️'.repeat(Math.max(0, raptor.stats.get('hp'))) || '💀');
    const left = game.timeLeft();
    if (left !== null) ui.set('time', `☀️ ${Math.ceil(left)} s`);
  }

  onUpdate((dt) => {
    invulnerable = Math.max(0, invulnerable - dt);

    const dir = input.direction('move');
    const sprint = input.held('sprint') ? (tuning.sprintMultiplier ?? 1) : 1;
    raptor.move(dir.x, dir.z, raptor.stats.get('speed') * sprint);
    if (input.pressed('jump') && raptor.jump(raptor.stats.get('jumpForce'))) audio.play('jump');

    for (const trex of world.find('trex')) updateTrex(trex);
    updateHud();
  });

  // On a win, score = time left + hearts left, saved to the leaderboard.
  game.onEnd(async ({ outcome, reason }) => {
    updateHud();
    if (outcome !== 'won') return;
    const score = Math.round((game.timeLeft() ?? 0) * 10 + raptor.stats.get('hp') * 100);
    await storage.leaderboard.submit(score);
    const best = (await storage.leaderboard.top(1))[0]?.score ?? score;
    ui.banner('¡Ganaste!', `${reason}\nPuntos: ${score} · Récord: ${best}\n\nPulsa Enter o Ⓐ para jugar otra vez`);
  });

  updateHud();
});
