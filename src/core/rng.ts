/** Seeded RNG (mulberry32). All randomness in core/ goes through this. */
export interface Rng {
  next(): number;
  range(min: number, max: number): number;
  int(min: number, max: number): number; // inclusive
  gauss(): number;
  pick<T>(arr: readonly T[]): T;
}

// Mulberry32 rng algorithm: https://stackoverflow.com/a/47593316
// @param seed - any integer; same seed will always produce same sequence of numbers
// @returns Rng object with methods to generate random numbers
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0; // convert to 32-bit unsigned int

  // Get next random number in [0, 1)
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0; // advance a 32-bit counter
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1); // scramble bits
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61); // xorshift and multiply
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296; // convert to float in [0, 1)
  };
  return {
    next,
    range: (min, max) => min + (max - min) * next(),
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    gauss: () =>
      // Box-Muller transform to get a standard normal variable
      Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
  };
}
