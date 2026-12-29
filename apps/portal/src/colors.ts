/** Console colors. Each id has a matching html[data-color] theme in styles.css; red is the default. */

export interface ConsoleColor {
  id: string;
  name: string;
  /** Swatch plastic: highlight, body, shadow. */
  swatch: [string, string, string];
  /** Browser bar color on phones. */
  theme: string;
}

export const colors: ConsoleColor[] = [
  { id: 'rojo', name: 'Rojo', swatch: ['#ea3a3a', '#d01f28', '#a80f1a'], theme: '#c4161f' },
  { id: 'azul', name: 'Azul', swatch: ['#6f9bff', '#2f62e6', '#1b42ad'], theme: '#2452c9' },
  { id: 'verde', name: 'Verde', swatch: ['#5fd17a', '#2c9e4b', '#1d7536'], theme: '#23843f' },
  { id: 'amarillo', name: 'Amarillo', swatch: ['#ffe066', '#f5c400', '#c99700'], theme: '#e0b000' },
  { id: 'morado', name: 'Morado', swatch: ['#a77bff', '#7b45e0', '#5a2db0'], theme: '#6a35cc' },
];

export const DEFAULT_COLOR = 'rojo';
/** Kept in this device only (the portal is not a game: it may use localStorage). */
export const COLOR_KEY = 'gs-console-color';

export const colorById = (id: string | null | undefined) =>
  colors.find((c) => c.id === id) ?? colors.find((c) => c.id === DEFAULT_COLOR)!;
