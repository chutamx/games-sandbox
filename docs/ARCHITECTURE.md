# Arquitectura de games-sandbox

## 1. Principio central: dos capas

| | Capa 1 — Documento de Diseño | Capa 2 — Contrato de plataforma + blueprint |
|---|---|---|
| **Quién la ve** | El creador (y el agente) | Solo el agente |
| **Formato** | `design.md` en lenguaje natural | `blueprint.json` + código TS sobre `@games-sandbox/sdk` + `CLAUDE.md` |
| **Contenido** | Premisa, Personajes y poderes, Reglas, Niveles, Victoria/Derrota, Controles, Estilo visual y sonido | Entidades, stats, parámetros, escenas, zonas, controles, sonidos, metas, capacidades, comportamiento |
| **Vocabulario prohibido** | Three.js, schema, WebSocket, Rapier, JSON… | — |

Cuando el creador pide "que el agua haga más lento al velociraptor", el agente:
1. actualiza `design.md` (Capa 1);
2. traduce el cambio a la Capa 2, idealmente **solo en datos** (`zones.water.params.speedMultiplier`);
3. corre `npm run check` (y el smoke test);
4. anota el cambio en `CHANGELOG.md` en lenguaje sencillo → nueva versión.

## 2. Paquete canónico de un juego

```
games/<slug>/
├── design.md        Capa 1: GDD humano
├── blueprint.json   Capa 2: datos agnósticos del motor (validado por @games-sandbox/blueprint)
├── src/game.ts      Capa 2: comportamiento (solo usa @games-sandbox/sdk)
├── src/main.ts      Entrada estándar (en la plataforma la generará el host)
├── public/assets/   .glb · .ogg · .webp  (las rutas del blueprint son "assets/…")
├── CHANGELOG.md     Cambios en lenguaje humano, una entrada por versión
└── index.html, vite.config.ts, package.json
```

El activo duradero de cada juego es `design.md` + `blueprint.json` + `assets/`. El código TS es un
target de compilación: el de hoy es la web y el de mañana puede ser Godot.

## 3. Módulos de producto

| Módulo | Propósito | Fase |
|---|---|---|
| Catálogo | Grid de juegos propios y públicos, estado, versión, Jugar / Copiar link | 2 |
| Diseñar (Design Studio) | Conversación guiada que produce el `design.md` v1 | 3 |
| Crear (Build Pipeline) | GDD (o prompt directo → GDD borrador) → v1 jugable | 1 (local) · 3 (web) |
| Evolucionar | Chat + preview jugable → versión candidata → Publicar o Descartar | 3 |
| Editar (metadata) | Título, descripción, portada, slug, visibilidad, colaboradores. Sin recompilar | 2 |
| Versionado | Historial inmutable, preview, changelog humano, rollback en 1 clic | 1 (local) · 2 (web) |
| Jugar + Link Live | `/play/:slug` → `live_version_id`, pantalla completa, Gamepad | 2 |
| Eliminar | Soft delete (30 días) + purga de bundles, datos y salas | 2 |

## 4. Aislamiento por juego ("Game-as-a-Tenant")

### 4.1 Ejecución
- Cada versión es un **bundle estático inmutable** (Vite, `base: './'`) en object storage.
- Se ejecuta en `<iframe sandbox="allow-scripts">` **sin** `allow-same-origin`. El juego queda con
  un **origen opaco**: no puede leer cookies, `localStorage` ni el DOM de la plataforma ni de otros
  juegos, aunque todos se sirvan desde el mismo dominio de contenido (`play-usercontent.<dominio>`).
  Así no hacen falta subdominios ni certificados wildcard por juego (ADR-003).
- El juego habla con el host **solo** por `postMessage` con el protocolo de
  `packages/sdk/src/host-protocol.ts` (`gs/1`). El host valida `event.source`, agrega
  `game_id`/`user_id` y ejecuta la operación.
