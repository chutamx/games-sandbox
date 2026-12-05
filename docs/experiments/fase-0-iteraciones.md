# Experimento Fase 0 — 10 iteraciones sobre "Raptor de la Jungla"

**Pregunta:** ¿el contrato SDK + blueprint permite iterar un juego con peticiones en lenguaje
natural de forma fiable, y la mayoría de esas iteraciones son solo cambios de datos?

**Cómo correrlo**
1. El creador (idealmente Mateo) pide un cambio con sus palabras. Se copia **literal** abajo.
2. El agente sigue el flujo de `CLAUDE.md` sin ayuda extra.
3. Se registra el resultado. Se juega el resultado antes de pasar a la siguiente petición.

**Criterio de salida de la Fase 0:** ≥ 8/10 con check verde al primer intento · ≥ 50 % solo datos · 10/10 con `design.md` sincronizado.

| # | Petición literal | Tipo (datos / código / SDK) | Check verde al 1er intento | design.md sincronizado | ¿Quedó como se pidió? | Hueco del SDK detectado |
|---|---|---|---|---|---|---|
| 1 | "que el agua frene todavía más al raptor" (del creador) | Datos: `zones.water.params.speedMultiplier` 0.5 → 0.3 | ✅ | ✅ | ✅ Playtest: 9 → 2.7 m/s en el agua | — |
| 2 | | | | | | |
| 3 | | | | | | |
| 4 | | | | | | |
| 5 | | | | | | |
| 6 | | | | | | |
| 7 | | | | | | |
| 8 | | | | | | |
| 9 | | | | | | |
| 10 | | | | | | |

**Ideas de peticiones para arrancar** (mezcla de datos y código):
- "Que el agua frene todavía más al raptor."
- "Que haya 20 huevos y haya que juntar 15."
- "Agrega un huevo dorado que vale por 3."
- "Que el T-Rex no pueda entrar al agua."
- "Que el raptor pueda dar un doble salto."
- "Pon lava que quita un corazón."
- "Que de noche se vea más oscuro cuando quedan 30 segundos."
- "Un T-Rex bebé que es rápido pero no hace daño, solo empuja."

## Conclusiones
_(llenar al terminar: huecos priorizados para el SDK v0.2, fricciones del flujo, cambios al CLAUDE.md)_
