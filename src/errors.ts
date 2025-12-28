/**
 * Thrown when rate limiter configuration is invalid
 * @example
 * ```ts
 * throw new ConfigurationError('Limit must be greater than 0')
 * ```
 */
export class ConfigurationError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ConfigurationError';
	}
}

/**
 * Thrown when rate limit operations fail. Includes the original error if available
 * @example
 * ```ts
 * throw new RatelimitError('Failed to check rate limit', originalError)
 * ```
 */
export class RatelimitError extends Error {
	constructor(
		message: string,
		public originalError?: Error,
	) {
		super(message);
		this.name = 'RatelimitError';
		this.stack = new Error().stack;
		this.message = message;
		this.originalError = originalError;
	}
}
