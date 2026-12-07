/**
 * Dinos Galácticos — game behaviour. Story and creative direction: Mateo.
 * Every number comes from blueprint.json; this file only decides WHAT happens.
 */
import { defineGame, type Entity } from '@games-sandbox/sdk';

interface Fighter {
  cooldown: number;
  /** Seconds left of the Triceratops charge. */
  charge: number;
  /** Enemies already hit by the current charge. */
  charged: Set<Entity>;
  /** Last direction it faced while moving (attacks go this way). */
  face: { x: number; z: number };
  ko: boolean;
  /** Held under water by a Spinosaurus (B8). */
  trapped: boolean;
  /** Enemies only: it fights (false while talking or after being defeated). */
  fighting: boolean;
  onDefeat?: () => void;
}

export default defineGame(({ blueprint, world, input, events, audio, fx, ui, onUpdate, after }) => {
  const tuning = blueprint.tuning;
  const num = (key: string, fallback: number) => tuning[key] ?? fallback;
  const squad = world.party;
  const HP_COLORS: Record<string, string> = { trexGalactico: '#b48cff', velociraptor: '#ff9a3c', triceratops: '#5fe0a8' };

  const fighter = (e: Entity): Fighter => {
    if (!e.data.fighter) {
      e.stats.set('hp', e.stats.get('maxHp'));
      e.data.fighter = {
        cooldown: 0, charge: 0, charged: new Set(), face: { x: 0, z: -1 }, ko: false, trapped: false, fighting: e.role !== 'enemy',
      } satisfies Fighter;
    }
    return e.data.fighter as Fighter;
  };
  const awake = () => squad.filter((m) => !fighter(m).ko && !fighter(m).trapped);
  /** Enemies that move and attack on their own. */
  const enemies = () => world.find({ role: 'enemy' }).filter((e) => fighter(e).fighting);
  /** Enemies that can still be hit (including one busy holding the Velociraptor). */
  const foes = () => world.find({ role: 'enemy' }).filter((e) => e.stats.get('hp') > 0);

  // ------------------------------------------------------------------ fuel (B4)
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
    const fueling = [...onPad].some((m) => !fighter(m).ko) && fuel < 100;
    if (fueling && !wasFueling) {
      audio.play('arrive');
      if (!spinoMet) spinoArrives();
    }
    wasFueling = fueling;
    if (fueling) {
      fuel = Math.min(100, fuel + fuelRate * dt);
      checkWaves();
      if (!grabbed && fuel >= num('grabAt', 50)) grabRaptor();
      if (fuel >= 100) {
        audio.play('fuelFull');
        events.emit('fuelFull');
        ui.toast('⛽ ¡Tanque lleno de gasolina galáctica!', 2.5);
      }
    }
    const hint = fueling ? ' ⬆' : fuel > 0 && fuel < 100 ? ' · ¡vuelve a la plataforma rosa!' : '';
    ui.meter('fuel', `⛽ Gasolina galáctica ${Math.floor(fuel)} %${hint}`, fuel / 100, '#ff3df0');
  }

  // ------------------------------------------------------------------ takeoff (B10)
  const ship = world.find('ship')[0];
  let leaving = false;
  let waitedForRaptor = false;
  let flight: { t: number; start: { x: number; y: number; z: number }; flames: number } | null = null;
  const aboard = new Set<Entity>();

  /** With a full tank, everyone boards and the ship takes off; but nobody leaves a friend behind. */
  function checkTakeoff() {
    if (leaving || fuel < 100 || !ship) return;
    if (hold) {
      if (!waitedForRaptor) {
        waitedForRaptor = true;
        void ui.say(world.player.name, '¡No nos vamos sin el Velociraptor!', { color: '#c9a2ff', seconds: 2.2 });
        ui.toast('🫧 ¡Rescata al Velociraptor para despegar!', 3);
      }
      return;
    }
    leaving = true;
    for (const foe of foes()) {
      fighter(foe).fighting = false;
      sink(foe);
    }
    for (const m of squad) {
      const f = fighter(m);
      f.ko = false;
      f.charge = 0;
      m.setPose(null);
    }
    for (const line of ['wave', 'shock', 'active']) ui.set(line, null);
    ui.set('goal', '🚀 ¡Todos a la nave! ¡Nos vamos a la Galaxia 2!');
    void ui.say(squad[0]!.name, '¡Tanque lleno! ¡Todos a la nave!', { color: '#c9a2ff', seconds: 2 });
    after(num('boardSeconds', 6), () => squad.forEach(board));
  }

  /** The door on the side of the ship that faces the dock. */
  const hatch = () => ({ x: ship!.position.x + num('hatchX', 3.2), y: ship!.position.y, z: ship!.position.z });

  function board(m: Entity) {
    if (aboard.has(m)) return;
    aboard.add(m);
    fx.burst(m.position, '#7fe9ff', 24);
    audio.play('switch');
    m.visible = false;
    if (aboard.size === squad.length) after(num('liftoffDelay', 0.8), liftOff);
  }

  /** Each dino runs to the ship's door and hops in. */
  function updateBoarding() {
    for (const m of squad) {
      if (aboard.has(m)) {
        m.setPosition({ x: ship!.position.x, y: ship!.position.y + num('riderAbove', 3), z: ship!.position.z });
        continue;
      }
      const door = hatch();
      if (Math.hypot(m.position.x - door.x, m.position.z - door.z) < num('boardDistance', 2.5)) {
        board(m);
        continue;
      }
      const d = m.directionTo(door);
      m.move(d.x, d.z, m.stats.get('speed'));
    }
  }

  function liftOff() {
    flight = { t: 0, start: { ...ship!.position }, flames: 0 };
    audio.play('takeoff');
    const below = { x: ship!.position.x, y: ship!.position.y - 1.2, z: ship!.position.z };
    fx.ring(below, '#ff9a3c', num('liftoffRing', 9), 0.9);
    fx.burst(below, '#ffd23f', 50);
    fx.shake(0.5, num('takeoffSeconds', 4.5));
    ui.toast('🚀 ¡Despegando hacia la Galaxia 2!', 3);
  }

  function updateFlight(dt: number) {
    if (!flight || !ship) return;
    flight.t += dt;
    const k = Math.min(1, flight.t / num('takeoffSeconds', 4.5));
    const ease = k * k;
    const { start } = flight;
    ship.setPosition({ x: start.x, y: start.y + num('takeoffHeight', 40) * ease, z: start.z - num('takeoffForward', 60) * ease * ease });
    flight.flames -= dt;
    if (flight.flames <= 0) {
      flight.flames = num('flameEvery', 0.08);
      const p = ship.position;
      for (const side of [-1, 1]) fx.burst({ x: p.x + side * 1.6, y: p.y - 0.2, z: p.z + 6 }, '#ff9a3c', 8);
    }
    if (k >= 1) {
      flight = null;
      events.emit('tookOff');
    }
  }

  // ------------------------------------------------------------------ water (B3)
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

  // ------------------------------------------------------------------ story: the first Spinosaurus (B5)
  let spinoMet = false;
  async function spinoArrives() {
    spinoMet = true;
    const spino = world.spawn('spinosaurus', { x: num('spinoArrivalX', 11), y: 1.6, z: num('spinoArrivalZ', -8) });
    const f = fighter(spino);
    fx.burst(spino.position, '#d8f7ff', 40);
    audio.play('splash');
    spino.lookAt(world.player);
    await ui.say(spino.name, '¡Ladrones! ¡Se están robando nuestra comida!', { color: '#5fe0a8' });
    await ui.say(squad[0]!.name, '¡Solo queremos gasolina galáctica!', { color: '#c9a6ff' });
    audio.play('roar');
    fx.shake(0.5, 0.6);
    f.onDefeat = async () => {
      await ui.say(spino.name, '¡Volveremos… con mis hermanos!', { color: '#5fe0a8', seconds: 2.2 });
      sink(spino);
    };
    await ui.say(spino.name, '¡Es mentira!', { color: '#5fe0a8', seconds: 1.8 });
    if (spino.alive && spino.stats.get('hp') > 0) {
      f.fighting = true;
      ui.toast('¡Pelea! Pulsa J (o X) para atacar', 2.5);
    }
  }

  /** A defeated Spinosaurus swims away and sinks. */
  function sink(spino: Entity) {
    const away = { x: num('spinoLeaveX', 24), y: 0, z: spino.position.z };
    onUpdate(() => {
      if (!spino.alive) return;
      const d = spino.directionTo(away);
      spino.move(d.x, d.z, spino.stats.get('speed'));
    });
    after(num('spinoLeaveSeconds', 3), () => {
      fx.burst(spino.position, '#d8f7ff', 30);
      spino.destroy();
    });
  }

  // ------------------------------------------------------------------ waves (B7)
  let wave = 0;
  function checkWaves() {
    const due = num('waveStartAt', 30) + wave * num('waveEvery', 25);
    if (wave < num('waveCount', 3) && fuel >= due) spawnWave();
  }

  function spawnWave() {
    wave++;
    const size = num('waveBaseSize', 2) + (wave - 1) * num('waveGrowth', 1);
    const cx = num('waveCenterX', 0), cz = num('waveCenterZ', 0), r = num('waveRadius', 15);
    const b = world.bounds;
    const start = Math.random() * Math.PI * 2;
    for (let i = 0; i < size; i++) {
      const a = start + (i / size) * Math.PI * 2;
      const x = Math.min(b.maxX - 2, Math.max(b.minX + 2, cx + Math.sin(a) * r));
      const z = Math.min(b.maxZ - 2, Math.max(b.minZ + 2, cz + Math.cos(a) * r));
      const spino = world.spawn('spinosaurus', { x, y: 1.6, z });
      fighter(spino).fighting = true;
      fx.burst(spino.position, '#d8f7ff', 30);
    }
    audio.play('wave');
    fx.shake(0.4, 0.8);
    ui.toast(`🌊 ¡Oleada ${wave} de ${num('waveCount', 3)}: ${size} Espinosaurios!`, 2.5);
    ui.set('wave', `🌊 Oleada ${wave} de ${num('waveCount', 3)}`);
    if (wave === 1) void ui.say('Espinosaurios', '¡Ahí están los ladrones! ¡A ellos!', { color: '#5fe0a8' });
  }

  // ------------------------------------------------------------------ the Velociraptor is dragged under (B8)
  let grabbed = false;
  let hold: { raptor: Entity; grabber: Entity; air: number } | null = null;

  function grabRaptor() {
    grabbed = true;
    const raptor = squad.find((m) => m.tags.includes('slowInWater'));
    if (!raptor) return;
    const spot = { x: num('grabX', -10), y: 0.9, z: num('grabZ', -9) };
    const grabber = world.spawn('spinosaurus', { x: spot.x - 1.8, y: 1.6, z: spot.z });
    grabber.stats.set('hp', num('grabberHp', 16));
    grabber.stats.set('maxHp', num('grabberHp', 16));
    const rf = fighter(raptor);
    rf.trapped = true;
    rf.charge = 0;
    raptor.setPose('ko');
    if (raptor === world.player) switchTo(awake()[0]);
    hold = { raptor, grabber, air: num('oxygenSeconds', 25) };
    fighter(grabber).onDefeat = () => releaseRaptor(true);
    fx.burst(spot, '#d8f7ff', 50);
    fx.shake(0.6, 0.8);
    audio.play('splash');
    audio.play('roar');
    ui.toast('😱 ¡Un Espinosaurio arrastró al Velociraptor al fondo del agua!', 3);
    void ui.say(raptor.name, '¡Ayuda! ¡No puedo respirar!', { color: '#ff9a3c', seconds: 2.2 }).then(awakenPower);
  }

  const holdSpot = () => ({ x: num('grabX', -10), y: 0.9, z: num('grabZ', -9) });

  function updateHold(dt: number) {
    if (!hold) return;
    const { raptor, grabber } = hold;
    const spot = { x: num('grabX', -10), y: 0.9, z: num('grabZ', -9) };
    raptor.setPosition(spot);
    if (grabber.alive && grabber.stats.get('hp') > 0) {
      grabber.setPosition({ x: spot.x - 1.8, y: 1.6, z: spot.z });
      grabber.lookAt(raptor);
    }
    const before = Math.ceil(hold.air);
    hold.air = Math.max(0, hold.air - dt);
    if (Math.ceil(hold.air) !== before && Math.ceil(hold.air) % 5 === 0) audio.play('bubbles');
    ui.meter('air', `🫧 Aire del Velociraptor ${Math.ceil(hold.air)} s`, hold.air / num('oxygenSeconds', 25), '#7fe9ff');
    if (hold.air <= 0) {
      hold = null;
      events.emit('raptorDrowned');
    }
  }

  function releaseRaptor(saved: boolean, by?: Entity) {
    if (!hold) return;
    const { raptor, grabber } = hold;
    hold = null;
    const rf = fighter(raptor);
    rf.trapped = false;
    raptor.setPose(null);
    raptor.setPosition({ x: num('grabX', -10) + 2, y: 2, z: num('grabZ', -9) });
    raptor.jump(raptor.stats.get('jumpForce'));
    ui.set('air', null);
    if (grabber.alive) {
      fx.burst(grabber.position, '#5fe0a8', 40);
      after(0.4, () => grabber.destroy());
    }
    if (saved) {
      events.emit('raptorSaved');
      const thanks = by ? `¡Gracias, ${by.name}!` : '¡Gracias, amigos! ¡Puedo respirar!';
      void ui.say(raptor.name, thanks, { color: '#ff9a3c', seconds: 2 });
    }
  }

  // ------------------------------------------------------------------ the Triceratops' shock wave (B9)
  const shocker = squad.find((m) => m.stats.get('shockRadius') > 0);
  let awakened = false;
  let awakening = false;
  let shockReady = 0;
  let hintLeft = 0;

  /** The Triceratops gets angry when its friend is dragged under and wakes up its power. */
  async function awakenPower() {
    if (awakening || !shocker) return;
    awakening = true;
    fx.burst({ x: shocker.position.x, y: shocker.position.y + 1, z: shocker.position.z }, '#7dffb0', 60);
    fx.ring(shocker.position, '#7dffb0', 3, 0.5);
    shocker.flash(1);
    audio.play('roar');
    events.emit('powerAwakened');
    await ui.say(shocker.name, '¡Suelta a mi amigo!', { color: '#5fe0a8', seconds: 2 });
    awakened = true;
    ui.toast(`⚡ ¡El ${shocker.name} despertó su poder! Onda de choque: K`, 3);
    showActive();
  }

  /** Shock wave around the Triceratops: hits every enemy close by and pushes the water apart. */
  function shockWave(from: Entity) {
    if (!awakened || from !== shocker || shockReady > 0 || fighter(from).ko || fighter(from).trapped) return;
    shockReady = from.stats.get('shockCooldown');
    const radius = from.stats.get('shockRadius');
    const ground = { x: from.position.x, y: from.position.y - 0.9, z: from.position.z };
    from.playAnimation('attack_heavy');
    fx.ring(ground, '#7dffb0', radius, 0.55);
    after(0.12, () => fx.ring(ground, '#d8fff0', radius * 0.7, 0.5));
    fx.shake(0.7, 0.5);
    audio.play('shock');
    world.partWater(from.position, radius * num('shockPartShare', 0.8), num('shockPartSeconds', 2.5));
    // The wave reaches the bottom of the sea: the water opens and the Velociraptor gets loose.
    if (hold && from.distanceTo(holdSpot()) <= radius + num('shockRescueReach', 2)) {
      const { grabber } = hold;
      world.partWater(holdSpot(), num('shockRescueRadius', 3.5), num('shockPartSeconds', 2.5));
      fx.burst(holdSpot(), '#d8f7ff', 60);
      grabber.stats.set('hp', 0);
      fighter(grabber).onDefeat = undefined;
      events.emit('spinoDefeated');
      releaseRaptor(true, from);
    }
    for (const foe of foes()) {
      const d = from.distanceTo(foe);
      if (d > radius || foe.stats.get('hp') <= 0) continue;
      const away = from.directionTo(foe);
      const kb = from.stats.get('shockKnockback') * (1 - (0.5 * d) / radius);
      foe.push(away.x * kb, kb * 0.45, away.z * kb, num('hitStun', 0.35) * 2);
      foe.flash(0.4);
      foe.playAnimation('hit');
      if (foe.stats.add('hp', -from.stats.get('shockDamage')) <= 0) defeatEnemy(foe);
    }
  }

  function showShock() {
    if (!awakened || !shocker) return;
    const cooldown = shocker.stats.get('shockCooldown');
    const ready = shockReady <= 0;
    ui.meter('shock', ready ? '⚡ Onda de choque ¡lista! (K)' : '⚡ Onda de choque cargando…', 1 - shockReady / cooldown, ready ? '#7dffb0' : '#3f8f6f');
  }

  /** Pressing K with a dino that has no shock wave: remind which one has it. */
  function needShocker() {
    if (!awakened || !shocker || hintLeft > 0) return;
    hintLeft = num('hintEvery', 4);
    ui.toast(`Solo el ${shocker.name} tiene la onda de choque (pulsa 3)`, 2);
  }

  /** A companion Triceratops uses the wave by itself when it would help. */
  function shouldShock(e: Entity) {
    if (!awakened || e !== shocker || shockReady > 0) return false;
    const radius = e.stats.get('shockRadius');
    if (hold && e.distanceTo(holdSpot()) <= radius + num('shockRescueReach', 2)) return true;
    return foes().filter((f) => e.distanceTo(f) <= radius).length >= num('companionShockCrowd', 2);
  }

  // ------------------------------------------------------------------ combat (B6)
  function hit(attacker: Entity, target: Entity) {
    const t = fighter(target);
    if (t.ko || target.stats.get('hp') <= 0) return;
    const hp = target.stats.add('hp', -attacker.stats.get('attackDamage'));
    const away = attacker.directionTo(target);
    const kb = attacker.stats.get('knockback');
    target.push(away.x * kb, kb * 0.35, away.z * kb, num('hitStun', 0.35));
    target.flash(0.3);
    target.playAnimation('hit');
    fx.burst({ x: target.position.x, y: target.position.y + 0.8, z: target.position.z }, target.role === 'enemy' ? '#5fe0a8' : '#ff5f8a', 18);
    audio.play('hit');
    if (hp <= 0) (target.role === 'enemy' ? defeatEnemy : knockOut)(target);
  }

  function attack(attacker: Entity) {
    const f = fighter(attacker);
    if (f.cooldown > 0 || f.ko || f.charge > 0) return;
    f.cooldown = attacker.stats.get('attackCooldown');
    if (attacker.tags.includes('charges')) {
      f.charge = attacker.stats.get('chargeSeconds');
      f.charged.clear();
      attacker.playAnimation('attack_heavy');
      audio.play('roar');
      return;
    }
    attacker.playAnimation('attack_light');
    audio.play('bite');
    for (const target of targetsOf(attacker)) {
      const d = attacker.directionTo(target);
      const facing = d.x * f.face.x + d.z * f.face.z;
      if (attacker.distanceTo(target) <= attacker.stats.get('attackRange') && facing > num('attackArc', 0.2)) hit(attacker, target);
    }
  }

  const targetsOf = (e: Entity) => (e.role === 'enemy' ? awake() : foes());

  /** Charge: the Triceratops rushes forward and hits everything it meets once. */
  function updateCharge(e: Entity, dt: number) {
    const f = fighter(e);
    if (f.charge <= 0) return false;
    f.charge -= dt;
    e.move(f.face.x, f.face.z, e.stats.get('chargeSpeed'));
    for (const target of targetsOf(e)) {
      if (!f.charged.has(target) && e.distanceTo(target) <= e.stats.get('attackRange')) {
        f.charged.add(target);
        hit(e, target);
      }
    }
    return true;
  }

  function defeatEnemy(enemy: Entity) {
    const f = fighter(enemy);
    f.fighting = false;
    events.emit('spinoDefeated');
    fx.burst(enemy.position, '#5fe0a8', 40);
    if (f.onDefeat) f.onDefeat();
    else after(0.4, () => enemy.destroy());
  }

  function knockOut(dino: Entity) {
    const f = fighter(dino);
    f.ko = true;
    f.charge = 0;
    dino.setPose('ko');
    audio.play('ko');
    if (!awake().length) {
      events.emit('squadDown');
      return;
    }
    if (dino === world.player) switchTo(awake()[0]);
    after(num('reviveSeconds', 6), () => {
      f.ko = false;
      dino.stats.set('hp', dino.stats.get('maxHp'));
      dino.setPose(null);
      dino.flash(1);
      showActive();
    });
    showActive();
  }

  /** Move toward a target and attack it when close enough. Used by enemies and by companions. */
  function fightToward(e: Entity, target: Entity) {
    const f = fighter(e);
    const d = e.directionTo(target);
    f.face = d;
    if (e.distanceTo(target) > e.stats.get('attackRange') * 0.85) {
      e.move(d.x, d.z, e.stats.get('speed'));
      if (target.position.y - e.position.y > num('followJumpHeight', 0.6)) e.jump(e.stats.get('jumpForce'));
    } else {
      e.move(0, 0, 0);
      e.lookAt(target);
      attack(e);
    }
  }

  const nearest = (from: Entity, list: Entity[], range: number) =>
    list
      .filter((x) => from.distanceTo(x) <= range)
      .sort((a, b) => from.distanceTo(a) - from.distanceTo(b))[0];

  // ------------------------------------------------------------------ squad control (B2)
  function switchTo(member: Entity | undefined) {
    if (!member || member === world.player || !member.alive || fighter(member).ko || fighter(member).trapped) return;
    world.setPlayer(member);
    audio.play('switch');
    showActive();
  }

  function showActive() {
    const slowed = world.player.stats.hasModifier('speed', 'water');
    const power = awakened && world.player === shocker ? '  ·  K onda de choque' : '';
    ui.set('active', `${world.player.name}${slowed ? ' 💧 ¡el agua lo frena!' : ''}  ·  Q / E cambiar  ·  J atacar${power}`);
  }

  function showHealth() {
    for (const m of squad) {
      const f = fighter(m);
      const label = f.trapped ? `🫧 ${m.name}: ¡atrapado!` : f.ko ? `💫 ${m.name}: desmayado` : `${m === world.player ? '▶ ' : ''}${m.name}`;
      ui.meter(`hp_${m.kind}`, label, f.ko ? 0 : m.stats.get('hp') / m.stats.get('maxHp'), HP_COLORS[m.kind]);
    }
  }

  // Companions walk to a slot behind the active dino, jump to climb after it, and catch up if lost.
  function follow(companion: Entity, slot: number) {
    const leader = world.player;
    const back = leader.directionTo(companion);
    const target = {
      x: leader.position.x + back.x * num('followDistance', 3) + (slot === 0 ? -1 : 1) * 1.2,
      y: leader.position.y,
      z: leader.position.z + back.z * num('followDistance', 3),
    };
    const distance = companion.distanceTo(leader);
    if (distance > num('followCatchUpDistance', 22)) {
      companion.setPosition({ x: target.x, y: leader.position.y + 1, z: target.z });
      return;
    }
    if (distance <= num('followDistance', 3)) {
      companion.move(0, 0, 0);
      return;
    }
    const dir = companion.directionTo(target);
    fighter(companion).face = dir;
    companion.move(dir.x, dir.z, companion.stats.get('speed'));
    if (leader.position.y - companion.position.y > num('followJumpHeight', 0.6)) {
      companion.jump(companion.stats.get('jumpForce'));
    }
  }

  // ------------------------------------------------------------------ frame
  onUpdate((dt) => {
    if (leaving) {
      updateBoarding();
      updateFlight(dt);
      showHealth();
      return;
    }
    updateFuel(dt);
    checkTakeoff();
    if (leaving) return;
    updateHold(dt);
    shockReady = Math.max(0, shockReady - dt);
    hintLeft = Math.max(0, hintLeft - dt);
    for (const e of [...squad, ...world.find({ role: 'enemy' })]) {
      const f = fighter(e);
      f.cooldown = Math.max(0, f.cooldown - dt);
    }

    if (input.pressed('switchNext')) switchTo(squad[(squad.indexOf(world.player) + 1) % squad.length]);
    if (input.pressed('switchPrev')) switchTo(squad[(squad.indexOf(world.player) + squad.length - 1) % squad.length]);
    if (input.pressed('pickTrex')) switchTo(squad[0]);
    if (input.pressed('pickRaptor')) switchTo(squad[1]);
    if (input.pressed('pickTriceratops')) switchTo(squad[2]);

    const hero = world.player;
    const hf = fighter(hero);
    if (!hf.ko && !hf.trapped && !updateCharge(hero, dt)) {
      const dir = input.direction('move');
      if (dir.x !== 0 || dir.z !== 0) hf.face = { x: dir.x, z: dir.z };
      hero.move(dir.x, dir.z, hero.stats.get('speed'));
      if (input.pressed('jump')) hero.jump(hero.stats.get('jumpForce'));
      if (input.pressed('attack')) attack(hero);
      if (input.pressed('special')) (hero === shocker ? shockWave(hero) : needShocker());
    }

    squad
      .filter((m) => m !== hero)
      .forEach((companion, slot) => {
        const f = fighter(companion);
        if (f.trapped) return;
        if (f.ko) return companion.move(0, 0, 0);
        if (updateCharge(companion, dt)) return;
        if (shouldShock(companion)) return shockWave(companion);
        const foe = nearest(companion, foes(), num('companionAggroRange', 9));
        if (foe) fightToward(companion, foe);
        else follow(companion, slot);
      });

    for (const enemy of enemies()) {
      const target = nearest(enemy, awake(), enemy.stats.get('aggroRange'));
      if (target) fightToward(enemy, target);
      else enemy.move(0, 0, 0);
    }
    showHealth();
    showShock();
  });

  ui.set('goal', '🚀 ¡La nave se quedó sin gasolina! Lleva un dino a la plataforma rosa');
  updateFuel(0);
  showHealth();
  showActive();
});
