# `@games-sandbox/sdk` v0.1 — Referencia

Un juego es un solo módulo:

```ts
import { defineGame } from '@games-sandbox/sdk';

export default defineGame(({ blueprint, world, input, events, audio, fx, ui, storage, game, onUpdate }) => {
  // 1. registrar reglas (onZone, onTouch, game.onEnd)
  // 2. registrar lógica por frame (onUpdate)
});
```

`setup` corre una vez por partida. Al reiniciar se crea un mundo nuevo y `setup` vuelve a correr,
así que las variables locales del `setup` son el estado de la partida.

**Convenciones:** metros, segundos, radianes. Y hacia arriba. La cámara mira hacia −Z, así que
"adelante" para el jugador es −Z (usa `input.direction()` y no lo pienses).

---

## `blueprint`
El blueprint ya validado, con todos los valores por defecto aplicados (tipo `Blueprint`). Úsalo
para leer números: `blueprint.tuning.sprintMultiplier`, `blueprint.zones.water.params`…

## `world`
| Miembro | Descripción |
|---|---|
| `player` | El personaje que controla el jugador **ahora**; la cámara lo sigue. |
| `party` | Todos los personajes jugables, en el orden de `blueprint.party` (sin escuadrón: `[player]`). |
| `setPlayer(entity \| kind)` | Pasa el control a otro miembro del escuadrón. Cuando hay más de uno, un anillo brillante marca al activo. Los demás no se mueven solos: su IA (seguir, atacar) la escribe el juego. |
| `bounds` | `{ minX, maxX, minZ, maxZ }` del suelo. |
| `spawn(kind, at)` | Crea una entidad declarada en `blueprint.entities`. |
| `find(kind \| filter?)` | Entidades vivas: `find('egg')`, `find({ role: 'enemy' })`, `find({ tag: 'boss' })`. |
| `onZone(zoneId, { enter?, exit? })` | `enter(entity, zone)` / `exit(entity, zone)`; `zone.params` trae los números del blueprint. |
| `onTouch(kindA, kindB, fn)` | `fn(a, b)` **una vez** cuando una entidad de `kindA` empieza a tocar una de `kindB` (en ese orden). |
| `randomPoint(margin?)` | Punto aleatorio sobre el suelo `{ x, y: 0, z }`. |
| `partWater(at, radius, seconds)` | Abre el agua alrededor de un punto: un hueco tranquilo de `radius` metros con una pared de espuma alrededor. Se abre rápido (0.35 s) y se cierra sola al final (0.8 s). Afecta a las zonas con `look.style: 'water'`. |

### `Entity`
| Miembro | Descripción |
|---|---|
| `id`, `kind`, `name`, `role`, `tags` | Identidad. `kind` es la clave en `blueprint.entities`; `name` es el nombre humano. |
| `stats` | `get(name)` (con multiplicadores), `snapshot()`, `getBase`, `set`, `add(name, delta)`, `modify(name, key, mult)`, `unmodify(name, key)`, `hasModifier`. |
| `data` | Objeto libre para estado del juego (cooldowns, IA…). |
| `position`, `velocity` | Copias `{ x, y, z }`. `setPosition(p)` teletransporta. |
| `grounded` | ¿Está parado sobre algo? |
| `move(dx, dz, speed)` | Velocidad horizontal hacia `(dx, dz)` × `speed`; conserva la vertical. Orienta el visual. |
| `jump(force)` | Salta si está en el suelo; devuelve `true` si saltó. |
| `push(x, y, z, stunSeconds?)` | Empuje (knockback). Durante `stunSeconds` ignora `move()`. |
| `distanceTo(e \| p)` | Distancia **horizontal**. |
| `directionTo(e \| p)` | Dirección horizontal normalizada `{ x, z }`. |
| `flash(seconds)` | Parpadeo (por ejemplo, invencibilidad tras un golpe). |
| `playAnimation(name, loop?)` | Reproduce una animación con nombre estándar (`attack_light`, `special`, `hit`, `celebrate`…). Las de un solo golpe vuelven solas a la locomoción. Devuelve `false` si el modelo no la tiene. |
| `setPose(name \| null)` | Fija una animación en bucle encima de la locomoción (por ejemplo, `swim` mientras está en el agua, `ko` al perder). `null` la quita. |
| `lookAt(e \| p)` | Gira (suave) para mirar a otra entidad o a un punto, sin moverse. |
| `visible` | Oculta o muestra el cuerpo (sigue chocando; para quitarlo usa `destroy()`). |
| `destroy()` | Elimina la entidad (se aplica al final del paso de física). |
| `alive` | `false` después de `destroy()`. |

**Animación automática.** Caminar, correr, saltar y caer se eligen solos según la velocidad y si toca
el suelo; el código solo pide las acciones (`playAnimation`). Nombres estándar: `idle`, `walk`, `run`,
`jump`, `fall`, `swim`, `attack_light`, `attack_heavy`, `special`, `hit`, `ko`, `celebrate`. Los clips
del modelo se asignan por `animations` en el blueprint, luego por nombre parecido y luego por respaldo.
Los personajes sin modelo reciben una animación procedural (rebote, estirarse al saltar, embestida al atacar).

Los multiplicadores con la misma `key` **se reemplazan** (no se acumulan): entrar dos veces al agua no
reduce la velocidad dos veces.

