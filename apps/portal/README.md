# Consola (portal)

La portada del sitio publicado: una consola portátil roja (los rojos de la Pokédex) con una pantalla táctil grande. Muestra
el saludo al jugador, la **Colección** y el botón **Crear nuevo juego** (visible, todavía deshabilitado).

- **Los juegos salen solos de `games/*`**: el título viene de `blueprint.json` (`game.title`) y la
  premisa y los controles de `design.md` (secciones `## Premisa` y `## Controles`). Un juego nuevo
  aparece en la colección sin tocar el portal.
- **Portadas**: `src/covers/<slug>.png`, 160×100 px, a partir de una captura del juego sin el HUD.
  Se muestran pixeladas a propósito. Si falta, se usa el dino de la consola.
- **Color de la consola**: rojo por defecto; azul, verde, amarillo y morado se eligen en Inicio y se
  recuerdan en ese dispositivo. La lista está en `src/colors.ts` y cada color tiene su tema
  `[data-color='…']` en `src/styles.css` (un test verifica que no falte ninguno).
- **Jugador**: `src/player.ts` (siempre Mateo hasta que exista el login, Fase 2).
- **Rutas** con `#`: `#/` Inicio · `#/coleccion` · `#/juego/<slug>`. El botón físico Atrás vuelve a
  la pantalla anterior sin salir de la consola; Inicio regresa al saludo.

`npm run dev:portal` para desarrollar (los enlaces a los juegos solo funcionan en el sitio armado:
`npm run deploy -- --dry-run` y sirve `dist/site/`).