- Un error en el juego se captura en el SDK, muestra una pantalla de error y avisa al host (`lifecycle: error`).
- Defensa en profundidad: el lint de `npm run lint:games` rechaza `fetch`, `WebSocket`,
  `localStorage`, `eval`, importar motores directamente, `window.parent`, etc.

### 4.2 Datos
- Fase 0–2: `storage.save/load` y `storage.leaderboard` (tablas de plataforma con `game_id`).
- Fase 5: `schema.json` declarativo por juego → schema de Postgres `game_<uuid>` o LibSQL por juego,
  con migraciones y un namespace aparte para borradores.

### 4.3 Perfiles de ejecución
- **Perfil A — local** (disponible): física Rapier WASM y loop en el navegador; el backend solo guarda datos.
- **Perfil B — realtime** (Fase 6): salas `room:{game_id}:{version}:{room_code}`, tick autoritativo
  opcional a 20–30 Hz. El validador del blueprint lo rechaza hasta entonces.

## 5. Runtime SDK (`@games-sandbox/sdk`)

Referencia completa: [`docs/sdk.md`](sdk.md). Formato del blueprint: [`docs/blueprint.md`](blueprint.md).

```
defineGame(setup) ──► mountGame(game, { container, blueprint })
                        ├─ valida el blueprint (errores legibles)
                        ├─ Rapier.init(), WebGLRenderer, InputManager, Audio, UI, Storage
                        ├─ Session (por partida): Scene + GameWorld + Fx + EventBus
                        │     └─ setup(ctx) del juego registra reglas (onZone, onTouch, onUpdate…)
                        └─ loop: input → onUpdate(dt) → física 60 Hz fija → colisiones → metas → render
Estados: title → playing ⇄ paused → won | lost → (Enter/Ⓐ) nueva Session · error
```

Decisiones del SDK:
- **Superficie mínima.** Mientras menos API, mejor código genera el modelo.
- **Personajes "de juguete"**: cuerpos dinámicos con rotación bloqueada y movimiento por velocidad
  (`move`, `jump`, `push`). Así se evita que el agente tenga que razonar sobre fuerzas.
- **Las metas viven en el blueprint**: el código solo emite eventos (`events.emit('eggCollected')`) y
  el runtime los cuenta contra `goals`.
- **Todo número tunable sale del blueprint** (`stats`, `tuning`, `zones.*.params`).
- **Formas primitivas como respaldo**: un juego es jugable sin ningún asset, y los `.glb` se ajustan a la forma declarada.
- **Ganchos de depuración** (`window.__gs`) para playtests automáticos.

## 6. Modelo de datos de la plataforma

Se implementa en la Fase 2. Este es el esquema propuesto:

```
users(id, email, name, created_at)
games(id, owner_id → users, slug UNIQUE, title, description, cover_url,
      visibility: private|link|public, live_version_id → game_versions NULL,
      deleted_at NULL, created_at, updated_at)
game_collaborators(game_id, user_id, role: editor|viewer)
game_versions(id, game_id, number INT,  -- 1, 2, 3… inmutable, UNIQUE(game_id, number)
      status: draft|building|ready|failed,
      gdd_markdown, blueprint_json, blueprint_version,
      source_bundle_url, compiled_bundle_url,
      db_schema_snapshot NULL, changelog_summary,
      parent_version_id NULL, created_by, created_at)
jobs(id, game_id, kind: design|build|iterate, status, input, base_version_id,
     result_version_id NULL, worker: bridge|cloud, logs_url, created_at, finished_at)
saves(game_id, user_id, key, value JSONB, updated_at)          PK(game_id, user_id, key)
leaderboard_entries(id, game_id, version_id, user_id, name, score, created_at)
```

## 7. Orquestación de IA

- **Roles**: Game Designer (entrevista y GDD), Game Builder (blueprint + código), Playtest/Fixer
  (lee fallos de `check` y del smoke test y corrige). Sus prompts serán archivos versionados en `agents/` (Fase 1).
