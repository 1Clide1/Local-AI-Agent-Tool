/** Falling snow that piles up on the message box. All of it is worked out here, without a page, so that it can be tested. */
export interface Surface { left: number; top: number; width: number }
/** A card that snow hits, such as a model choice on the start screen. */
export interface Block { left: number; top: number; width: number; height: number }
interface Flake { x: number; y: number; size: number; speed: number; sway: number; turn: number }
interface Crumb { x: number; y: number; vx: number; vy: number; size: number; left: number; fades?: boolean }
export interface Ball { x: number; y: number; vx: number; vy: number; r: number; angle: number }
export interface Hand { x: number; y: number; vx: number; vy: number }

/** Width of a column of snow, in pixels. */
export const COLUMN = 4;
const DEEPEST = 34;
/** Neighbouring columns can differ by this much before the snow slides. */
const STEEPEST = 2.2;
const GRAVITY = 900;
const MOST_CRUMBS = 140;
const MOST_BALLS = 4;
const LARGEST_BALL = 24;
/** Smaller ones are only crumbs. */
const SMALLEST_BALL = 5;
const REACH = 16;
/** How close a flake may come to a model card before it breaks. */
const NEAR = 12;
/** Slower than this, a hand does not disturb the snow. In pixels per second. */
const GENTLE = 45;
const FAST = 1_100;
/** One flake stands for many, so that the pile grows while somebody watches. */
const SETTLES = 1.5;
const SPREAD = [[-2, 0.4], [-1, 0.8], [0, 1], [1, 0.8], [2, 0.4]] as const;
/** The height that lies there at the start, in gentle waves. */
const FIRST_SNOW = 7;

/** The snow on one edge: a row of columns that slide when they get too steep. */
export class Pile {
  heights: Float32Array;

  constructor(public at: Surface) {
    this.heights = new Float32Array(Math.max(2, Math.ceil(at.width / COLUMN)));
  }

  /** The edge moved or changed its width. The snow stays on it. */
  move(at: Surface): void {
    const count = Math.max(2, Math.ceil(at.width / COLUMN));
    if (count !== this.heights.length) {
      const old = this.heights;
      this.heights = Float32Array.from({ length: count }, (_, i) => old[Math.round((i / (count - 1)) * (old.length - 1))] ?? 0);
    }
    this.at = at;
  }

  private column(x: number): number {
    return Math.max(0, Math.min(this.heights.length - 1, Math.floor((x - this.at.left) / COLUMN)));
  }

  isAbove(x: number): boolean {
    return x >= this.at.left && x <= this.at.left + this.at.width;
  }

  /** Where the snow ends at the top, or the edge itself. */
  topAt(x: number): number {
    return this.at.top - (this.heights[this.column(x)] ?? 0);
  }

  add(x: number, amount: number): void {
    const i = this.column(x);
    // Close to the edges less stays on, so the pile gets round ends.
    const room = Math.min(1, (Math.min(i, this.heights.length - 1 - i) + 1) / 12);
    this.heights[i] = Math.min(DEEPEST * (0.35 + 0.65 * room), (this.heights[i] ?? 0) + amount);
  }

  /** Lets steep places slide. Returns how much fell over the left and the right end. */
  slide(): { left: number; right: number } {
    const { heights } = this;
    for (let i = 1; i < heights.length; i++) {
      const gap = (heights[i] ?? 0) - (heights[i - 1] ?? 0);
      if (Math.abs(gap) <= STEEPEST) continue;
      const part = (Math.abs(gap) - STEEPEST) / 2;
      heights[gap > 0 ? i : i - 1] = (heights[gap > 0 ? i : i - 1] ?? 0) - part;
      heights[gap > 0 ? i - 1 : i] = (heights[gap > 0 ? i - 1 : i] ?? 0) + part;
    }
    const end = heights.length - 1;
    const fall = (i: number): number => {
      const extra = Math.max(0, (heights[i] ?? 0) - STEEPEST * 3);
      heights[i] = (heights[i] ?? 0) - extra;
      return extra;
    };
    return { left: fall(0), right: fall(end) };
  }

  /** Takes snow away around a place, and returns how much it was. */
  scoop(x: number, radius: number, share: number): number {
    let taken = 0;
    for (let i = this.column(x - radius); i <= this.column(x + radius); i++) {
      const near = 1 - Math.min(1, Math.abs(this.at.left + i * COLUMN - x) / radius);
      const part = (this.heights[i] ?? 0) * share * near;
      this.heights[i] = (this.heights[i] ?? 0) - part;
      taken += part;
    }
    return taken;
  }

