/**
 * Client-side sliding-window limiter that mirrors the API's limit, so we never
 * spend a request we know will be rejected with 429.
 */
export class SlidingWindowRateLimiter {
  private sent: number[] = [];
  private blockedUntil = 0;

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Milliseconds until another request may be sent. 0 means "go now". */
  msUntilNextSlot(): number {
    const now = this.now();
    this.sent = this.sent.filter((t) => t > now - this.windowMs);
    let wait = Math.max(0, this.blockedUntil - now);
    if (this.sent.length >= this.maxRequests) {
      wait = Math.max(wait, this.sent[0]! + this.windowMs - now);
    }
    return wait;
  }

  /** Call when a request is actually sent. Failed requests count too: the server counts them. */
  recordRequest(): void {
    this.sent.push(this.now());
  }

  /** Honour a server Retry-After even if our own bookkeeping disagrees. */
  blockFor(ms: number): void {
    this.blockedUntil = Math.max(this.blockedUntil, this.now() + ms);
  }
}
