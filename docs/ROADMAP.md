# Roadmap de games-sandbox

> Cada fase tiene un **objetivo**, **entregables**, un **criterio de salida** verificable y lo que queda
> **fuera de alcance**. No se empieza una fase sin cerrar el criterio de salida de la anterior: cada
> una se apoya en lo que la previa demostró.
>
> Estado: ✅ hecho · 🟡 en curso · ⬜ pendiente

| Fase | Nombre | Pregunta que responde | Estado |
|---|---|---|---|
| 0 | Fundaciones: contrato SDK + blueprint | ¿Un agente puede construir e **iterar** juegos sobre nuestro contrato? | 🟡 |
| 1 | Kit local del agente (`gs` CLI) | ¿Podemos crear juegos nuevos de cero solo conversando, con versiones y playtests? | ⬜ |
| 2 | Control Plane MVP | ¿Se puede jugar, versionar y compartir un juego por URL? | ⬜ |
| 3 | Local CLI Bridge + Evolucionar | ¿Se puede iterar un juego desde la web usando la suscripción local? | ⬜ |
| 4 | Multiusuario + BYOK | ¿Puede otra persona sin terminal crear su juego con su propia key? | ⬜ |
| 5 | Datos por juego, assets con IA + consola | ¿Personajes únicos generados para cada juego, persistencia rica y catálogo jugable desde la TV? | ⬜ |
| 6 | Perfil B: multijugador realtime | ¿Varios jugadores en la misma sala, aislada por juego? | ⬜ |
| 7 | Exportación a Godot 4 | ¿Un juego exitoso puede salir de la web sin reescribirse desde cero? | ⬜ |

---

## Fase 0 — Fundaciones: contrato SDK + blueprint 🟡

**Objetivo:** validar lo más arriesgado y novedoso antes de construir plataforma: que un agente,
con un contrato pequeño y estable, produce juegos que compilan y que se pueden iterar con cambios
en lenguaje natural, la mayoría como cambios de datos.

**Entregables**
- ✅ Monorepo TypeScript (npm workspaces): `packages/blueprint`, `packages/sdk`, `games/*`.
- ✅ `@games-sandbox/blueprint` v0.1: esquema Zod estricto, validación con errores legibles por
  agentes (con ruta: `scenes[0].placements[6].entity: unknown entity 'rok'`), exportación a JSON Schema.
- ✅ `@games-sandbox/sdk` v0.1 (Three.js + Rapier3D + Howler + Gamepad API) con API mínima:
  `world`, `input`, `events`, `audio`, `fx`, `ui`, `storage`, `game`, `onUpdate`.
- ✅ Metas de victoria/derrota declaradas en el blueprint (eventos contados y temporizadores).
- ✅ Protocolo host↔juego (`postMessage`) definido para el iframe aislado; `localStorage` como respaldo en desarrollo.
- ✅ Juego de referencia **Raptor de la Jungla** (`games/mateo-raptor`) con `design.md`, `blueprint.json`, `src/game.ts`, `CHANGELOG.md`.
- ✅ Pipeline de verificación `npm run check`: validar blueprints → lint de APIs prohibidas → typecheck → tests → build.
- ✅ Smoke test en navegador headless (`npm run smoke`) con ganchos de depuración (`window.__gs.inspect/teleport/eventCount`).
- ✅ `CLAUDE.md` = System Context de la Capa 2.
- 🟡 **Pista de arte en paralelo (A1–A6)**: animaciones de personajes, cielo espacial, océano vivo,
  escenografía densa, brillo y atmósfera, y modelos 3D reales (CC0). Se intercala con las
  iteraciones de mecánicas: la forma de colisión y el modelo visual están separados, así que avanzan sin pisarse.
- 🟡 **Experimento de 10 iteraciones automatizado** a partir del GDD real de Mateo (*Dinos Galácticos*),
  con 2 hitos de validación humana, registrado en
  [`docs/experiments/fase-0-iteraciones.md`](experiments/fase-0-iteraciones.md).

**Criterio de salida**
- De las 10 peticiones del GDD de Mateo: **≥ 8 pasan `npm run check` al primer intento** (una vez
  ampliado el SDK cuando haga falta) y en **10/10** el `design.md` queda sincronizado.
- Cada hueco del SDK detectado queda resuelto o priorizado para la Fase 1.
- **Hitos H1 y H2 con Mateo**: mueve a los 3 dinos y ve los colores galácticos; juega el Nivel 1 completo.
- Se mide también qué porcentaje de cambios fue solo de datos. En un juego que arranca de cero se
  espera que sea bajo al principio; la señal importante es que vaya subiendo.

**Fuera de alcance:** servidor, base de datos, autenticación, UI web de plataforma, multijugador.

---

## Fase 1 — Kit local del agente (`gs` CLI) ⬜

