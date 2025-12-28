# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A TypeScript library for Redis-based rate limiting with support for fixed and sliding window algorithms. Built as an ESM/CJS dual-format npm package. **Does not bundle a Redis client** - users bring their own (ioredis, iovalkey, node-redis, etc.).

## Development Commands

```bash
# Install dependencies
bun install

# Run tests (uses Bun test runner)
bun test

# Build for distribution (creates dist/ with CJS, ESM, and TypeScript declarations)
bun run build

# Linting
bun run lint

# Code formatting
bun run format
```

## Architecture

### Core Components

**Ratelimit** (`src/ratelimit.ts`): Main class that implements both fixed and sliding window algorithms. Accepts any Redis-compatible client via the `RedisClient` interface. Uses factory methods `Ratelimit.fixedWindow()` and `Ratelimit.slidingWindow()` to create instances.

**RedisClient** (`src/redis.ts`): Minimal interface defining the required Redis commands (incr, expire, ttl, script, evalsha). Compatible with ioredis, iovalkey, node-redis, and other Redis clients.

**SLIDING_WINDOW_SCRIPT** (`src/client.ts`): Lua script for atomic sliding window operations. Loaded once using `SCRIPT LOAD` and executed via `EVALSHA` for performance.

### Rate Limiting Algorithms

**Fixed Window** (`fixedWindowLimit` in `src/ratelimit.ts:74`): Divides time into discrete windows. Uses standard `INCR` + `EXPIRE` commands with window-based keys like `{prefix}:{identifier}:{window_number}`.

**Sliding Window** (`slidingWindowLimit` in `src/ratelimit.ts:108`): Implements weighted scoring across current and previous windows. Uses `evalSlidingWindow` helper (src/ratelimit.ts:140) which:
1. Loads Lua script once on first call via `SCRIPT LOAD`
2. Caches the SHA hash
3. Executes via `EVALSHA` for performance
4. Handles NOSCRIPT errors (e.g., Redis restart) by reloading the script

The Lua script calculates `weighted_previous = (previous_count * time_remaining_previous) / window` to determine if request should be allowed.

### Key Generation

Keys follow pattern: `{prefix}:{identifier}:{window}` where:
- `prefix` defaults to "ratelimit" (configurable in options)
- `identifier` is user-provided (e.g., user ID, IP address)
- `window` is the current window number (unix time / window_size)

### Lua Script Implementation

The sliding window algorithm uses a custom Lua script for atomicity. The script:
1. Reads current and previous window counts
2. Calculates weighted contribution from previous window
3. Computes `retry_after` based on how many requests need to expire
4. Increments current window count if under limit
5. Returns `[remaining, retry_after]` tuple

**Performance**: Using `SCRIPT LOAD` + `EVALSHA` means only a 40-byte SHA hash is sent per request (instead of ~800 bytes for the full script), significantly reducing network overhead in high-throughput scenarios.

## Testing

Tests are organized by algorithm type (fixed.test.ts, sliding.test.ts, ratelimit.test.ts) and use Bun's test runner. Each test suite:
- Uses **iovalkey** as the Redis client for testing
- **Requires a running Redis/Valkey server at localhost:6379**
- Uses `beforeEach` to flush the database
- Uses `randomUUID()` for unique identifiers per test
- Often uses custom time providers to control time-based behavior

To run all tests:
```bash
bun test
```

To run a single test file:
```bash
bun test src/fixed.test.ts
```

Note: Ensure Redis/Valkey is running before running tests:
```bash
docker run -p 6379:6379 valkey/valkey
# or
redis-server
```

## Build Configuration

Uses `tsup` for bundling with dual format output (CJS + ESM). Entry point is `src/index.ts` which exports:
- `Ratelimit` class
- `RedisClient` interface (for TypeScript users)
- Type definitions for options and responses (`RatelimitOptions`, `RatelimitResponse`, etc.)
- Error classes (`ConfigurationError`, `RatelimitError`)

The build produces:
- `dist/index.js` (CommonJS)
- `dist/index.mjs` (ESM)
- `dist/index.d.ts` (TypeScript declarations)

**No Redis client is bundled** - the library exports only the rate limiting logic.
