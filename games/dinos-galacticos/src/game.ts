/**
 * Dinos Galácticos — game behaviour. Story and creative direction: Mateo.
 * Every number comes from blueprint.json; this file only decides WHAT happens.
 */
import { defineGame } from '@games-sandbox/sdk';

export default defineGame(({ world, input, events, audio, ui, onUpdate }) => {
  const hero = world.player;

  // Goal: reach the gas pump of the space station.
  world.onTouch('trexGalactico', 'pump', () => {
    audio.play('arrive');
    events.emit('reachedStation');
  });

  onUpdate(() => {
    const dir = input.direction('move');
    hero.move(dir.x, dir.z, hero.stats.get('speed'));
    if (input.pressed('jump')) hero.jump(hero.stats.get('jumpForce'));
  });

  ui.set('goal', '⛽ Llega a la gasolinera espacial');
});