**Objetivo:** que crear e iterar juegos en local sea repetible y seguro: plantilla, versiones
inmutables, changelog humano, playtests automáticos y un SDK más completo según lo aprendido.

**Entregables**
- `gs new <slug>`: crea un juego desde una plantilla (`templates/basic-3d`).
- **Versionado local inmutable**: `gs snapshot` guarda en `.gs/versions/<n>/` el `design.md`, el
  `blueprint.json`, el código fuente, el bundle y la entrada de changelog. `gs list`, `gs rollback <n>`, `gs diff <a> <b>`.
- **Prompts de agentes versionados** en `agents/`: `designer.md` (entrevista para el GDD: objetivo,
  controles, progresión, dificultad), `builder.md` y `fixer.md` (lee los fallos de check o smoke y corrige).
- **Playtests por juego** (`games/<slug>/playtest.ts`) usando `inspect/teleport/eventCount`: "se
  puede ganar", "se puede perder", "el agua frena".
- **Presupuesto de rendimiento** en el smoke test: fps mínimo, número de entidades y tamaño del bundle.
- **Bundle**: separar `three` y `rapier` en un chunk compartido y cacheable entre juegos; Rapier sin
  `-compat` (wasm aparte). Meta: < 300 KB gzip de código propio por juego (hoy el bundle es ~1.9 MB gzip todo junto).
- **Live tuning**: cambiar el blueprint en desarrollo y ver el efecto sin recargar la página.
- **SDK v0.2** según los huecos de la Fase 0. Candidatos: animaciones de `.glb`, varias escenas con
  transición, proyectiles y spawners, diálogos de NPC, música de fondo, colisión con mapas `.glb`.
- **Blueprint v0.2** con migrador automático `0.1 → 0.2`.

**Criterio de salida:** crear de cero, solo conversando, **3 juegos de géneros distintos** (por
ejemplo plataformas, recolección y arena), cada uno jugable en < 30 min y con playtests verdes.

**Fuera de alcance:** cualquier cosa que requiera servidor.

---

## Fase 2 — Control Plane MVP ⬜

**Objetivo:** que los juegos vivan en una URL: catálogo, versiones, publicar Live, rollback y el
host aislado que implementa el `host-protocol`. La IA sigue corriendo en local.

