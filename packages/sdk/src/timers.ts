/** Game-time timers: they only advance while the game is playing, so pausing pauses them too. */
export class Timers {
  private items: { at: number; fn: () => void }[] = [];
  private now = 0;

  /** Run `fn` after `seconds` of play. Returns a function that cancels it. */
  after(seconds: number, fn: () => void): () => void {
    const item = { at: this.now + Math.max(0, seconds), fn };
    this.items.push(item);
    return () => {
      this.items = this.items.filter((i) => i !== item);
    };
  }

  /** Advance by `dt` seconds and run what is due, in time order. */
  update(dt: number): void {
    this.now += dt;
    for (;;) {
      const due = this.items.filter((i) => i.at <= this.now).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.items = this.items.filter((i) => i !== due);
      due.fn();
    }
  }

  clear(): void {
    this.items = [];
  }
}
