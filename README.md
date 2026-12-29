# games-sandbox

Plataforma para **diseñar videojuegos 3D web conversando**: el creador habla de historia, reglas y
diversión; un agente mantiene sincronizados el documento de diseño humano y el juego ejecutable.

> Estado: **Fase 0**, contrato SDK + blueprint y un juego de referencia jugable. Ver [docs/ROADMAP.md](docs/ROADMAP.md).

## Inicio rápido
Requiere Node 22 (`.nvmrc`): `nvm use` en la carpeta del repo.
```bash
npm install
npm run dev          # abre Raptor de la Jungla en http://localhost:5173
npm run dev:portal   # la consola (portada con la colección) en modo desarrollo
npm run check        # validar → lint → typecheck → tests → build
npm run smoke        # playtest headless (necesita Chromium de Playwright)
npm run deploy       # check → arma dist/site (consola + juegos) → Cloudflare Pages (games-sandbox.chuta.mx)
npm run deploy -- --branch mi-rama   # vista previa en https://mi-rama.games-sandbox-d6q.pages.dev
npm run deploy -- --dry-run          # igual, pero sin subir nada
```
Controles: WASD/flechas o stick izquierdo para moverse · Espacio/Ⓐ para saltar · Shift/RB para sprint · Esc/Start para pausar.

## Estructura
```
packages/
  blueprint/   @games-sandbox/blueprint: formato de datos del juego (Zod → validación + JSON Schema)
  sdk/         @games-sandbox/sdk: runtime (Three.js + Rapier3D + Howler + Gamepad) tras una API mínima
games/
  mateo-raptor/      juego de referencia: design.md (Capa 1) · blueprint.json + src/ (Capa 2)
  dinos-galacticos/  el juego de Mateo (experimento de la Fase 0)
apps/
  portal/      la consola: portada del sitio con saludo, colección y "Crear nuevo juego" (pronto)
scripts/       validate-blueprints · check-game-sources (APIs prohibidas) · smoke-test · deploy
docs/          ROADMAP · ARCHITECTURE (+ ADRs) · sdk · blueprint · experiments/
CLAUDE.md      System Context del agente (Capa 2)
```

## Documentación
- [Roadmap por fases](docs/ROADMAP.md)
- [Arquitectura y decisiones (ADR)](docs/ARCHITECTURE.md)
- [Referencia del SDK](docs/sdk.md)
- [Formato del blueprint](docs/blueprint.md)

## Licencia
[MIT](LICENSE)
