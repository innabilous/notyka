/**
 * Generates a unique identifier with an optional prefix using crypto.randomUUID.
 */
export function createId(prefix?: string): string {
	const uuid =
		typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
			? crypto.randomUUID()
			: `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

	return prefix ? `${prefix}_${uuid}` : uuid;
}
