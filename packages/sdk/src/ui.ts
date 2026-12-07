export interface Ui {
  /** Set (or with `null`, remove) a HUD line. Lines show top-left in insertion order. */
  set(key: string, text: string | null): void;
  /**
   * HUD bar (fuel, oxygen, health…) on its own line: `label`, then a bar filled to `value` (0..1)
   * in `color`. Shares the line order with `set`; `set(key, null)` removes it.
   */
  meter(key: string, label: string, value: number, color?: string): void;
  /** Big centered message. Pass `null` to hide. */
  banner(title: string | null, subtitle?: string): void;
  /** Short message that fades out after `seconds`. */
  toast(text: string, seconds?: number): void;
}

const CSS = `
.gs-ui{position:absolute;inset:0;pointer-events:none;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;text-shadow:0 2px 6px rgba(0,0,0,.55)}
.gs-hud{position:absolute;top:16px;left:18px;display:flex;flex-direction:column;gap:6px;font-size:22px;font-weight:700}
.gs-banner{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:rgba(10,20,30,.45);text-align:center;padding:24px}
.gs-banner h1{margin:0;font-size:clamp(32px,6vw,64px)}
.gs-banner p{margin:0;font-size:clamp(16px,2.4vw,24px);max-width:40ch;line-height:1.4;white-space:pre-line}
.gs-meter{display:flex;align-items:center;gap:10px}
.gs-meter-bar{width:180px;height:14px;border-radius:8px;background:rgba(255,255,255,.18);overflow:hidden;box-shadow:0 0 0 2px rgba(255,255,255,.25)}
.gs-meter-fill{height:100%;border-radius:8px;transition:width .15s linear}
.gs-toast{position:absolute;left:50%;bottom:12%;transform:translateX(-50%);font-size:24px;font-weight:700;transition:opacity .4s}
`;

export class UiLayer implements Ui {
  readonly root: HTMLDivElement;
  private hud: HTMLDivElement;
  private bannerEl: HTMLDivElement;
  private lines = new Map<string, HTMLDivElement>();

  constructor(container: HTMLElement) {
    if (!document.getElementById('gs-ui-style')) {
      const style = document.createElement('style');
      style.id = 'gs-ui-style';
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    this.root = document.createElement('div');
    this.root.className = 'gs-ui';
    this.hud = document.createElement('div');
    this.hud.className = 'gs-hud';
    this.bannerEl = document.createElement('div');
    this.bannerEl.className = 'gs-banner';
    this.root.append(this.hud, this.bannerEl);
    container.appendChild(this.root);
  }

  set(key: string, text: string | null): void {
    let line = this.lines.get(key);
    if (text === null) {
      line?.remove();
      this.lines.delete(key);
      return;
    }
    if (!line) {
      line = document.createElement('div');
      this.lines.set(key, line);
      this.hud.appendChild(line);
    }
    if (line.textContent !== text) line.textContent = text;
  }

  meter(key: string, label: string, value: number, color = '#39ff88'): void {
    let line = this.lines.get(key);
    if (!line || !line.classList.contains('gs-meter')) {
      const el = document.createElement('div');
      el.className = 'gs-meter';
      const text = document.createElement('span');
      const bar = document.createElement('div');
      bar.className = 'gs-meter-bar';
      const fill = document.createElement('div');
      fill.className = 'gs-meter-fill';
      bar.appendChild(fill);
      el.append(text, bar);
      if (line) line.replaceWith(el);
      else this.hud.appendChild(el);
      this.lines.set(key, el);
      line = el;
    }
    const [text, bar] = line.children as unknown as [HTMLSpanElement, HTMLDivElement];
    if (text.textContent !== label) text.textContent = label;
    const fill = bar.firstElementChild as HTMLDivElement;
    const width = `${Math.round(Math.min(1, Math.max(0, value)) * 1000) / 10}%`;
    if (fill.style.width !== width) fill.style.width = width;
    if (fill.style.background !== color) {
      fill.style.background = color;
      fill.style.boxShadow = `0 0 10px ${color}`;
    }
  }

  banner(title: string | null, subtitle?: string): void {
    if (title === null) {
      this.bannerEl.style.display = 'none';
      return;
    }
    this.bannerEl.replaceChildren();
    const h = document.createElement('h1');
    h.textContent = title;
    this.bannerEl.appendChild(h);
    if (subtitle) {
      const p = document.createElement('p');
      p.textContent = subtitle;
      this.bannerEl.appendChild(p);
    }
    this.bannerEl.style.display = 'flex';
  }

  toast(text: string, seconds = 1.5): void {
    const el = document.createElement('div');
    el.className = 'gs-toast';
    el.textContent = text;
    this.root.appendChild(el);
    setTimeout(() => (el.style.opacity = '0'), seconds * 1000);
    setTimeout(() => el.remove(), seconds * 1000 + 500);
  }

  clearHud(): void {
    this.hud.replaceChildren();
    this.lines.clear();
    this.banner(null);
  }
}