- **Proveedores** (`AIProviderAdapter`):
  1. **Local CLI Bridge** (Fase 3): el trabajo se delega a Claude Code o Gemini CLI en la máquina del
     creador, que ya está autenticada con su suscripción. Las suscripciones de consumidor no ofrecen una
     API OAuth para que una app de terceros consuma sus créditos, así que el puente local es la forma
     limpia de aprovecharlas.
  2. **BYOK** (Fase 4): API key propia de Anthropic o Google AI Studio, cifrada en reposo.
  3. **Créditos de plataforma** (opcional): keys del dueño de la plataforma con presupuesto por usuario.
- **Assets 3D** (`AssetProviderAdapter`, Fase 5): generación de modelos con IA desde texto o dibujo,
  con rig y animaciones automáticas normalizadas a los nombres estándar del SDK. Los modelos libres
  (CC0 / CC-BY) entran por el mismo importador, y sus créditos y licencias quedan registrados.

## 8. Decisiones de arquitectura (ADR)

### ADR-001 — El blueprint guarda datos; el código guarda comportamiento
**Contexto:** si el blueprint intentara expresar toda la lógica (máquinas de estado, reglas como
texto), sería un lenguaje de programación que el agente tendría que escribir además del TS, y los dos se desincronizarían.
**Decisión:** el blueprint contiene entidades, stats, parámetros, escenas, zonas, controles, sonidos,
capacidades y metas. El código contiene el comportamiento y lee sus números del blueprint.
**Consecuencias:** muchas iteraciones son cambios de datos (baratos, seguros, sin recompilar lógica).
La exportación a Godot migra los datos tal cual; el comportamiento lo regenera un agente.

### ADR-002 — TypeScript de punta a punta
**Decisión:** SDK, blueprint, scripts, build, plataforma (Hono o Fastify) y agentes en TypeScript, en un solo monorepo.
**Por qué:** un solo lenguaje y tipos compartidos (por ejemplo, el `host-protocol` lo importan el
juego y el host). Elixir/Phoenix se reconsidera en la Fase 6 si el realtime lo justifica.

### ADR-003 — Aislamiento con iframe de origen opaco + protocolo de mensajes
**Decisión:** `sandbox="allow-scripts"` sin `allow-same-origin`, en un dominio de contenido separado
del de la plataforma. Toda persistencia pasa por `postMessage` (`gs/1`).
**Por qué:** aislamiento real sin subdominio ni certificado por juego. **Consecuencia:** el juego no
puede usar `localStorage` (el lint ya lo prohíbe); en desarrollo, el SDK lo usa como respaldo solo cuando corre fuera de un iframe.

### ADR-004 — Versiones con número entero e inmutables
**Decisión:** `game_versions.number` = 1, 2, 3… y se muestra como "v3". No se usa semver: para el
creador "versión 3" es más claro que "1.2.0", y las versiones nunca se editan.

### ADR-005 — Los juegos solo tocan el motor a través del SDK
**Decisión:** prohibido importar `three`, `@dimforge/*` o `howler` desde `games/*/src` (lo verifica el lint).
**Por qué:** portabilidad (Godot), estabilidad del contrato y superficie de errores pequeña para el agente.
Si al SDK le falta algo, se amplía el SDK; no se esquiva.

### ADR-006 — Primero el Perfil A
**Decisión:** solo `profile: "local"` hasta la Fase 6; el validador rechaza `realtime` y `multiplayer`.
**Por qué:** costo de servidor casi nulo y cubre la mayoría de los juegos familiares; el multijugador es otra disciplina.

### ADR-007 — Local CLI Bridge antes que BYOK
**Decisión:** la primera forma de iterar desde la web (Fase 3) usa el puente local.
**Por qué:** aprovecha las suscripciones existentes, no requiere custodiar keys de terceros y
reutiliza tal cual el flujo que se valida en las Fases 0–1 (Claude Code + `CLAUDE.md` + `npm run check`).
