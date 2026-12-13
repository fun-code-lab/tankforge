const UINT32_RANGE = 2 ** 32;

export interface RngState {
  a: number;
  b: number;
  c: number;
  counter: number;
}

// MurmurHash3's 32-bit finalizer disperses adjacent seeds across the state words.
function mix32(value: number): number {
  value = Math.imul(value ^ (value >>> 16), 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
  return (value ^ (value >>> 16)) >>> 0;
}

export class Rng {
  private readonly words: RngState;

  constructor(seedOrState: number | RngState) {
    if (typeof seedOrState === 'number') {
      const seed = seedOrState >>> 0;
      this.words = {
        a: mix32(seed),
        b: mix32(seed + 1),
        c: mix32(seed + 2),
        counter: mix32(seed + 3),
      };
    } else {
      this.words = { ...seedOrState };
    }
  }

  get state(): RngState {
    return { ...this.words };
  }

  nextUint32(): number {
    const { a, b, c, counter } = this.words;
    // sfc32, with each operation reduced to an unsigned 32-bit word.
    const result = (a + b + counter) >>> 0;
    this.words.a = (b ^ (b >>> 9)) >>> 0;
    this.words.b = (c + (c << 3)) >>> 0;
    this.words.c = (((c << 21) | (c >>> 11)) + result) >>> 0;
    this.words.counter = (counter + 1) >>> 0;
    return result;
  }

  int(maxExclusive: number): number {
    if (
      !Number.isInteger(maxExclusive) ||
      maxExclusive < 1 ||
      maxExclusive > UINT32_RANGE
    ) {
      throw new RangeError('Random integer bound must be in [1, 2^32]');
    }

    // Reject the tail so every remainder has the same number of inputs.
    const limit = UINT32_RANGE - (UINT32_RANGE % maxExclusive);
    let value = this.nextUint32();
    while (value >= limit) {
      value = this.nextUint32();
    }
    return value % maxExclusive;
  }

  chance(numerator: number, denominator: number): boolean {
    if (
      !Number.isInteger(numerator) ||
      numerator < 0 ||
      numerator > denominator
    ) {
      throw new RangeError('Chance numerator must be in [0, denominator]');
    }
    return this.int(denominator) < numerator;
  }

  pick<T>(items: readonly T[]): T {
    return items[this.int(items.length)];
  }

  fork(label: string): Rng {
    let hash = 0x811c9dc5;
    for (let index = 0; index < label.length; index += 1) {
      hash = Math.imul(hash ^ label.charCodeAt(index), 0x01000193);
    }

    const { a, b, c, counter } = this.words;
    return new Rng({
      a: mix32(a ^ hash),
      b: mix32(b ^ hash),
      c: mix32(c ^ hash),
      counter: mix32(counter ^ hash),
    });
  }
}