  get amount(): number {
    return this.heights.reduce((sum, h) => sum + h, 0);
  }
}

export class Snow {
  flakes: Flake[] = [];
  crumbs: Crumb[] = [];
  balls: Ball[] = [];
  piles: Pile[] = [];
  blocks: Block[] = [];
  /** The ball that the mouse rolls right now. */
  held?: Ball;
  private restMs = 0;

  constructor(public width: number, public height: number, count: number, private readonly chance: () => number = Math.random) {
    this.flakes = Array.from({ length: count }, () => this.fresh(this.chance() * height));
  }

  private fresh(y: number): Flake {
    const size = 1 + this.chance() ** 2 * 3;
    return { x: this.chance() * (this.width + 80) - 40, y, size, speed: 26 + size * 16, sway: this.chance() * 6.3, turn: 0.5 + this.chance() };
  }

  setSurfaces(surfaces: Surface[]): void {
    this.piles = surfaces.map((at, i) => {
      const known = this.piles[i];
      if (known) {
        known.move(at);
        return known;
      }
      const pile = new Pile(at);
      const start = this.chance() * 6;
      for (let x = at.left; x <= at.left + at.width; x += COLUMN) pile.add(x, FIRST_SNOW * (0.7 + 0.3 * Math.sin(start + x / 47) + 0.15 * Math.sin(x / 13)));
      return pile;
    });
  }

  setBlocks(blocks: Block[]): void {
    this.blocks = blocks;
  }

  private hits(x: number, y: number): Block | undefined {
    return this.blocks.find((block) => x >= block.left - NEAR && x <= block.left + block.width + NEAR && y >= block.top - NEAR && y <= block.top + block.height + NEAR);
  }

  private crumble(x: number, y: number, count: number, vx: number, vy: number, fades = false): void {
    for (let i = 0; i < count && this.crumbs.length < MOST_CRUMBS; i++) {
      this.crumbs.push({ x: x + (this.chance() - 0.5) * 12, y: y - this.chance() * 6, vx: vx * (0.3 + this.chance() * 0.7) + (this.chance() - 0.5) * 90, vy: vy - this.chance() * 130, size: 1 + this.chance() * 2.4, left: fades ? 1.1 : 1.6, fades });
    }
  }

  /** Snow that meets a model card breaks apart and drifts off, instead of lying on the card. */
  private shatter(x: number, y: number, block: Block): void {
    const away = x < block.left + block.width / 2 ? -1 : 1;
    this.crumble(x, y, 7, away * 140, -80, true);
  }

  private burst(ball: Ball): void {
    this.crumble(ball.x, ball.y, Math.round(10 + ball.r), ball.vx * 0.4, -60);
    for (const pile of this.piles) {
      if (!pile.isAbove(ball.x) || ball.y > pile.at.top + ball.r) continue;
      for (let dx = -ball.r * 1.5; dx <= ball.r * 1.5; dx += COLUMN) pile.add(ball.x + dx, ball.r * 0.28);
    }
  }

  /** The mouse in the snow: slowly it rolls up a ball, and quickly it throws the snow into the air. */
  private touch(hand: Hand, seconds: number): void {
    const speed = Math.hypot(hand.vx, hand.vy);
    const pile = this.piles.find((p) => p.isAbove(hand.x) && hand.y > p.topAt(hand.x) - REACH && hand.y < p.at.top + REACH);
    if (pile && speed > GENTLE) {
      this.restMs = 0;
      const taken = pile.scoop(hand.x, REACH, Math.min(0.5, seconds * 9));
      if (taken > 0.4) this.crumble(hand.x, pile.topAt(hand.x), speed > FAST ? 5 : 1, hand.vx * 0.35, speed > FAST ? -150 : -30);
      if (taken > 0.4 && speed <= FAST) {
        this.held ??= { x: hand.x, y: hand.y, vx: 0, vy: 0, r: 2, angle: 0 };
        // The area grows with the snow, not the radius.
        this.held.r = Math.min(LARGEST_BALL, Math.sqrt(this.held.r ** 2 + taken * 0.9));
      }
    } else this.restMs += seconds * 1000;
    const { held } = this;
    if (!held) return;
    if (pile && speed <= FAST && this.restMs < 700) {
      held.angle += (hand.x - held.x) / Math.max(4, held.r);
      held.x = hand.x;
      held.y = pile.topAt(hand.x) - held.r * 0.8;
      return;
    }
    // Let go: it flies on in the direction of the hand.
    this.held = undefined;
    const limit = (v: number) => Math.max(-520, Math.min(520, v * 0.55));
    if (held.r < SMALLEST_BALL) this.crumble(held.x, held.y, 4, hand.vx * 0.2, -40);
    else {
      this.balls.push({ ...held, vx: limit(hand.vx), vy: Math.min(0, limit(hand.vy)) - 60 });
      const oldest = this.balls.length > MOST_BALLS ? this.balls.shift() : undefined;
      if (oldest) this.burst(oldest);
    }
  }

