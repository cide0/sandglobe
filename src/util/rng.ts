/**
 * Seeded xorshift32 random number generator. Fast, allocation-free and repeatable,
 * so tests and shared globes behave the same every time.
 */
export class Rng {
  private s: number;

  constructor(seed: number) {
    // xorshift has a fixed point at 0, so never start there.
    this.s = seed >>> 0 || 0x9e3779b9;
  }

  /** Next raw 32-bit unsigned value. */
  next(): number {
    let s = this.s;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.s = s >>> 0;
    return this.s;
  }

  /** Float in [0, 1). */
  float(): number {
    return this.next() / 4294967296;
  }

  /** Integer in [0, n). */
  int(n: number): number {
    return (this.float() * n) | 0;
  }

  /** True with probability p. */
  chance(p: number): boolean {
    return this.float() < p;
  }
}
