import '@fontsource/departure-mono/latin-400.css';
import '@fontsource/saira-condensed/latin-600.css';
import './styles.css';
import { COLOR_KEY, colorById, colors } from './colors.ts';
import { games, type GameCard } from './games.ts';
import { dino, icons } from './icons.ts';
import { player } from './player.ts';

type Route = { name: 'home' } | { name: 'collection' } | { name: 'game'; game: GameCard };

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const view = $('#view');
const toast = $('#toast');
const activity = $('#led-activity');
const backKey = $<HTMLButtonElement>('#key-back');
const clock = $('#clock');

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const juegos = (n: number) => `${n} ${n === 1 ? 'juego' : 'juegos'}`;

function parseRoute(hash: string): Route {
  const [, page, slug] = hash.replace(/^#/, '').split('/');
  if (page === 'coleccion') return { name: 'collection' };
  if (page === 'juego') {
    const game = games.find((g) => g.slug === slug);
    return game ? { name: 'game', game } : { name: 'collection' };
  }
  return { name: 'home' };
}

const parentOf = (r: Route) => (r.name === 'game' ? '#/coleccion' : '#/');

function cover(g: GameCard, className: string): string {
  return g.cover
    ? `<img class="${className}" src="${g.cover}" alt="" width="160" height="100" decoding="async">`
    : `<span class="${className} no-cover" aria-hidden="true">${dino}</span>`;
}

/** "Create a new game" exists only as a promise: visible, announced as disabled, explains itself. */
const createButton = (variant: 'tile' | 'slot') =>
  variant === 'tile'
    ? `
  <button type="button" class="tile tile-create" aria-disabled="true" data-soon>
    <span class="create-icon">${icons.plus}</span>
    <span class="create-text"><strong>Crear nuevo juego</strong><small>Muy pronto</small></span>
    <span class="tile-go">${icons.lock}</span>
  </button>`
    : `
  <button type="button" class="cart-slot" aria-disabled="true" data-soon>
    <span class="create-icon">${icons.plus}</span>
    <span class="create-text"><strong>Crear nuevo juego</strong></span>
    <span class="badge">${icons.lock} Pronto</span>
  </button>`;

let color = colorById(readColor());

function readColor(): string | null {
  try {
    return localStorage.getItem(COLOR_KEY);
  } catch {
    return null; // private mode or storage blocked: stay red
  }
}

function applyColor(id: string) {
  color = colorById(id);
  document.documentElement.dataset.color = color.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color.theme);
  try {
    localStorage.setItem(COLOR_KEY, color.id);
  } catch {
    // the color still changes for this visit
  }
  for (const sw of document.querySelectorAll<HTMLButtonElement>('[data-color-id]')) {
    sw.setAttribute('aria-pressed', String(sw.dataset.colorId === color.id));
  }
  const name = document.getElementById('color-name');
  if (name) name.textContent = color.name;
}

function colorPicker(): string {
  const swatches = colors
    .map(
      (c) => `<button type="button" class="swatch" data-color-id="${c.id}" aria-label="${c.name}"
        aria-pressed="${c.id === color.id}"
        style="--sw-hi:${c.swatch[0]};--sw:${c.swatch[1]};--sw-dark:${c.swatch[2]}"></button>`,
    )
    .join('');
  return `
    <section class="colors" aria-labelledby="colors-title">
      <p class="colors-head"><span id="colors-title">Color de la consola</span><strong id="color-name">${color.name}</strong></p>
      <div class="swatches" role="group" aria-labelledby="colors-title">${swatches}</div>
    </section>`;
}

function homeView(): string {
  const stack = games
    .slice(0, 3)
    .map((g) => cover(g, 'mini-cover'))
    .join('');
  return `
    <section class="home" aria-labelledby="hello">
      <div class="hero">
        <div class="hero-text">
          <p class="eyebrow">Jugador 1</p>
          <h1 id="hello">¡Hola, ${esc(player.name)}!</h1>
          <p class="lead">¿A qué jugamos hoy?</p>
        </div>
        <span class="hero-dino">${dino}</span>
      </div>
      <a class="tile" href="#/coleccion">
        <span class="mini-stack">${stack}</span>
        <span class="tile-text"><strong>Colección</strong><small>${juegos(games.length)}</small></span>
        <span class="tile-go">${icons.next}</span>
      </a>
      ${createButton('tile')}
      ${colorPicker()}
    </section>`;
}

