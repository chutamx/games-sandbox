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
- `finish: "metal"` dibuja placas de metal con uniones, remaches y rayones (una placa ≈ 1 m, sin
  estirarse en objetos grandes); `color` tiñe el metal.
- `shape.trim` (color) añade una tira de neón en los bordes de arriba (cajas) o un aro (formas redondas). Solo visual.
- `parts` (hasta 32) son piezas **solo visuales** que acompañan a la forma: `{ primitive, size, color,
  finish, trim?, at: [x, y, z], rotation: [x, y, z] }`, con `at` relativo al centro de la entidad.
  Sirven para armar objetos ricos sin un modelo (farola = poste + foco; nave = casco + cabina + alas
  + motores). No chocan: el volumen de colisión es solo `shape`. Si la entidad tiene `model`, el
  modelo reemplaza la forma y sus partes.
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
`look.style`: `flat` (volumen translúcido, por defecto) o `water` (superficie viva: oleaje, ondas,
espuma en las crestas, destellos del sol y reflejo del cielo). Con `water` también valen `deepColor`
(color al mirar hacia abajo; por defecto, `color` oscurecido), `foamColor`, `waveHeight` (metros,
solo visual: no mueve cuerpos), `waveSpeed` (1 = mar tranquilo) y `toHorizon` (la superficie sigue
hasta el horizonte más allá del área jugable). La zona de detección no cambia.

### `SoundDef`
```json
{ "file": "assets/pickup.ogg", "synth": { "wave": "square", "freq": 660, "slideTo": 1320, "duration": 0.12 }, "volume": 0.4 }
```

### `SceneDef`
| Campo | Notas |
|---|---|
| `id`, `name?` | |
| `ground` | `{ size: [ancho, fondo], color }`, centrado en el origen, con paredes invisibles en el borde. |
| `sky` | `{ color, fog?: { near, far }, style?, horizon?, stars?, nebula?, planets? }`. Ver abajo. |
| `light` | Iluminación con ambiente. Por defecto, día soleado. Ver abajo. |
| `effects` | `{ bloom?, motes?, vignette? }`: atmósfera de pantalla. Por defecto, ninguna. |
| `map?` | `.glb` decorativo (en v0.1 no colisiona). |
| `playerSpawn` | `[x, y, z]` |
| `placements` | `[{ entity, at, rotationY?, scale? }]` para colocar cosas a mano. |
| `scatter` | `[{ entity, count, area?: { min: [x, z], max: [x, z] }, seed }]`: aleatorio y reproducible. |
| `zones` | `[{ zone, at, size }]`: cajas que usan un `ZoneDef`. |
| `life` | Criaturas de ambiente. Ver abajo. |

**Vida (`life`).** Criaturas de ambiente, puro decorado (no chocan ni generan eventos):
`[{ type: "jumpingFish", zone, count, color, size, every }]`: peces que saltan del agua de una zona
colocada en la escena, cada `every` segundos en promedio, salpicando y sin atravesar plataformas.

**Cielo (`sky`).** `style: "plain"` es un solo color (con `horizon`, un degradado). `style: "space"`
es el espacio exterior: degradado de `horizon` a `color`, `stars` (cantidad, titilan), `nebula`
(`{ colors: [1 a 3 colores], strength: 0..1 }`) y `planets` (hasta 8): `{ color, size, azimuth,
elevation, rings?, glow? }`. `size` es el diámetro aparente en radianes (0.2 ≈ una luna grande);
`azimuth` gira alrededor de Y desde -Z ("al frente" de la cámara por defecto) y `elevation` es la altura sobre el
horizonte. `rings` es el color de los anillos. La niebla toma el color de `horizon` si existe.

**Luz (`light`).** `{ sky, ground, ambient, sun, sunIntensity, sunAzimuth, sunElevation }`: la luz que
llega del cielo y rebota del suelo, su fuerza, y la luz principal (sol, estrella o lámpara gigante)
con su color, fuerza y dirección. Los planetas y el agua usan la misma dirección del sol.

**Efectos (`effects`).** `bloom: { strength 0..3, radius 0..1, threshold 0..1 }` hace que lo brillante
(acabado `glow`, piel `galaxy`, destellos) derrame luz alrededor; con `threshold` más bajo brillan más
cosas. `motes: { count, color, size, height: [min, max] }` son motitas brillantes que flotan (polvo,
esporas, plancton, chispas). `vignette` (0..1) oscurece las esquinas.
Un exportador a otro motor traduce cada intención a su propio cielo, agua y posproceso.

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
