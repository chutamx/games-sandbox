# games-sandbox — System Context (Capa 2)

Este repo es una plataforma para crear videojuegos 3D web **conversando**. Tú eres el agente que
convierte lo que pide el creador en juegos jugables. El creador piensa en historia, reglas y
diversión, nunca en tecnología.

Lee antes de tocar un juego: [docs/sdk.md](docs/sdk.md) · [docs/blueprint.md](docs/blueprint.md) ·
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/ROADMAP.md](docs/ROADMAP.md)

## Las dos capas
- **Capa 1, `games/<slug>/design.md`**: el documento que lee el creador. Lenguaje natural, sin
  tecnicismos (nunca "Three.js", "blueprint", "JSON", "schema", "física", "collider", "SDK").
  Bloques: Premisa · Personajes y poderes · Reglas de juego · Niveles y escenas · Victoria y derrota · Controles · Estilo visual y sonido.
- **Capa 2, la tuya**: `blueprint.json` (datos) + `src/game.ts` (comportamiento sobre `@games-sandbox/sdk`).

## Flujo obligatorio para cada cambio que pide el creador
1. **Actualiza `design.md` primero** para que describa el juego tal como quedará.
2. **Decide dato o código.** Si el cambio cabe en el blueprint (`stats`, `tuning`, `zones.*.params`,
   `scatter`, `goals`, `sounds`…), hazlo **solo** ahí. Toca código solo para comportamiento nuevo.
3. Si tocas código, **todo número nuevo va al blueprint** y el código lo lee desde ahí. No dejes números mágicos en `game.ts`.
4. Corre **`npm run check`** hasta que pase. Si cambiaste algo jugable, corre también
   `npm run smoke` (en un sandbox en la nube: `CHROMIUM_PATH=/opt/pw-browsers/chromium npm run smoke`).
5. Agrega una entrada a `games/<slug>/CHANGELOG.md` **en lenguaje del creador** ("Ahora el agua te
   frena todavía más"), con número de versión entero (v2, v3…).
6. Resume al creador qué cambió, en sus palabras, sin tecnicismos.

## Reglas para el código de un juego (`games/*/src`)
- Usa **solo** `@games-sandbox/sdk` (y tipos de `@games-sandbox/blueprint`). Prohibido importar
  `three`, `@dimforge/*` o `howler`, y prohibido `fetch`, `WebSocket`, `localStorage`, `eval`, `window.parent`.
  `npm run lint:games` lo verifica.
- Persistencia solo con `storage` (declara `saves` o `leaderboard` en `capabilities`).
- Las metas de ganar o perder se declaran en `blueprint.goals`; el código solo hace `events.emit(...)`.
- `src/main.ts` es plantilla: no pongas lógica ahí.
- Si el SDK no alcanza para lo que se pide, **no lo esquives**. Anota la necesidad en el registro de
  experimentos (`docs/experiments/`) y amplía `packages/sdk` en un commit separado, con tests y
  actualizando `docs/sdk.md`.

## Cambios al contrato (SDK o blueprint)
- El blueprint debe seguir siendo **agnóstico del motor** (un exportador a Godot debe poder leerlo).
- Cualquier cambio al esquema: actualiza `docs/blueprint.md`, corre `npm run schema` y agrega tests en `packages/blueprint/test`.
- Errores de validación: claros, con ruta, y diciendo qué valores son válidos (los leen agentes).

## Comandos
| Comando | Qué hace |
|---|---|
| `npm run dev` | Sirve el juego de referencia con recarga en caliente |
| `npm run check` | validar blueprints → lint de juegos → typecheck → tests → build |
| `npm run smoke [-- <slug>]` | Playtest headless: arranca, mueve al jugador, falla ante errores, guarda captura en `screenshots/` |
| `npm run validate [-- <ruta>]` | Solo valida blueprints |
| `npm run schema` | Regenera `packages/blueprint/blueprint.schema.json` |
| `npm run dev:portal` | Sirve la consola (`apps/portal`: portada con la colección) con recarga en caliente |
| `npm run deploy [-- --branch <rama>] [--dry-run]` | `check` → arma `dist/site` (consola + juegos) → Cloudflare Pages. Sin `--branch` publica a producción (`main`); con `--branch` es una vista previa. Publicar es hacia afuera: solo cuando el creador lo pida |

## Crear un juego nuevo (hasta que exista `gs new` en la Fase 1)
Copia `games/mateo-raptor` a `games/<slug>`, cambia `name` en `package.json`, `game.slug` en el
blueprint y el `<title>`; reescribe `design.md`, `blueprint.json`, `src/game.ts` y `CHANGELOG.md`;
corre `npm install` y `npm run check`.
