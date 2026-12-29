import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDesign, plain } from '../src/design.ts';

const doc = `# Mi Juego: El Regreso

> nota

## Premisa
Un **dino** muy
*valiente*.

Segundo párrafo con [enlace](x.md).

## Controles
| Acción | Teclado | Control |
|---|---|---|
| Moverse | WASD o flechas | Stick izquierdo |
| Pausa | Esc | Start |

## Estilo visual y sonido
Colores.
`;

describe('parseDesign', () => {
  it('reads title, premise paragraphs and the controls table', () => {
    const d = parseDesign(doc);
    expect(d.title).toBe('Mi Juego: El Regreso');
    expect(d.premise).toBe('Un dino muy valiente.\n\nSegundo párrafo con enlace.');
    expect(d.controls).toEqual([
      { action: 'Moverse', keyboard: 'WASD o flechas', gamepad: 'Stick izquierdo' },
      { action: 'Pausa', keyboard: 'Esc', gamepad: 'Start' },
    ]);
  });

  it('returns empty parts when a section is missing', () => {
    expect(parseDesign('# Solo título\n')).toEqual({ title: 'Solo título', premise: '', controls: [] });
  });

  it('strips markdown emphasis', () => {
    expect(plain('**T-Rex** y `code` y _algo_')).toBe('T-Rex y code y algo');
  });

  it('reads every real design.md with a premise and controls', () => {
    for (const slug of ['dinos-galacticos', 'mateo-raptor']) {
      const md = readFileSync(join(import.meta.dirname, '../../../games', slug, 'design.md'), 'utf8');
      const d = parseDesign(md);
      expect(d.title, slug).not.toBe('');
      expect(d.premise.length, slug).toBeGreaterThan(40);
      expect(d.controls.length, slug).toBeGreaterThan(2);
      expect(d.controls[0]?.action, slug).toBe('Moverse');
    }
  });
});

describe('console colors', () => {
  it('red is the default and every color has a theme in styles.css', async () => {
    const { colors, colorById, DEFAULT_COLOR } = await import('../src/colors.ts');
    const css = readFileSync(join(import.meta.dirname, '../src/styles.css'), 'utf8');
    expect(DEFAULT_COLOR).toBe('rojo');
    expect(colorById('no-existe').id).toBe('rojo');
    expect(colors.map((c) => c.id)).toContain('azul');
    for (const c of colors.filter((c) => c.id !== DEFAULT_COLOR)) {
      expect(css, c.id).toContain(`[data-color='${c.id}']`);
    }
  });
});