function collectionView(): string {
  const carts = games
    .map(
      (g) => `
      <li>
        <a class="cart" href="#/juego/${g.slug}">
          <span class="cart-ridges" aria-hidden="true"></span>
          <span class="cart-label">
            ${cover(g, 'cart-cover')}
            <span class="cart-title">${esc(g.title)}</span>
          </span>
          <span class="cart-arrow" aria-hidden="true"></span>
        </a>
      </li>`,
    )
    .join('');
  return `
    <section class="collection" aria-labelledby="collection-title">
      <header class="screen-head">
        <h1 id="collection-title">Colección</h1>
        <p>${juegos(games.length)}</p>
      </header>
      <ul class="carts">${carts}
        <li>${createButton('slot')}</li>
      </ul>
    </section>`;
}

function gameView(g: GameCard): string {
  const controls = g.controls
    .map(
      (c) => `
      <div class="control">
        <dt>${esc(c.action)}</dt>
        <dd><kbd>${esc(c.keyboard)}</kbd>${c.gamepad && c.gamepad !== '—' ? `<span>${esc(c.gamepad)}</span>` : ''}</dd>
      </div>`,
    )
    .join('');
  const premise = g.premise
    .split('\n\n')
    .map((p) => `<p>${esc(p)}</p>`)
    .join('');
  return `
    <article class="game" aria-labelledby="game-title">
      <a class="crumb" href="#/coleccion">${icons.back} Colección</a>
      <div class="game-cover">${cover(g, 'big-cover')}</div>
      <h1 id="game-title">${esc(g.title)}</h1>
      ${g.subtitle ? `<p class="subtitle">${esc(g.subtitle)}</p>` : ''}
      <a class="play" href="${g.href}"><span class="play-cap">${icons.play} Jugar</span></a>
      <p class="touch-note">Se juega con teclado o con un control. Los botones táctiles llegan después.</p>
      ${premise ? `<h2>De qué trata</h2>${premise}` : ''}
      ${controls ? `<h2>Controles</h2><dl class="controls-list">${controls}</dl>` : ''}
    </article>`;
}

let route: Route = parseRoute(location.hash);
let toastTimer = 0;

// Each history entry remembers how many in-app steps lie behind it, so the Back key can tell
// whether history.back() stays inside the console (also after the phone's own back gesture).
const stepOf = (state: unknown) => (state as { step?: number } | null)?.step;
let step = stepOf(history.state) ?? 0;
let replacing = false;
history.replaceState({ step }, '');

function render(next: Route) {
  route = next;
  view.innerHTML = next.name === 'home' ? homeView() : next.name === 'collection' ? collectionView() : gameView(next.game);
  view.scrollTop = 0;
  view.classList.remove('enter');
  void view.offsetWidth; // restart the screen-change animation
  view.classList.add('enter');
  for (const tab of document.querySelectorAll<HTMLAnchorElement>('[data-tab]')) {
    const current = tab.dataset.tab === (next.name === 'home' ? 'home' : 'collection');
    if (current) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  backKey.disabled = next.name === 'home';
  document.title = next.name === 'game' ? `${next.game.title} · Games Sandbox` : 'Games Sandbox';
  activity.classList.remove('blink');
  void activity.offsetWidth;
  activity.classList.add('blink');
}

window.addEventListener('hashchange', () => {
  const known = stepOf(history.state);
  if (known !== undefined) step = known;
  else {
    if (!replacing) step++;
    history.replaceState({ step }, '');
  }
  replacing = false;
  render(parseRoute(location.hash));
});

backKey.addEventListener('click', () => {
  if (route.name === 'home') return;
  if (step > 0) history.back();
  else {
    replacing = true;
    location.replace(parentOf(route));
  }
});

$('#key-home').addEventListener('click', () => {
  if (route.name !== 'home') location.hash = '#/';
});

view.addEventListener('click', (event) => {
  const swatch = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-color-id]');
  if (swatch) {
    applyColor(swatch.dataset.colorId!);
    return;
  }
  const soon = (event.target as HTMLElement).closest('[data-soon]');
  if (!soon) return;
  toast.textContent = 'Muy pronto podrás crear tus propios juegos aquí.';
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 2600);
});

function tick() {
  clock.textContent = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
}
tick();
setInterval(tick, 15_000);

$('#player-name').textContent = player.name;
for (const [sel, icon] of [
  ['#tab-home', icons.home],
  ['#tab-collection', icons.grid],
  ['#key-back .key-cap', icons.back],
  ['#key-home .key-cap', icons.home],
] as const) {
  $(sel).insertAdjacentHTML('afterbegin', icon);
}
applyColor(color.id);
render(route);