  private roll(ball: Ball, seconds: number): boolean {
    ball.vy += GRAVITY * seconds;
    ball.x += ball.vx * seconds;
    ball.y += ball.vy * seconds;
    ball.angle += (ball.vx * seconds) / ball.r;
    for (const pile of this.piles) {
      const ground = pile.topAt(ball.x) - ball.r * 0.8;
      // Only from above, and not if it already fell past the edge.
      if (!pile.isAbove(ball.x) || ball.y < ground || ball.y > pile.at.top + ball.r || ball.vy < 0) continue;
      if (ball.vy > 430) return false;
      ball.y = ground;
      ball.vy = 0;
      ball.vx *= Math.max(0, 1 - 1.1 * seconds);
      if (Math.abs(ball.vx) > 25) ball.r = Math.min(LARGEST_BALL, Math.sqrt(ball.r ** 2 + pile.scoop(ball.x, ball.r, seconds * 3) * 0.6));
      // A ball that lies still melts into the snow.
      else ball.r -= 7 * seconds;
    }
    return ball.r > 3 && ball.y < this.height + ball.r && ball.x > -60 && ball.x < this.width + 60;
  }

  step(seconds: number, hand?: Hand): void {
    for (const flake of this.flakes) {
      flake.sway += flake.turn * seconds;
      flake.y += flake.speed * seconds;
      flake.x += Math.sin(flake.sway) * 14 * seconds;
      if (hand) {
        // The air moves along with the mouse.
        const near = 1 - Math.min(1, Math.hypot(flake.x - hand.x, flake.y - hand.y) / 110);
        flake.x += hand.vx * near * 0.35 * seconds;
        flake.y += hand.vy * near * 0.2 * seconds;
      }
      const pile = this.piles.find((p) => p.isAbove(flake.x) && flake.y >= p.topAt(flake.x) && flake.y < p.at.top + 10);
      if (pile) for (const [dx, part] of SPREAD) pile.add(flake.x + dx * COLUMN, flake.size * SETTLES * part);
      const block = this.hits(flake.x, flake.y);
      if (block) this.shatter(flake.x, flake.y, block);
      if (pile || block || flake.y > this.height + 8) Object.assign(flake, this.fresh(-8));
    }
    if (hand) this.touch(hand, seconds);
    this.balls = this.balls.filter((ball) => {
      const isWhole = this.roll(ball, seconds);
      if (!isWhole && ball.y < this.height) this.burst(ball);
      return isWhole;
    });
    for (const crumb of this.crumbs) {
      crumb.vy += GRAVITY * 0.7 * seconds;
      crumb.x += crumb.vx * seconds;
      crumb.y += crumb.vy * seconds;
      crumb.left -= seconds;
      if (crumb.fades) {
        crumb.left -= seconds * 0.4;
        continue;
      }
      const pile = crumb.vy > 0 ? this.piles.find((p) => p.isAbove(crumb.x) && crumb.y >= p.topAt(crumb.x) && crumb.y < p.at.top + 10) : undefined;
      if (!pile) continue;
      pile.add(crumb.x, crumb.size * 0.4);
      crumb.left = 0;
    }
    this.crumbs = this.crumbs.filter(({ left, y, x }) => left > 0 && y < this.height + 10 && x > -40 && x < this.width + 40);
    for (const pile of this.piles) {
      const { left, right } = pile.slide();
      if (left > 0.6) this.crumble(pile.at.left - 2, pile.at.top, 1, -30, 0);
      if (right > 0.6) this.crumble(pile.at.left + pile.at.width + 2, pile.at.top, 1, 30, 0);
    }
  }
}
