/** The collection: every games/<slug> with a blueprint, read at build time. */
import { parseDesign, type ControlRow } from './design.ts';

export interface GameCard {
  slug: string;
  /** Short name from the blueprint (game.title). */
  title: string;
  /** The rest of the design.md heading when it adds to the title ("La Venganza del Multiverso"). */
  subtitle: string;
  premise: string;
  controls: ControlRow[];
  /** Pixel-art cover, if apps/portal/src/covers/<slug>.png exists. */
  cover?: string;
  /** Relative link to the playable game on the published site. */
  href: string;
}

const titles = import.meta.glob<{ slug: string; title: string }>('../../../games/*/blueprint.json', {
  eager: true,
  import: 'game',
});
const designs = import.meta.glob<string>('../../../games/*/design.md', {
  eager: true,
  query: '?raw',
  import: 'default',
});
const covers = import.meta.glob<string>('./covers/*.png', { eager: true, query: '?url', import: 'default' });

const folder = (path: string) => path.split('/').at(-2)!;

export const games: GameCard[] = Object.entries(titles)
  .map(([path, game]) => {
    const slug = folder(path);
    const design = parseDesign(designs[path.replace('blueprint.json', 'design.md')] ?? '');
    const rest = design.title.startsWith(game.title) ? design.title.slice(game.title.length) : '';
    return {
      slug,
      title: game.title,
      subtitle: rest.replace(/^[\s:·—-]+/, ''),
      premise: design.premise,
      controls: design.controls,
      cover: covers[`./covers/${slug}.png`],
      href: `./${slug}/`,
    };
  })
  .sort((a, b) => a.title.localeCompare(b.title, 'es'));
