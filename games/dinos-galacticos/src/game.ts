/**
 * Dinos Galácticos — game behaviour. Story and creative direction: Mateo.
 * Every number comes from blueprint.json; this file only decides WHAT happens.
 */
import { defineGame, type Entity } from '@games-sandbox/sdk';

export default defineGame(({ blueprint, world, input, events, audio, fx, ui, onUpdate, after }) => {
  const tuning = blueprint.tuning;
  const squad = world.party;

  // Goal: refuel the ship. While any dino stands on the fuel pad, fuel rises at the pad's rate.
  const onPad = new Set<Entity>();
  let fuel = 0;
  let wasFueling = false;
  world.onZone('fuelPad', {
    enter(entity) {
      if (squad.includes(entity)) onPad.add(entity);
    },
    exit(entity) {
      onPad.delete(entity);
    },
  });
  const fuelRate = blueprint.zones.fuelPad!.params.fuelPerSecond ?? 1;

  function updateFuel(dt: number) {
    const fueling = onPad.size > 0 && fuel < 100;
    if (fueling && !wasFueling) {
      audio.play('arrive');
      if (!spinoMet) spinoArrives();
    }
    wasFueling = fueling;
    if (fueling) {
      fuel = Math.min(100, fuel + fuelRate * dt);
      if (fuel >= 100) {
        audio.play('fuelFull');
        events.emit('fuelFull');
      }
    }
    ui.meter('fuel', `⛽ Gasolina galáctica ${Math.floor(fuel)} %${fueling ? ' ⬆' : ''}`, fuel / 100, '#ff3df0');
  }

  // Rule: water slows down the dinos tagged 'slowInWater' (the Velociraptor), by the ocean's speedMultiplier.
  world.onZone('ocean', {
    enter(entity, zone) {
      if (!entity.tags.includes('slowInWater')) return;
      entity.stats.modify('speed', 'water', zone.params.speedMultiplier ?? 1);
      audio.play('splash');
      showActive();
    },
    exit(entity) {
      if (!entity.tags.includes('slowInWater')) return;
      entity.stats.unmodify('speed', 'water');
      showActive();
    },
  });

  // Story: the first time the fuel starts flowing, a Spinosaurus rises from the sea to complain.
  let spinoMet = false;
  async function spinoArrives() {
    spinoMet = true;
    const spino = world.spawn('spinosaurus', { x: tuning.spinoArrivalX ?? 11, y: 1.6, z: tuning.spinoArrivalZ ?? -8 });
    fx.burst(spino.position, '#d8f7ff', 40);
    audio.play('splash');
    spino.lookAt(world.player);
    await ui.say(spino.name, '¡Ladrones! ¡Se están robando nuestra comida!', { color: '#5fe0a8' });
    await ui.say(squad[0]!.name, '¡Solo queremos gasolina galáctica!', { color: '#c9a6ff' });
    audio.play('roar');
    fx.shake(0.5, 0.6);
    await ui.say(spino.name, '¡Es mentira!', { color: '#5fe0a8', seconds: 1.8 });
    await ui.say(spino.name, '¡Volveremos!', { color: '#5fe0a8', seconds: 1.5 });
    // It swims away and sinks.
    const leave = { x: tuning.spinoLeaveX ?? 24, y: 0, z: spino.position.z };
    onUpdate(() => {
      if (!spino.alive) return;
      const d = spino.directionTo(leave);
      spino.move(d.x, d.z, spino.stats.get('speed'));
    });
    after(tuning.spinoLeaveSeconds ?? 3, () => {
      fx.burst(spino.position, '#d8f7ff', 30);
      spino.destroy();
    });
  }

  function switchTo(member: Entity | undefined) {
    if (!member || member === world.player || !member.alive) return;
    world.setPlayer(member);
    audio.play('switch');
    showActive();
  }

  function showActive() {
    const slowed = world.player.stats.hasModifier('speed', 'water');
    ui.set('active', `${world.player.name}${slowed ? ' 💧 ¡el agua lo frena!' : ''}  ·  Q / E para cambiar`);
  }

  // Companions walk to a slot behind the active dino, jump to climb after it, and catch up if lost.
  function follow(companion: Entity, slot: number) {
    const leader = world.player;
    const back = leader.directionTo(companion);
    const target = {
      x: leader.position.x + back.x * (tuning.followDistance ?? 3) + (slot === 0 ? -1 : 1) * 1.2,
      y: leader.position.y,
      z: leader.position.z + back.z * (tuning.followDistance ?? 3),
    };
    const distance = companion.distanceTo(leader);
    if (distance > (tuning.followCatchUpDistance ?? 22)) {
      companion.setPosition({ x: target.x, y: leader.position.y + 1, z: target.z });
      return;
    }
    if (distance <= (tuning.followDistance ?? 3)) {
      companion.move(0, 0, 0);
      return;
    }
    const dir = companion.directionTo(target);
    companion.move(dir.x, dir.z, companion.stats.get('speed'));
    if (leader.position.y - companion.position.y > (tuning.followJumpHeight ?? 0.6)) {
      companion.jump(companion.stats.get('jumpForce'));
    }
  }

  onUpdate((dt) => {
    updateFuel(dt);
    if (input.pressed('switchNext')) switchTo(squad[(squad.indexOf(world.player) + 1) % squad.length]);
    if (input.pressed('switchPrev')) switchTo(squad[(squad.indexOf(world.player) + squad.length - 1) % squad.length]);
    if (input.pressed('pickTrex')) switchTo(squad[0]);
    if (input.pressed('pickRaptor')) switchTo(squad[1]);
    if (input.pressed('pickTriceratops')) switchTo(squad[2]);

    const hero = world.player;
    const dir = input.direction('move');
    hero.move(dir.x, dir.z, hero.stats.get('speed'));
    if (input.pressed('jump')) hero.jump(hero.stats.get('jumpForce'));

    squad.filter((m) => m !== hero).forEach((companion, slot) => follow(companion, slot));
  });

  ui.set('goal', '🚀 ¡La nave se quedó sin gasolina! Lleva un dino a la plataforma rosa');
  updateFuel(0);
  showActive();
});
