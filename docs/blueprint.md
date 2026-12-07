# Blueprint v0.1 — Formato

El blueprint (`games/<slug>/blueprint.json`) es la descripción **de datos** de un juego, agnóstica
del motor. La fuente de verdad es el esquema Zod de `packages/blueprint/src/schema.ts`; para tener
autocompletado en el editor, `blueprint.schema.json` se regenera con `npm run schema`.

Valida siempre con `npm run validate`. Los errores incluyen la ruta exacta y qué valores son válidos.

## Reglas generales
- Los objetos son **estrictos**: una clave mal escrita (`distnace`) es un error, no se ignora.
- Unidades: metros, segundos, radianes. Colores `#rrggbb`. Ids: `camelCase` o `snake_case` empezando por letra.
- Rutas de assets: `assets/…` con extensión `.glb/.gltf` (modelos) u `.ogg/.mp3/.wav` (audio). Los archivos van en `public/assets/`.
- **Nada específico de un motor** (nada de nombres de Three.js o Rapier).

## Campos de nivel superior
| Campo | Tipo | Notas |
|---|---|---|
| `blueprintVersion` | `"0.1"` | Obligatorio. |
| `game` | `{ slug, title, locale? }` | `slug` en kebab-case e igual al nombre de la carpeta. `locale`: `es` o `en`. |
| `profile` | `"local"` | `realtime` llega en la Fase 6. |
| `capabilities` | `physics3d`, `audio`, `gamepad`, `saves`, `leaderboard` | Se validan contra el uso: sonidos sin `audio` es un error. |
| `controls` | `{ acción: [bindings] }` | Ver bindings en [sdk.md](sdk.md#input). |
| `camera` | `{ mode, distance, height, fov }` | `mode`: `follow`, `top-down` o `fixed`. |
| `tuning` | `{ nombre: número }` | Números globales del juego. Reservado: `gravity` (por defecto −20). |
| `party` | `[id, …]` (opcional) | Escuadrón de personajes jugables. Todos deben tener `role: "player"`; el primero empieza activo y los demás aparecen en V detrás de `playerSpawn`. |
| `entities` | `{ id: EntityDef }` | Sin `party`: exactamente una con `role: "player"`. Con `party`: todas las `player` deben estar en él. |
| `zones` | `{ id: ZoneDef }` | Tipos de zona (agua, lava, hielo…). |
| `sounds` | `{ id: SoundDef }` | Cada uno necesita `file`, `synth` o ambos. |
| `scenes` | `SceneDef[]` | v0.1 usa la primera escena. |
| `goals` | `{ win: GoalDef[], lose?: GoalDef[] }` | Gana o pierde con **cualquiera** de las metas de su lista. |

### `EntityDef`
```jsonc
{
  "name": "T-Rex",                  // nombre humano (como en design.md)
  "role": "enemy",                  // player | enemy | collectible | prop | npc
  "model": "assets/trex.glb",       // opcional; si falta (o mientras carga) se dibuja la forma
  "modelTransform": { "scale": 1, "rotationY": 0, "offsetY": 0 },  // opcional; ajusta el modelo a la forma
  "animations": { "attack_light": "Bite", "run": "Gallop" },      // opcional; nombre estándar → clip del modelo
  "shape": { "primitive": "capsule", "size": [2.2, 3.6, 2.2], "color": "#3f6b35", "finish": "matte" },
  "physics": { "body": "dynamic", "mass": 50 },  // dynamic | kinematic | static | sensor
  "stats": { "speed": 6.5, "damage": 1 },        // números libres que lee el código
  "tags": ["boss"]
}
```
- `shape.finish` describe la superficie por intención: `matte` (normal, por defecto), `glow` (emite
  luz propia: neón, energía) o `galaxy` (cielo estrellado y nebulosa vivos dentro del cuerpo, con
  borde brillante; `color` tiñe la nebulosa). Un exportador a otro motor traduce cada intención a su propio material.
- `shape` es a la vez el **visual de respaldo** y el **volumen de colisión**. `size` = ancho, alto, fondo
  (en la esfera, x es el diámetro de colisión y el visual se deforma con los tres valores: sirve para un huevo).
- El modelo se escala para que su altura coincida con `shape.size[1]` (× `modelTransform.scale`).
  `rotationY` (radianes, como en `placements`) gira el modelo para que su frente mire a +Z; `offsetY` (metros) lo sube o baja.
- `animations` mapea los **nombres estándar** (`idle`, `walk`, `run`, `jump`, `fall`, `swim`,
  `attack_light`, `attack_heavy`, `special`, `hit`, `ko`, `celebrate`) a los clips del archivo. Lo que
  no se mapea se busca por nombre parecido. Así un modelo generado con IA o de otra fuente se enchufa
  sin tocar código, y otro motor puede leer el mismo mapa.
- Personajes (`player`, `enemy`, `npc`) sin modelo reciben ojos para que se vea hacia dónde miran.
- `collectible` flota y gira solo. Lo normal es que use `"body": "sensor"`.

### `ZoneDef`
```json
{ "name": "Agua", "look": { "color": "#2f80ed", "opacity": 0.55 }, "params": { "speedMultiplier": 0.5 } }
```

### `SoundDef`
```json
{ "file": "assets/pickup.ogg", "synth": { "wave": "square", "freq": 660, "slideTo": 1320, "duration": 0.12 }, "volume": 0.4 }
```

### `SceneDef`
| Campo | Notas |
|---|---|
| `id`, `name?` | |
| `ground` | `{ size: [ancho, fondo], color }`, centrado en el origen, con paredes invisibles en el borde. |
| `sky` | `{ color, fog?: { near, far } }` |
| `map?` | `.glb` decorativo (en v0.1 no colisiona). |
| `playerSpawn` | `[x, y, z]` |
| `placements` | `[{ entity, at, rotationY?, scale? }]` para colocar cosas a mano. |
| `scatter` | `[{ entity, count, area?: { min: [x, z], max: [x, z] }, seed }]`: aleatorio y reproducible. |
| `zones` | `[{ zone, at, size }]`: cajas que usan un `ZoneDef`. |

### `GoalDef`
```jsonc
{ "type": "event", "event": "eggCollected", "count": 10, "description": "Recuperaste 10 huevos." }
{ "type": "timer", "seconds": 150, "description": "Se acabó el tiempo." }
```
`description` se muestra al creador y al jugador: escríbela en el idioma del juego.
Un `timer` en `lose` es un límite de tiempo; en `win` significa "sobrevive N segundos".

## ¿Dato o código?
| El creador pide… | Cambio |
|---|---|
| "más rápido", "más vida", "más huevos", "más tiempo" | Blueprint (`stats`, `scatter.count`, `goals`) |
| "el agua frena más" / "el hielo resbala" (zona nueva) | Blueprint (`zones`, `scenes[].zones`) + un `onZone` si la regla es nueva |
| "un enemigo nuevo igual pero más grande" | Blueprint (entidad nueva) + reutilizar la IA existente |
| "que el T-Rex ahora lance rocas" | Código (comportamiento nuevo) + datos para sus números |
