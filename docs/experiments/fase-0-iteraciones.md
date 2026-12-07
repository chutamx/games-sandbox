# Experimento Fase 0 — Iteraciones sobre el contrato SDK + blueprint

**Pregunta:** ¿el contrato SDK + blueprint permite construir e iterar un juego a partir de peticiones
en lenguaje natural de forma fiable? ¿Cuántas se resuelven solo con datos y qué le falta al SDK?

**Criterio de salida de la Fase 0:** ≥ 8/10 con check verde al primer intento (tras extender el SDK
cuando haga falta) · 10/10 con `design.md` sincronizado · huecos del SDK detectados, resueltos o
priorizados · **Hito 1 con Mateo superado** (ver abajo).

---

## A. Piloto — "Raptor de la Jungla" (juego de ejemplo)

| # | Petición literal | Tipo | Check verde 1er intento | design.md sincronizado | Resultado | Hueco del SDK |
|---|---|---|---|---|---|---|
| P1 | "que el agua frene todavía más al raptor" (del creador) | Datos: `zones.water.params.speedMultiplier` 0.5 → 0.3 | ✅ | ✅ | ✅ Playtest: 9 → 2.7 m/s en el agua | — |

---

## B. Experimento automatizado — "Dinos Galácticos" (el juego real de Mateo)

### Por qué así
Las peticiones **no las invento yo**: salen del GDD *Dinos Galácticos: La Venganza del Multiverso*,
escrito a partir de la conversación entre Mateo y Gemini **antes** de que existiera games-sandbox.
Así el contrato se pone a prueba contra ideas reales que no se pensaron a la medida de la plataforma.
Se omite la sección técnica del GDD (§7): la plataforma ya cubre esa parte.

Cada petición se redacta como la diría Mateo y cita la sección del GDD de donde sale. El agente
(Claude) sigue el flujo de `CLAUDE.md` sin atajos, y cuando el SDK no alcanza lo amplía en un commit
aparte, con tests.

### Sesgos conocidos (y cómo se compensan)
- **El mismo agente diseñó el SDK y ejecuta las iteraciones**, así que puede "saber" cómo encajar
  las cosas. Se compensa con peticiones tomadas literalmente de un documento previo y registrando
  cada extensión del SDK como hueco, aunque se resuelva en el momento.
- **Las métricas miden el contrato, no la diversión.** Por eso se mantienen los **hitos con Mateo**:
  él juega y opina. Son los mismos hitos de validación que propone el GDD (§8).

### Hitos con Mateo (validación humana)
| Hito | Después de | Qué valida Mateo (GDD §8) |
|---|---|---|
| **H1** | Iteración B3 | "Mateo mueve a los 3 dinosaurios y ve los colores galácticos en el T-Rex" |
| **H2** | Iteración B10 | "Mateo juega el Nivel 1 completo y da feedback sobre velocidad, dificultad y poderes" |