**Entregables**
- `apps/platform`: API en TypeScript (Hono o Fastify) + PostgreSQL (Drizzle) + auth (OAuth de Google o magic link).
- **Modelo de datos** (ver [ARCHITECTURE.md §6](ARCHITECTURE.md#6-modelo-de-datos-de-la-plataforma)):
  `users`, `games`, `game_versions` (inmutables), `game_collaborators`, `saves`, `leaderboard_entries`, `jobs`.
- `gs publish`: build local → sube a object storage (R2/S3) el bundle compilado, el código fuente, el
  blueprint y el design → crea `GameVersion` en estado `ready`.
- **Host de juego** `/play/:slug`: página que monta el bundle en
  `<iframe sandbox="allow-scripts">` (origen opaco) servido desde un dominio separado
  (`play-usercontent.<dominio>`), CSP estricta, e implementa `storage` agregando `game_id`/`user_id`.
- **Módulos web**: Catálogo (grid, estado Borrador/Live, versión, Jugar, Copiar link), Editar
  (título, descripción, portada, slug, visibilidad), Versionado (lista, preview de cualquier versión,
  changelog, Publicar como Live, Rollback en 1 clic), Eliminar (papelera de 30 días + job de purga).
- Pantalla completa y Gamepad en `/play`.

**Criterio de salida:** Mateo juega su juego desde otra computadora vía URL; se publica una
versión nueva y se revierte en 1 clic; el ranking persiste en Postgres a través del host.

**Fuera de alcance:** iterar desde la web, multiusuario abierto, BYOK.

---

## Fase 3 — Local CLI Bridge + Evolucionar ⬜

**Objetivo:** iterar desde la web sin abrir una terminal, usando como worker de IA la sesión
local ya autenticada (Claude Code / Gemini CLI).

**Entregables**
- **Bridge** (`gs bridge`): daemon local con WebSocket autenticado (token por dispositivo) que recibe
  jobs `design | build | iterate`, ejecuta el agente en modo headless sobre un worktree del juego,
  corre `npm run check` + playtests y sube la **versión candidata**.
- **Cola de jobs** en la plataforma (`queued → running → succeeded | failed`) con logs en streaming.
- **Evolucionar**: chat a un lado y preview jugable de la versión candidata al otro; changelog
  humano; botones **Publicar como Live** y **Descartar**.
- **Design Studio**: conversación guiada con vista en vivo del `design.md`; "Aprobar" dispara el build de la v1.
- **Crear por prompt directo**: genera primero un GDD borrador y luego construye.

**Criterio de salida:** "pido un cambio en la web → lo juego en preview" en **< 3 min** de punta a
punta, sin terminal, en 5 iteraciones seguidas.

---

## Fase 4 — Multiusuario + BYOK ⬜

**Objetivo:** abrir la plataforma a otras personas sin conocimientos técnicos.

**Entregables**
- **AIProviderAdapter** (Anthropic, Google) con modelo configurable por rol (Designer / Builder / Fixer).
- **BYOK**: keys cifradas en reposo con envelope encryption (KMS). Nunca se registran en logs ni se devuelven al cliente.
- **Workers de build en servidor**: contenedores efímeros (Fly Machines o similar) que ejecutan el
  agente con la key del usuario y el mismo pipeline `check` + playtests que en local.
- Colaboradores, visibilidad (privado / con enlace / público), límites y cuotas por usuario,
  **créditos de plataforma** opcionales con presupuesto mensual.
- Rate limiting, auditoría y escaneo estático del bundle antes de publicar.

**Criterio de salida:** una persona sin terminal crea, itera y comparte un juego usando su propia API key.

---

## Fase 5 — Datos por juego, assets con IA + experiencia consola ⬜

**Entregables**
- ⭐ **Estudio de assets con IA (función central del sandbox):** el creador describe un personaje,
  objeto o escenario ("un T-Rex con constelaciones en la piel") o sube un dibujo, y la plataforma
  genera el modelo 3D, lo **riggea y anima** con los nombres estándar del SDK (`idle`, `run`,
  `jump`, `attack_light`, `attack_heavy`, `special`, `swim`, `hit`, `ko`), lo optimiza y lo deja
  en una galería para aprobar o pedir variaciones. `AssetProviderAdapter` con proveedores
  intercambiables (Meshy, Tripo, Rodin…) y BYOK, igual que los modelos de texto. Los assets quedan
  versionados por juego. Se prototipa antes en local con `gs asset generate` (Fase 1).
- Importador de assets: FBX/OBJ/glTF → `.glb` optimizado (Draco/Meshopt), con créditos y licencia
  registrados por archivo (`CREDITS.md`).
- `schema.json` declarativo por juego (colecciones tipadas: inventario, partidas, objetos del mundo)
  → `storage.db` en el SDK. Aislamiento por schema de Postgres `game_<uuid>` o LibSQL por juego, con credenciales acotadas.
- **Migraciones** generadas al cambiar el esquema; namespace separado para borradores, de modo que una
  versión en pruebas nunca corrompe los datos de la Live.
- **Big Picture**: catálogo navegable 100 % con control, pantalla completa, perfiles de jugador (familia).
- **Assets**: subida de `.glb/.ogg/.webp`, biblioteca compartida y curada, validación de tamaños.

**Criterio de salida:** un juego con inventario persistente que sobrevive a 3 versiones con
cambios de esquema; el catálogo se usa desde la TV solo con control.

---

## Fase 6 — Perfil B: multijugador realtime ⬜

**Entregables**
- Blueprint con `profile: "realtime"` y la capacidad `multiplayer` habilitados (hoy el validador los rechaza a propósito).
- Servidor de salas (Colyseus o Cloudflare Durable Objects) con namespace
  `room:{game_id}:{version}:{room_code}`; un proceso ligero por sala, aislado por juego.
- SDK `net`: unirse/crear sala por código, presencia, sincronización de estado y eventos;
  tick autoritativo opcional a 20–30 Hz con Rapier del lado del servidor.

**Criterio de salida:** de 2 a 4 jugadores en la misma sala desde dispositivos distintos, con
latencia aceptable, y una sala que falla no afecta a otras.

---

## Fase 7 — Exportación a Godot 4 ⬜

**Entregables**
- **Runtime GDScript equivalente al SDK** (misma forma de API: `world`, `input`, `events`, `audio`…).
- **Exportador**: blueprint → escenas `.tscn` y recursos; los assets `.glb/.ogg` se copian tal cual.
  El comportamiento lo **regenera un agente** en GDScript a partir de `design.md` + blueprint, con el
  TypeScript como referencia. No es un transpilador automático: ver ADR-001.
- Playtests equivalentes en ambos targets para comprobar que se comportan igual.

**Criterio de salida:** Raptor de la Jungla corre exportado desde Godot 4 a escritorio con las
mismas reglas y los mismos números.

---

## Principios transversales (aplican a todas las fases)
1. **Capa 1 primero**: todo cambio actualiza `design.md` antes que el blueprint o el código.
2. **Datos antes que código**: si un cambio se puede expresar en el blueprint, se expresa ahí.
3. **Nada se publica sin `check` verde** (y desde la Fase 1, sin playtests verdes).
4. **Versiones inmutables**: nunca se edita una versión publicada; se crea otra.
5. **El juego nunca toca la red ni la plataforma directamente**: solo a través del SDK y el host.