## `input`
| Miembro | Descripción |
|---|---|
| `direction(action)` | Dirección de movimiento en el mundo `{ x, z }`, ya relativa a la cámara, con longitud ≤ 1. Lista para `entity.move`. |
| `axis(action)` | Eje 2D crudo `{ x, y }` (y > 0 = arriba). |
| `held(action)` | Mientras está presionada. |
| `pressed(action)` | Solo en el frame en que se presionó. |

Las acciones son las claves de `blueprint.controls`. Bindings: ejes `WASD`, `Arrows`, `LeftStick`,
`RightStick`; teclas `KeyboardEvent.code` (`Space`, `KeyE`, `ShiftLeft`…); botones `PadA`, `PadB`,
`PadX`, `PadY`, `PadLB`, `PadRB`, `PadLT`, `PadRT`, `PadSelect`, `PadStart`, `PadUp/Down/Left/Right`.
Reservados por el runtime: `Enter`/`PadA`/`PadStart` empiezan o reinician y `Escape`/`PadStart` pausan.

## `events`
`on(name, fn)`, `once(name, fn)`, `emit(name, payload?)`, `count(name)`. **Cada `emit` se cuenta**:
las metas `type: "event"` del blueprint se cumplen cuando `count(event) >= count`.

## `game`
| Miembro | Descripción |
|---|---|
| `state` | `title`, `playing`, `paused`, `won`, `lost` o `error`. |
| `elapsed` | Segundos jugados en esta partida (sin pausas). |
| `goals()` | Progreso de cada meta: `{ outcome: 'win' \| 'lose', description, current, target }`. |
| `timeLeft()` | Segundos restantes del temporizador de derrota más corto, o `null`. |
| `win(reason?)`, `lose(reason?)` | Terminar a mano (normalmente no hace falta). |
| `onEnd(fn)` | `fn({ outcome, reason, elapsed })` al terminar. Llama `ui.banner()` aquí para cambiar la pantalla final. |

## `audio`
`play(soundId)` reproduce un sonido de `blueprint.sounds`: el `file` si existe y carga, si no el
`synth`. `setMuted(bool)`. Requiere la capacidad `audio`.

## `fx`
`burst(at, color?, count?)` lanza partículas. `shake(intensity?, seconds?)` sacude la cámara.
`ring(at, color?, radius?, seconds?)` dibuja un anillo de luz plano que crece desde el punto hasta `radius` metros (4 por omisión) y se desvanece en `seconds` (0.6); útil para ondas de choque y aterrizajes.

## `ui`
`set(key, text | null)` para líneas del HUD (arriba a la izquierda, en orden de creación).
`meter(key, label, value, color?)` dibuja una barra en el HUD (gasolina, oxígeno, vida), con `value` de 0 a 1.
`say(speaker, text, { seconds?, color? })` hace hablar a un personaje: un cuadro abajo con su nombre y
la frase. Las frases se encolan y la promesa se cumple al terminar, así que `await ui.say(...)`
encadena una conversación. Se pausa con el juego.
`banner(title | null, subtitle?)` para un mensaje centrado. `toast(text, seconds?)` para un mensaje breve.
Los textos que muestra el propio runtime (título, pausa, ganar/perder) salen en `game.locale` (`es`/`en`).

## `storage`
| Miembro | Requiere |
|---|---|
| `save(key, value)`, `load(key)` | `saves` |
| `leaderboard.submit(score, name?)`, `leaderboard.top(limit?)` | `leaderboard` |

Dentro de la plataforma viaja al host por `postMessage` (ver `host-protocol.ts`); en desarrollo
local usa `localStorage`. Todo es `async`.

## `after(seconds, fn)`
Ejecuta `fn` tras `seconds` de juego (se detiene en pausa). Devuelve una función para cancelarlo.
Úsalo para secuencias (aparecer, hablar, atacar) en vez de contar el tiempo a mano.

## `onUpdate(fn)`
`fn(dt)` en cada frame **solo mientras se juega**. `dt` en segundos, limitado a 1/20. La física
avanza a 60 Hz fijos después de los `onUpdate`.

---

## Ambiente (sin código)
El cielo, la luz, el agua viva, las motitas y el brillo se declaran en el blueprint (`scene.sky`,
`scene.light`, `scene.effects`, `zones.*.look.style`) y el SDK los anima solo. Un juego no necesita
código para tener un cielo espacial con planetas o un océano con olas.

**Calidad automática.** Si el equipo no llega a 28 cuadros por segundo, el runtime baja la calidad
un paso a la vez: primero la resolución en pantallas de alta densidad, luego el brillo (bloom) y
luego la resolución otra vez. `__gs.quality` dice cuántos pasos bajó. La simulación no cambia.

## Depuración y playtests: `window.__gs`
`state`, `frames`, `fps` (real, not the capped step), `quality`, `entities`, `player`, `errors`, `inspect()` (con las stats de cada entidad), `teleport(x, y, z)`,
`eventCount(name)`. Abre `?autostart` para saltar la pantalla de título.

## Lo que el SDK v0.1 todavía NO tiene (candidatos a v0.2)
Varias escenas con transición, colisión contra mapas `.glb`, proyectiles,
música de fondo con loop, diálogos, cámara orbitable. Si un cambio pedido los necesita, se anota en
`docs/experiments/` y se amplía el SDK en un commit aparte. No se esquiva importando el motor.