### Iteraciones (vertical slice del Nivel 1 — Galaxia Acuática)
| # | Petición (voz de Mateo) | Fuente GDD | Tipo | Check verde 1er intento | design.md | Resultado | Hueco del SDK |
|---|---|---|---|---|---|---|---|
| B1 | "Quiero ver a mi T-Rex Galáctico con su piel de estrellas, en el planeta del océano con la gasolinera espacial" | §2.1, §5.1, §6.1 | SDK + juego nuevo (datos + 20 líneas de código) | ✅ | ✅ | ✅ Playtest: se gana al llegar a la manguera. 1 ajuste visual tras la primera captura (piel muy oscura, agua tapando las plataformas) | **Acabado de superficie** (`finish`: matte/glow/galaxy) → resuelto en el SDK |
| B2 | "Que pueda cambiar entre el T-Rex, el Velociraptor y el Triceratops, y los otros dos me sigan" | §3, §4.2 | SDK + datos + código (cambio de dino e IA de seguimiento, ~60 líneas) | ✅ | ✅ | ✅ Playtest: Q/E/1/2/3 cambian de dino, los compañeros siguen y saltan, gana cualquier dino. Nota: el GDD asigna **E** a "cambiar de dino" y también a "acción contextual"; hay que resolverlo con Mateo | **Escuadrón jugable** (`party`, `world.setPlayer`) → resuelto en el SDK |
| B3 | "El agua ralentiza al Velociraptor, pero a los otros no" | §1.2, §3.1 | **Datos** (etiqueta `slowInWater` + `speedMultiplier` 0.45) + regla de zona (~15 líneas) | ✅ | ✅ | ✅ Playtest: Velociraptor 12 → 5.4 m/s en el agua; T-Rex 8 → 8 y Triceratops 6.5 → 6.4 sin cambio | — (lo cubre el contrato actual) |
| B4 | "La nave se queda sin gasolina galáctica y hay que recargarla en la gasolinera" | §4.3, §5.1.b | SDK + datos (zona `fuelPad` con `fuelPerSecond`, meta `fuelFull`) + código (~30 líneas) | ✅ | ✅ | ✅ Playtest: sube ~2.3 %/s medido en la nube lenta (4 %/s real), se detiene al salir y se gana al 100 % | **Barra en el HUD** (`ui.meter`) → resuelto en el SDK. Sin test automático (la capa de UI no tiene tests de DOM todavía) |
| B5 | "Un Espinosaurio cree que les robamos la comida; le decimos '¡Solo queremos gasolina galáctica!' y dice '¡Es mentira!'" | §5.1.a | SDK + modelo + datos + código (~30 líneas) | ✅ | ✅ | ✅ Playtest: al empezar a cargar sale el Espinosaurio, mira al escuadrón, las 4 frases salen en orden y se hunde | **Diálogos** (`ui.say`), **temporizadores de juego** (`after`), **mirar a** (`entity.lookAt`) → resueltos en el SDK. Huecos anotados, no resueltos: los textos de diálogo viven en el código (convendría un bloque de diálogos en el blueprint, también para traducir) y los puntos de aparición son números sueltos en `tuning` (convendrían **puntos con nombre** en la escena). Modelo: CC-BY-SA, 33 MB → 1 MB con la herramienta. |
| B6 | "Que los dinos puedan pegar: mordida, patadas y embestida" | §3.1, §4.2 | Datos (stats de combate por dino, etiqueta `charges`, meta de derrota `squadDown`) + código (~150 líneas: golpes, embestida, desmayo, IA de enemigos y compañeros) | ✅ | ✅ | ✅ Playtest: el escuadrón vence al Espinosaurio (8 → 4 → 0 de vida) y él dice su frase; los dinos reciben daño. El primer playtest falló: no se podía leer la vida desde la prueba | **Stats en el inspector** (`stats.snapshot`, `__gs.inspect`) → resuelto en el SDK. Se generó la animación `ko` con la herramienta. Hueco anotado: el combate (golpe, alcance, empuje, desmayo) es código del juego; casi todo juego de acción lo repite, así que es candidato a un **módulo de combate** en el SDK v0.2 |
| B7 | "Al 30 % de gasolina los Espinosaurios atacan en oleadas" | §5.1.b | **Datos** (8 números de oleadas en `tuning`) + código (~30 líneas) | ✅ | ✅ | ✅ Playtest: oleadas de 2/3/4 al 30/55/80 %; el escuadrón vence a 6 Espinosaurios, el Velociraptor se desmaya y se levanta. Hallazgos: un empujón saca al dino de la plataforma y la carga se detiene sin aviso (se añadió aviso); el mensaje de oleada tapaba el diálogo (se movió en el SDK) | Hueco anotado: las oleadas son un patrón común (cuándo, cuántos, dónde aparecen); candidato a dato declarativo `waves` en el blueprint |
| B8 | "Al 50 % un Espinosaurio arrastra al Velociraptor al fondo; si se le acaba el aire, pierdes" | §5.1.c | **Datos** (5 números en `tuning`, meta de derrota `raptorDrowned`, sonido) + código (~70 líneas: agarre, barra de aire, rescate) | ✅ | ✅ | ✅ Playtest de ambos caminos: atacando al captor se libera al Velociraptor con 19 s de aire; sin rescate se pierde al llegar a 0 s. Hallazgo: dos avisos al mismo tiempo se encimaban → ahora se apilan (SDK) | Sin cambios de contrato. Hueco anotado: "atrapado" es otro estado de combate escrito a mano (como desmayado); refuerza el **módulo de combate** con estados (`ko`, `held`, `stunned`) |
| B8 | "A la mitad, arrastran al Velociraptor al fondo del agua y se le acaba el aire" | §4.3, §5.1.c | | | | | |
| B9 | "El Triceratops se enoja, despierta su poder y lanza la onda de choque que abre el agua" | §5.1.d | Datos (control `special`, 4 stats de onda, 6 números en `tuning`, sonido) + código (~90 líneas) + **SDK** (`fx.ring`, `world.partWater`) | ✅ | ✅ | ✅ Playtest: el poder despierta tras "¡Suelta a mi amigo!"; con K cerca del Velociraptor el agua se abre y queda libre ("¡Gracias, Triceratops!"). Hallazgos: el Triceratops compañero gastaba la onda antes de que el jugador pudiera usarla (ahora despierta al terminar su frase y hay barra de recarga); la pared de agua se veía como una dona blanca (se suavizó la espuma, 2 rondas de capturas) | **Nuevo en el SDK**: anillo de energía y "abrir el agua" (efecto en el océano con duración). Hueco anotado: poderes con recarga y su barra son otro patrón repetible → candidato a `abilities` declarativas (tecla, recarga, radio, daño) en el blueprint |
| B10 | "Cuando la gasolina llega al 100 % despegamos hacia la Galaxia 2: ¡ganamos el nivel!" | §5.1.e | Datos (meta de victoria `tookOff`, 10 números en `tuning`, sonido) + código (~100 líneas: abordar, despegue, regla "nadie se queda") | ✅ | ✅ | ✅ Playtest del nivel completo: rescate con la onda → 100 % → abordan los 3 → la nave sube 40 m y se aleja → "¡Ganaste!". También: tanque lleno con el Velociraptor atrapado espera el rescate; sin rescate se pierde. Hallazgos: la barra de la onda reaparecía durante el despegue (se limpió el HUD); con el jugador quieto en la plataforma el escuadrón suele perder → señal de dificultad para H2 | Sin cambios al SDK. Hueco anotado: las **cinemáticas** (mover la nave, ocultar dinos, cámara que sigue a la nave) se hacen moviendo al jugador invisible; un `camera.follow(entity)` y secuencias declarativas (`cutscenes`) en el blueprint lo harían más limpio |

