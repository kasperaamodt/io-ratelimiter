/**
 * Minimal Redis client interface required for rate limiting.
 * Compatible with ioredis, iovalkey, node-redis, Bun's native Redis client, and other Redis clients.
 *
 * Note: For sliding window algorithm, `script` and `evalsha` are required.
 * Bun's native Redis client currently doesn't support these, so use ioredis/iovalkey for sliding window.
 */
export interface RedisClient {
	incr(key: string): Promise<number>;
	expire(key: string, seconds: number): Promise<number>;
	ttl(key: string): Promise<number>;

	// Required for sliding window algorithm
	script?(...args: unknown[]): Promise<unknown>;
	evalsha?(
		sha: string,
		numKeys: number,
		...args: (string | number)[]
	): Promise<unknown>;

	// Optional methods (used in tests or connection management)
	flushdb?(): Promise<unknown>;
	close?(): void;
	quit?(): Promise<unknown>;
}
