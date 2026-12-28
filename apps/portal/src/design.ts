/** Reads what the portal shows about a game from its design.md (Capa 1): title, premise and controls. */

export interface ControlRow {
  action: string;
  keyboard: string;
  gamepad: string;
}

export interface DesignSummary {
  /** The document's `# ` heading, e.g. "Dinos Galácticos: La Venganza del Multiverso". */
  title: string;
  /** The "## Premisa" section as plain text, paragraphs separated by blank lines. */
  premise: string;
  /** Rows of the "## Controles" table (Acción | Teclado | Control). */
  controls: ControlRow[];
}

/** Lines of a `## <name>` section, up to the next `## ` heading. */
function section(lines: string[], name: string): string[] {
  const start = lines.findIndex((l) => l.trim().toLowerCase() === `## ${name.toLowerCase()}`);
  if (start < 0) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('## '));
  return end < 0 ? rest : rest.slice(0, end);
}

/** Drops markdown emphasis and links, keeping the words. */
export function plain(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(\*|_)(.+?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

export function parseDesign(markdown: string): DesignSummary {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const title = plain(lines.find((l) => l.startsWith('# '))?.slice(2) ?? '');

  const premise = section(lines, 'Premisa')
    .join('\n')
    .split(/\n\s*\n/)
    .map((p) => plain(p.replace(/\s*\n\s*/g, ' ')))
    .filter(Boolean)
    .join('\n\n');

  const controls = section(lines, 'Controles')
    .filter((l) => l.trim().startsWith('|'))
    .map((l) =>
      l
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((c) => plain(c)),
    )
    .filter((cells, i) => i > 0 && !cells.every((c) => /^:?-+:?$/.test(c)))
    .map(([action = '', keyboard = '', gamepad = '']) => ({ action, keyboard, gamepad }));

  return { title, premise, controls };
}
