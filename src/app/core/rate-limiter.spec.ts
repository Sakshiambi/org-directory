import { describe, expect, it } from 'vitest';
import { SlidingWindowRateLimiter } from './rate-limiter';

describe('SlidingWindowRateLimiter', () => {
  function setup() {
    let now = 0;
    const limiter = new SlidingWindowRateLimiter(5, 60_000, () => now);
    return { limiter, advance: (ms: number) => (now += ms) };
  }

  it('allows the first five requests immediately', () => {
    const { limiter, advance } = setup();
    for (let i = 0; i < 5; i++) {
      expect(limiter.msUntilNextSlot()).toBe(0);
      limiter.recordRequest();
      advance(1000);
    }
  });

  it('makes the sixth request wait until the oldest leaves the window', () => {
    const { limiter, advance } = setup();
    for (let i = 0; i < 5; i++) {
      limiter.recordRequest();
      advance(1000);
    }
    // now = 5000; oldest request at 0 leaves the window at 60000.
    expect(limiter.msUntilNextSlot()).toBe(55_000);
    advance(55_000);
    expect(limiter.msUntilNextSlot()).toBe(0);
  });

  it('honours a server-imposed block', () => {
    const { limiter, advance } = setup();
    limiter.blockFor(10_000);
    expect(limiter.msUntilNextSlot()).toBe(10_000);
    advance(10_000);
    expect(limiter.msUntilNextSlot()).toBe(0);
  });
});
