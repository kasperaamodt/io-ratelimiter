import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
} from 'bun:test';
import { randomUUID } from 'crypto';
import Redis from 'iovalkey';
import { ConfigurationError } from './errors';
import { Ratelimit } from './ratelimit';
import type { RedisClient } from './redis';
import type { RatelimitResponse } from './types';

describe('Rate Limiter Test Suite', () => {
	let client: RedisClient;

	beforeAll(() => {
		client = new Redis('redis://localhost:6379');
	});

	beforeEach(async () => {
		if (client.flushdb) {
			await client.flushdb();
		}
	});

	afterAll(async () => {
		if (client.close) {
			client.close();
		}
		if (client.quit) {
			await client.quit();
		}
	});

	const createLimiter = ({
		type = 'fixed',
		limit = 5,
		window = 10,
		prefix = `test-${randomUUID()}`,
	} = {}): Ratelimit => {
		const config =
			type === 'fixed'
				? Ratelimit.fixedWindow({ limit, window, prefix })
				: Ratelimit.slidingWindow({ limit, window, prefix });
		return new Ratelimit(client, config);
	};

	describe('Client Compatibility', () => {
		it('throws when sliding window is used without script/evalsha support', () => {
			// Mock client without script/evalsha (like Bun's Redis client)
			const limitedClient: RedisClient = {
				incr: () => Promise.resolve(1),
				expire: () => Promise.resolve(1),
				ttl: () => Promise.resolve(60),
				flushdb: () => Promise.resolve('OK'),
			};

			const limiter = new Ratelimit(
				limitedClient,
				Ratelimit.slidingWindow({
					limit: 10,
					window: 60,
					prefix: `test-${randomUUID()}`,
				}),
			);

			expect(limiter.limit('test-key')).rejects.toThrow(
				ConfigurationError,
			);
			expect(limiter.limit('test-key')).rejects.toThrow(
				/Sliding window algorithm requires.*script.*evalsha/,
			);
		});

		it('works with fixed window even without script/evalsha support', async () => {
			// Mock client without script/evalsha (like Bun's Redis client)
			const limitedClient: RedisClient = {
				incr: () => Promise.resolve(1),
				expire: () => Promise.resolve(1),
				ttl: () => Promise.resolve(60),
				flushdb: () => Promise.resolve('OK'),
			};

			const limiter = new Ratelimit(
				limitedClient,
				Ratelimit.fixedWindow({
					limit: 10,
					window: 60,
					prefix: `test-${randomUUID()}`,
				}),
			);

			const result = await limiter.limit('test-key');
			expect(result.success).toBe(true);
			expect(result.limit).toBe(10);
			expect(result.remaining).toBe(9);
		});
	});

	describe('Configuration Validation', () => {
		it('throws on invalid limit values', () => {
			const invalidLimits = [0, -1];

			invalidLimits.forEach((limit) => {
				expect(
					() =>
						new Ratelimit(
							client,
							Ratelimit.fixedWindow({ limit, window: 10 }),
						),
				).toThrow(ConfigurationError);
			});
		});

		it('throws on invalid window values', () => {
			const invalidWindows = [0, -1];

			invalidWindows.forEach((window) => {
				expect(
					() =>
						new Ratelimit(
							client,
							Ratelimit.fixedWindow({ limit: 10, window }),
						),
				).toThrow(ConfigurationError);
			});
		});

		it('throws on invalid limiter type', () => {
			expect(
				() =>
					new Ratelimit(client, {
						type: 'invalid' as unknown as 'fixed' | 'sliding',
						limit: 10,
						window: 10,
					}),
			).toThrow(ConfigurationError);
		});
	});

	describe('Key Prefix Handling', () => {
		it('uses default prefix when none provided', async () => {
			const limiter = createLimiter({ prefix: undefined });
			const result = await limiter.limit('test');
			expect(result.success).toBe(true);
		});

		it('uses custom prefix when provided', async () => {
			const prefix = `prefix-${randomUUID()}`;
			const limiter = createLimiter({ prefix });
			const result = await limiter.limit('test');
			expect(result.success).toBe(true);
		});
	});

	describe('Response Structure', () => {
		it('returns correct structure for successful request', async () => {
			const limiter = createLimiter();
			const result = await limiter.limit('test');

			expect(result).toEqual(
				expect.objectContaining({
					success: true,
					limit: 5,
					retry_after: 0,
				}) as RatelimitResponse,
			);

			expect(result.remaining).toBeGreaterThanOrEqual(0);
			expect(result.remaining).toBeLessThanOrEqual(4);
			expect(result.reset).toBeGreaterThan(Date.now());
			expect(typeof result.reset).toBe('number');
		});

		it('returns correct structure for rate limited request', async () => {
			const limiter = createLimiter({ limit: 1 });

			// Use up the limit
			await limiter.limit('test');

			// This request should be rate limited
			const result = await limiter.limit('test');

			expect(result).toEqual(
				expect.objectContaining({
					success: false,
					limit: 1,
					remaining: 0,
				}) as RatelimitResponse,
			);

			expect(result.retry_after).toBeGreaterThan(0);
			expect(result.reset).toBeGreaterThan(Date.now());
			expect(typeof result.reset).toBe('number');
		});

		it('returns same reset time for same window', async () => {
			const limiter = createLimiter();

			const [result1, result2] = await Promise.all([
				limiter.limit('test'),
				limiter.limit('test'),
			]);

			expect(result1.reset).toBe(result2.reset);
		});
	});
});
