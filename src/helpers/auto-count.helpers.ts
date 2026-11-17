/**
 * Index of the first non-empty step of the auto-count pattern, searching from `startIndex` and
 * wrapping around the end. Returns -1 when every step is empty.
 */
export function findNextAutoCountStep(pattern: readonly string[], startIndex: number): number {
	const length = pattern.length;
	for (let offset = 0; offset < length; offset++) {
		const index = (startIndex + offset) % length;
		if (pattern[index]?.trim()) return index;
	}
	return -1;
}