---

## C. Pista de arte y vida (en paralelo a la B)

Pedido del creador: *"quiero realmente personajes 3D con animaciones chulas… la escenografía está
demasiado plana… le falta densidad, texturas, VIDA"*. Corresponde a la "Etapa Producción" del GDD (§6.1, §7.4).
Los modelos libres (CC0) van primero; los modelos generados con IA llegan en la Fase 5 como función central.

| # | Objetivo | Fuente GDD | Estado | Notas / huecos |
|---|---|---|---|---|
| A1 | Personajes con animaciones (quieto, correr, saltar, atacar, golpe, nadar) que cambian solas | §7.4 | ✅ SDK | Se amplió el SDK con 12 nombres estándar de animación y un mapa `animations` en el blueprint, de modo que cualquier modelo (CC0 o IA) se enchufa sin código. Caminar, correr, saltar y caer se eligen solos; las primitivas reciben animación procedural. Probado en un laboratorio con RobotExpressive (CC0): idle→run→golpe con piel galáctica sobre malla con esqueleto. Hueco: falta un modelo de dino real (A6). |
| A2 | Cielo espacial: estrellas, nebulosas, planetas con anillos | §5.1, §6.1 | ✅ v4 | SDK: `sky.style: space` con estrellas que titilan, nebulosa (1–3 colores), hasta 8 planetas con anillos y halo, y `light` para la iluminación con ambiente. El juego solo cambió datos. Hallazgo: con la cámara por defecto (alta) casi no se veía el cielo; hubo que bajarla (dato). |
| A3 | Océano vivo: olas, espuma, reflejos | §5.1 | ✅ v4 | SDK: zona con `look.style: water` (oleaje, ondas, espuma, destellos, reflejo y `toHorizon`). El primer intento tenía un reflejo magenta exagerado y espuma que parecía nubes; se ajustó mirando capturas (3 rondas). |
| A4 | Escenografía densa: metal con textura, antenas, neón, contenedores, peces | §5.1 | ✅ v5 | SDK: acabado `metal` (placas pintadas por código, sin descargar texturas), `trim` de neón, `parts` (piezas solo visuales) y `life` (peces que saltan). El juego pasó de 17 a 43 entidades, todo con datos. Hallazgo: con `parts` un agente arma objetos creíbles (nave, farola, antena) sin modelos; es el puente natural hasta la generación con IA. Pendiente: los dinos siguen siendo cápsulas (A6). |
| A5 | Brillo (bloom) y atmósfera | §6.1 | ✅ v4 | SDK: `effects.bloom`, `effects.motes` (plancton de luz) y `vignette`. Hallazgo importante: el contador de fps medía el paso de simulación con tope, así que un equipo lento se veía "bien" mientras el juego iba en cámara lenta (los dinos a ~40 % de su velocidad). Se corrigió y se añadió **calidad automática**; además el cielo y las ondas se precalculan en texturas. Riesgo para H2: probar en el equipo real de Mateo. |
| A6 | Modelos 3D reales de los dinos (CC0) con piel galáctica en el T-Rex | §6.1, §7.4 | ✅ v6 | Quaternius quedó bloqueado (cuota de Drive; itch.io denegado por permisos). Se usaron modelos de OpenGameArt: T-Rex (CC0, estático), Velociraptor (CC-BY 4.0, animado) y Triceratops (CC0, con esqueleto pero sin animaciones). Se creó `scripts/assets/blend_to_glb.py`, que **genera las animaciones estándar faltantes desde el esqueleto**, primer paso real del "auto-animar" del Estudio de IA. Huecos: el T-Rex no tiene esqueleto (solo animación procedural); falta el Espinosaurio; hay que verificar la orientación del modelo (se hizo con vista cenital). Créditos en `CREDITS.md`. |

## Conclusiones
_(llenar al terminar: huecos priorizados para el SDK v0.2, fricciones del flujo, cambios al CLAUDE.md)_
